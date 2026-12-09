import { spawn, type ChildProcess } from "node:child_process";
import { accessSync, mkdirSync, mkdtempSync, readdirSync, rmSync, constants } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { SevereServiceError } from "webdriverio";

const DRIVER_HOST = "127.0.0.1";

type ManagedProcess = {
  process: ChildProcess;
  output: string[];
};

type WorkerState = {
  driver?: ManagedProcess;
  stateRoot: string;
};

let xvfb: (ManagedProcess & { display: string }) | undefined;
const workers = new Map<string, WorkerState>();

async function reservePort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, DRIVER_HOST, () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => port ? resolve(port) : reject(new Error("Unable to reserve a WebDriver port")));
    });
  });
}

function captureOutput(process: ChildProcess, output: string[]) {
  process.on("error", (error) => {
    output.push(error.message);
  });
  process.stdout?.on("data", (chunk: Buffer) => {
    output.push(chunk.toString());
  });
  process.stderr?.on("data", (chunk: Buffer) => {
    output.push(chunk.toString());
  });
}

async function stopProcess(target: ManagedProcess | undefined) {
  if (!target || !target.process.pid || target.process.exitCode !== null || target.process.signalCode !== null) return;
  await new Promise<void>((resolve) => {
    const timeout = setTimeout(() => target.process.kill("SIGKILL"), 2000);
    target.process.once("exit", () => {
      clearTimeout(timeout);
      resolve();
    });
    target.process.kill("SIGTERM");
  });
}

async function stopWorker(cid: string) {
  const worker = workers.get(cid);
  if (!worker) return;
  await stopProcess(worker.driver);
  rmSync(worker.stateRoot, { recursive: true, force: true });
  workers.delete(cid);
}

async function waitFor(predicate: () => boolean | Promise<boolean>, timeoutMs: number, label: string) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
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
      await stopProcess(managed);
      if (displayNumber === 96) {
        throw new Error(`Unable to start Xvfb: ${output.join("") || cause}`);
      }
    }
  }

  throw new Error("Unable to start Xvfb");
}

async function isWebDriverReady(driverPort: number) {
  try {
    const response = await fetch(`http://${DRIVER_HOST}:${driverPort}/status`, {
      signal: AbortSignal.timeout(1000),
    });
    if (!response.ok) return false;
    const payload = await response.json() as { value?: { ready?: boolean } };
    return payload.value?.ready === true;
  } catch {
    return false;
  }
}

export const webKitWebDriverService: WebdriverIO.ServiceInstance = {
  async onPrepare(_, capabilities) {
    try {
      xvfb = await startXvfb();
    } catch (cause) {
      throw new SevereServiceError(String(cause));
    }

    for (const capability of Array.isArray(capabilities) ? capabilities : [capabilities]) {
      if (!("alwaysMatch" in capability)) {
        delete capability.browserName;
        capability["webkitgtk:browserOptions"] = {
          ...capability["webkitgtk:browserOptions"],
          binary: capability["webkitgtk:browserOptions"]?.binary ?? capability["webkitgtk:browserOptions"]?.binaryLocation,
          args: capability["webkitgtk:browserOptions"]?.args ?? [],
        };
        delete capability["webkitgtk:browserOptions"].binaryLocation;
      }
    }
  },
  async onWorkerStart(cid, capability) {
    if (!xvfb) throw new SevereServiceError("Xvfb has not been started");
    const worker: WorkerState = {
      stateRoot: mkdtempSync(join(tmpdir(), "kompress-e2e-")),
    };
    workers.set(cid, worker);

    try {
      const driverPort = await reservePort();
      const configRoot = join(worker.stateRoot, "config");
      const dataRoot = join(worker.stateRoot, "data");
      mkdirSync(configRoot, { recursive: true });
      mkdirSync(dataRoot, { recursive: true });
      const driverPath = webKitDriverPath();
      const process = spawn(driverPath, ["--host=127.0.0.1", `--port=${driverPort}`], {
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...globalThis.process.env,
          DISPLAY: xvfb.display,
          GDK_BACKEND: "x11",
          TAURI_AUTOMATION: "true",
          TAURI_WEBVIEW_AUTOMATION: "true",
          XDG_CONFIG_HOME: configRoot,
          XDG_DATA_HOME: dataRoot,
          WEBKIT_DISABLE_COMPOSITING_MODE: "1",
          WEBKIT_DISABLE_DMABUF_RENDERER: "1",
        },
      });
      worker.driver = { process, output: [] };
      captureOutput(process, worker.driver.output);

      await waitFor(() => isWebDriverReady(driverPort), 10000, "WebKitWebDriver");

      capability.hostname = DRIVER_HOST;
      capability.port = driverPort;
      capability.path = "/";
      capability.protocol = "http";
    } catch (cause) {
      await stopWorker(cid);
      throw new SevereServiceError(`Unable to start WebKitWebDriver: ${worker.driver?.output.join("") || cause}`);
    }
  },
  async onWorkerEnd(cid) {
    await stopWorker(cid);
  },
  async onComplete() {
    try {
      for (const cid of workers.keys()) await stopWorker(cid);
    } finally {
      await stopProcess(xvfb);
      xvfb = undefined;
    }
  },
};
