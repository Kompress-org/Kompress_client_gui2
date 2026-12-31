import assert from "node:assert/strict";
import test from "node:test";
import { topBarCommands } from "./topBarCommands.ts";

const ids = ["edit", "done", "save", "saveNext", "discard", "discardPrevious", "find", "view", "panel", "print", "closeTab"];
const listed = (editing: boolean, dirty: boolean) =>
  topBarCommands(ids.map(id => ({ id, label: id, run() {} })), { editing, dirty }).map(command => command.id);

test("Actions leaves printing to its Documents entry", () => {
  for (const editing of [false, true]) for (const dirty of [false, true]) assert.ok(!listed(editing, dirty).includes("print"));
});

test("Actions lists only the commands of the current mode", () => {
  assert.deepEqual(listed(false, false), ["edit", "find", "closeTab"]);
  assert.deepEqual(listed(false, true), ["edit", "save", "saveNext", "discard", "discardPrevious", "find", "closeTab"]);
  assert.deepEqual(listed(true, false), ["done", "save", "saveNext", "discard", "discardPrevious", "find", "closeTab"]);
});
