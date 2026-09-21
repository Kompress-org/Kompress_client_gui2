import { spawn, type ChildProcess } from "node:child_process";
import { accessSync, readdirSync, constants } from "node:fs";
import { join } from "node:path";

const DRIVER_PORT = 4444;
const DRIVER_HOST = "127.0.0.1";

type ManagedProcess = {
  process: ChildProcess;
  output: string[];
};

let xvfb: ManagedProcess | undefined;
let driver: ManagedProcess | undefined;

function captureOutput(process: ChildProcess, output: string[]) {
  process.stdout?.on("data", (chunk: Buffer) => {
    output.push(chunk.toString());
  });
  process.stderr?.on("data", (chunk: Buffer) => {
    output.push(chunk.toString());
  });
}

function stopProcess(target: ManagedProcess | undefined) {
  if (!target || target.process.exitCode !== null) return;
  target.process.kill("SIGTERM");
}

async function waitFor(predicate: () => boolean, timeoutMs: number, label: string) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${label} was not ready within ${timeoutMs}ms`);
}

function webKitDriverPath(): string {
  const configured = process.env.WEBKIT_WEBDRIVER_PATH;
  const candidates = configured ? [configured] : [];
  candidates.push(
    "/usr/bin/WebKitWebDriver",
    "/usr/local/bin/WebKitWebDriver",
    "/usr/lib/webkit2gtk-4.1/WebKitWebDriver",
  );

  for (const candidate of candidates) {
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {}
  }

  if (process.platform !== "linux") throw new Error("WebKitWebDriver is only wired up for Linux");
  const store = readdirSync("/nix/store")
    .filter((entry) => entry.includes("webkitgtk-") && entry.includes("abi=4.1") && !entry.endsWith("-dev"))
    .sort()
    .reverse();

  for (const entry of store) {
    const candidate = join("/nix/store", entry, "bin", "WebKitWebDriver");
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {}
  }

  throw new Error("WebKitWebDriver not found; set WEBKIT_WEBDRIVER_PATH");
}

async function startXvfb(): Promise<ManagedProcess & { display: string }> {
  for (const displayNumber of [99, 98, 97, 96]) {
    const display = `:${displayNumber}`;
    const process = spawn("Xvfb", [display, "-screen", "0", "1280x800x24", "-nolisten", "tcp"], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    const output: string[] = [];
    captureOutput(process, output);
    const managed = { process, output, display };
    try {
      await waitFor(() => {
        try {
          accessSync(`/tmp/.X11-unix/X${displayNumber}`, constants.F_OK);
          return true;
        } catch {
          return false;
        }
      }, 2000, `Xvfb ${display}`);
      if (process.exitCode === null && process.signalCode === null) return managed;
    } catch (cause) {
      stopProcess(managed);
      if (displayNumber === 96) {
        throw new Error(`Unable to start Xvfb: ${output.join("") || cause}`);
      }
    }
  }

  throw new Error("Unable to start Xvfb");
}

async function isWebDriverReady() {
  try {
    const response = await fetch(`http://${DRIVER_HOST}:${DRIVER_PORT}/status`);
    if (!response.ok) return false;
    const payload = await response.json() as { value?: { ready?: boolean } };
    return payload.value?.ready === true;
  } catch {
    return false;
  }
}

export const webKitWebDriverService: WebdriverIO.ServiceInstance = {
  async onPrepare(_, capabilities) {
    xvfb = await startXvfb();
    const driverPath = webKitDriverPath();
    const process = spawn(driverPath, ["--host=127.0.0.1", `--port=${DRIVER_PORT}`], {
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...globalThis.process.env,
        DISPLAY: xvfb.display,
        GDK_BACKEND: "x11",
        WEBKIT_DISABLE_COMPOSITING_MODE: "1",
        WEBKIT_DISABLE_DMABUF_RENDERER: "1",
      },
    });
    driver = { process, output: [] };
    captureOutput(process, driver.output);

    try {
      await waitFor(() => isWebDriverReady(), 10000, "WebKitWebDriver");
    } catch (cause) {
      stopProcess(driver);
      stopProcess(xvfb);
      throw new Error(`Unable to start WebKitWebDriver: ${driver.output.join("") || cause}`);
    }

    for (const capability of Array.isArray(capabilities) ? capabilities : [capabilities]) {
      if (!("alwaysMatch" in capability)) {
        capability.hostname = DRIVER_HOST;
        capability.port = DRIVER_PORT;
        capability.path = "/";
        capability.protocol = "http";
      }
    }
  },
  async onComplete() {
    stopProcess(driver);
    stopProcess(xvfb);
  },
};
