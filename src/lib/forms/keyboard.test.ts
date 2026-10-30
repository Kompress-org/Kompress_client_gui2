import assert from "node:assert/strict";
import test from "node:test";

import { loadSource } from "../../test/loadSource.ts";
import type { RecordKeyboardEvent } from "./keyboard.ts";

const { adjacentEditableField, firstEditableField, recordKeyboardIntent, recordReadCommand } = loadSource("lib/forms/keyboard") as typeof import("./keyboard.ts");

function key(key: string, modifiers: Partial<RecordKeyboardEvent> = {}): RecordKeyboardEvent {
  return { key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...modifiers };
}

test("Escape leaves an active edit and does nothing outside one", () => {
  assert.equal(recordKeyboardIntent(key("Escape"), { editing: true, busy: false, dirty: true }), "leave");
  assert.equal(recordKeyboardIntent(key("Escape"), { editing: false, busy: false, dirty: true }), null);
});

test("Ctrl+S and Cmd+S save a dirty active edit", () => {
  const state = { editing: true, busy: false, dirty: true };
  assert.equal(recordKeyboardIntent(key("s", { ctrlKey: true }), state), "save");
  assert.equal(recordKeyboardIntent(key("S", { metaKey: true }), state), "save");
});

test("save shortcut also saves changes kept after leaving edit mode", () => {
  assert.equal(recordKeyboardIntent(key("s", { ctrlKey: true }), { editing: false, busy: false, dirty: true }), "save");
});

test("save shortcut is inactive for clean or busy records", () => {
  const shortcut = key("s", { ctrlKey: true });
  assert.equal(recordKeyboardIntent(shortcut, { editing: true, busy: false, dirty: false }), null);
  assert.equal(recordKeyboardIntent(shortcut, { editing: false, busy: false, dirty: false }), null);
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

test("read mode keys match the bar and the TUI", () => {
  const expected = { i: "edit", n: "new", "/": "find", ":": "commands", PageUp: "previous", PageDown: "next", Home: "saveNext", End: "discard", j: "nextField", ArrowDown: "nextField", k: "previousField", ArrowUp: "previousField", " ": "leader" };
  for (const [name, command] of Object.entries(expected)) assert.equal(recordReadCommand(key(name), false), command, name);
  assert.equal(recordReadCommand(key("x"), false), null);
  assert.equal(recordReadCommand(key("i", { ctrlKey: true }), false), null);
});

test("shifted symbols still count, because : and / need Shift on many layouts", () => {
  assert.equal(recordReadCommand(key(":", { shiftKey: true }), false), "commands");
  assert.equal(recordReadCommand(key("/", { shiftKey: true }), false), "find");
});

test("Space starts the two-key commands", () => {
  assert.equal(recordReadCommand(key("g"), true), "view");
  assert.equal(recordReadCommand(key("l"), true), "panel");
  assert.equal(recordReadCommand(key("i"), true), null);
  assert.equal(recordReadCommand(key("g"), false), null);
});

test("Escape outside edit mode asks to dismiss an untouched new row", () => {
  assert.equal(recordReadCommand(key("Escape"), false), "dismissNew");
  assert.equal(recordKeyboardIntent(key("Escape"), { editing: false, busy: false, dirty: false }), null);
});

test("F5 refreshes the record instead of reloading the app", () => {
  assert.equal(recordReadCommand(key("F5"), false), "refresh");
  assert.equal(recordReadCommand(key("F5", { ctrlKey: true }), false), null);
});
