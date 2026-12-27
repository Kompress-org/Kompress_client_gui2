import { Key } from "webdriverio";
import type { RecordFormResponse, RecordFormSync } from "../../../src/records/recordForm";

type TauriWindow = Window & {
  __TAURI_INTERNALS__: { invoke<T>(command: string, args: Record<string, unknown>): Promise<T> };
};

function invoke<T>(command: string, args: Record<string, unknown>) {
  return browser.execute((command, args) => (window as TauriWindow).__TAURI_INTERNALS__.invoke<T>(command, args), command, args);
}

const buffer = 1;
const values = ["Ž💡tax", "second"];
const sync: RecordFormSync = {
  rowId: "clipboard", active: 0, leftInsertAt: null, phoneCountry: "SK", values,
  fields: ["note", "summary"].map((name) => ({
    name, dataKey: name, dataType: "text", scriptComputed: false, locked: false, readOnly: false,
  })),
};

function press(key: string, initial?: RecordFormSync) {
  const step = { key, ctrl: false, alt: false, shift: false, meta: false };
  return invoke<RecordFormResponse>("record_form_key", { buffer, step, sync: initial ?? null });
}

async function expectClipboard(text: string) {
  await browser.execute(() => {
    const target = document.createElement("textarea");
    target.id = "yank-paste";
    document.body.append(target);
    target.focus();
  });
  try {
    await browser.keys([Key.Ctrl, "v"]);
    await expect($("#yank-paste")).toHaveValue(text);
  } finally {
    await browser.execute(() => document.getElementById("yank-paste")?.remove());
  }
}

describe("Helix record clipboard", () => {
  before(async () => {
    // The WebKit worker has a private settings directory and Xvfb clipboard.
    await $("#login-identifier").waitForDisplayed({ timeout: 15000 });
    await invoke("save_settings", { patch: { "editor.keybinding_mode": "helix" } });
  });

  afterEach(async () => {
    await invoke("record_form_close", { buffer });
  });

  it("copies the cursor character on the first y", async () => {
    expect((await press("y", sync)).values).toEqual(values);
    await expectClipboard("Ž");
  });

  it("copies only the selected characters", async () => {
    await press("v", sync);
    await press("l");
    expect((await press("y")).values).toEqual(values);
    await expectClipboard("Ž💡");
  });

  it("copies the whole field with x y and keeps it available to p", async () => {
    await press("x", sync);
    expect((await press("y")).values).toEqual(values);
    await expectClipboard(values[0] + "\n");
    expect((await press("p")).values).toEqual([values[0], values[0]]);
  });
});
