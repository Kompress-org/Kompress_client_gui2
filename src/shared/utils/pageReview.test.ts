import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../test/loadSource.ts";

test("page review blocks during saves and persists buffers once before reading draft state", t => {
  const { useWorkspace } = loadSource("workspace/store") as typeof import("../../workspace/store");
  const errors = loadSource("shared/utils/errorDialog") as typeof import("./errorDialog");
  const { preparePageReview, registerRecordBufferPersistHandler } = loadSource("shared/utils/unsaved") as typeof import("./unsaved");
  const events: string[] = [];
  let saving = true;
  let dirty = false;
  t.mock.method(useWorkspace, "getState", () => ({ recordBuffers: [{ saving }] }));
  t.mock.method(errors, "showErrorDialog", () => events.push("blocked"));
  const unregister = registerRecordBufferPersistHandler("record", () => events.push("persist"));
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: {
    querySelector: () => { events.push("read"); return dirty ? {} : null; },
  } });
  try {
    assert.equal(preparePageReview(), "blocked");
    assert.deepEqual(events, ["blocked"]);
    saving = false;
    assert.equal(preparePageReview(), "clean");
    dirty = true;
    assert.equal(preparePageReview(), "dirty");
    assert.deepEqual(events, ["blocked", "persist", "read", "persist", "read"]);
  } finally {
    unregister();
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else Reflect.deleteProperty(globalThis, "document");
  }
});
