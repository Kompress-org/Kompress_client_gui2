import { resolve } from "node:path";
import type { Options } from "@wdio/types";
import { webKitWebDriverService } from "./services/webkit.ts";

const appBinaryPath = resolve(import.meta.dirname, "src-tauri/target/debug/client-gui2");

export const config: Options.Testrunner = {
  runner: "local",
  specs: ["./e2e/specs/**/*.spec.ts"],
  maxInstances: 1,
  capabilities: [{
    browserName: "MiniBrowser",
    acceptInsecureCerts: true,
    "webkitgtk:browserOptions": {
      binaryLocation: appBinaryPath,
      args: [],
    },
  }],
  services: [webKitWebDriverService],
  framework: "mocha",
  mochaOpts: {
    ui: "bdd",
    timeout: 30000,
  },
  reporters: ["spec"],
  logLevel: "warn",
  bail: 0,
};
