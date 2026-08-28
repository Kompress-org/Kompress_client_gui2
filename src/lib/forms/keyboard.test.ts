import assert from "node:assert/strict";
import test from "node:test";

import { adjacentEditableField, firstEditableField, recordKeyboardIntent, type RecordKeyboardEvent } from "./keyboard.ts";

function key(key: string, modifiers: Partial<RecordKeyboardEvent> = {}): RecordKeyboardEvent {
  return { key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...modifiers };
}

test("Escape cancels an active edit", () => {
  assert.equal(recordKeyboardIntent(key("Escape"), { editing: true, busy: false, dirty: true }), "cancel");
});

test("Ctrl+S and Cmd+S save a dirty active edit", () => {
  const state = { editing: true, busy: false, dirty: true };
  assert.equal(recordKeyboardIntent(key("s", { ctrlKey: true }), state), "save");
  assert.equal(recordKeyboardIntent(key("S", { metaKey: true }), state), "save");
});

test("save shortcut is inactive for clean, non-editing, or busy records", () => {
  const shortcut = key("s", { ctrlKey: true });
  assert.equal(recordKeyboardIntent(shortcut, { editing: true, busy: false, dirty: false }), null);
  assert.equal(recordKeyboardIntent(shortcut, { editing: false, busy: false, dirty: true }), null);
  assert.equal(recordKeyboardIntent(shortcut, { editing: true, busy: true, dirty: true }), null);
});

test("ordinary Tab has no record action", () => {
  assert.equal(recordKeyboardIntent(key("Tab"), { editing: true, busy: false, dirty: true }), null);
});

const fields = [
  { computed: false, filterLocked: false },
  { computed: true, filterLocked: false },
  { computed: false, filterLocked: true },
  { computed: false, filterLocked: false },
];

test("new rows start on the first editable field", () => {
  assert.equal(firstEditableField(fields), 0);
  assert.equal(firstEditableField(fields.slice(1)), 2);
  assert.equal(firstEditableField(fields.slice(1, 3)), null);
  assert.equal(firstEditableField([]), null);
});

test("forward field navigation skips computed and filter-locked fields", () => {
  assert.equal(adjacentEditableField(0, fields, 1), 3);
});

test("backward field navigation skips computed and filter-locked fields", () => {
  assert.equal(adjacentEditableField(3, fields, -1), 0);
});

test("field navigation stops at the first and last editable fields", () => {
  assert.equal(adjacentEditableField(0, fields, -1), null);
  assert.equal(adjacentEditableField(3, fields, 1), null);
});
