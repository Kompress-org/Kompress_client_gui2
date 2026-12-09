import { resolve } from "node:path";
import type { Options } from "@wdio/types";
import { webKitWebDriverService } from "./services/webkit.ts";

const configDir = import.meta.dirname;
const appBinaryPath = resolve(configDir, "../src-tauri/target/debug/client-gui2");

export const config: Options.Testrunner = {
  runner: "local",
  specs: [resolve(configDir, "specs/**/*.spec.ts")],
  maxInstances: 1,
  protocol: "http",
  hostname: "127.0.0.1",
  path: "/",
  baseUrl: "tauri://localhost",
  capabilities: [{
    browserName: "tauri",
    acceptInsecureCerts: true,
    "wdio:enforceWebDriverClassic": true,
    "webkitgtk:browserOptions": {
      binary: appBinaryPath,
      args: [],
    },
  }],
  services: [[webKitWebDriverService]],
  framework: "mocha",
  mochaOpts: {
    ui: "bdd",
    timeout: 30000,
  },
  outputDir: globalThis.process.env.KOMPRESS_E2E_OUTPUT_DIR ?? "/tmp/kompress-e2e-logs",
  ...(globalThis.process.env.KOMPRESS_E2E_SSH_RUN === "yes" ? { connectionRetryTimeout: 20_000, connectionRetryCount: 0 } : {}),
  reporters: ["spec"],
  logLevel: "warn",
  bail: 0,
};
