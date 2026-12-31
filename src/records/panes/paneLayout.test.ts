import assert from "node:assert/strict";
import test from "node:test";
import { acceptsPaneKeys, focusRecordPane, paneBindings, paneLimits, panePercent, pressPaneButton, resizeKey } from "./paneLayout.ts";

test("returning to a pane resumes the live field and falls back to the panel in read mode", () => {
  const calls: string[] = [];
  const input = { focus() { calls.push("field"); } };
  const editor = { querySelector: () => input };
  let editing = true;
  const panel = {
    querySelector: () => editing ? editor : null,
    focus() { calls.push("panel"); },
  } as unknown as HTMLElement;
  focusRecordPane(panel);
  editing = false;
  focusRecordPane(panel);
  assert.deepEqual(calls, ["field", "panel"]);
});

test("record panes fall back to tabs when the available width or height cannot fit the split", () => {
  assert.deepEqual(paneLimits(30, 65), { vertical: null, horizontal: null });
  assert.deepEqual(paneLimits(80, 16), { vertical: null, horizontal: null });
  assert.deepEqual(paneLimits(50.5, 34.5), { vertical: 50, horizontal: 50 });
  assert.deepEqual(paneLimits(50, 34.5), { vertical: null, horizontal: 50 });
  assert.deepEqual(paneLimits(50.5, 34), { vertical: 50, horizontal: null });
});

test("resizing either pane leaves room for both editors and resets to equal sizes", () => {
  const limits = paneLimits(100.5, 50.5);
  assert.equal(limits.vertical, 25);
  assert.equal(limits.horizontal, 34);
  assert.equal(panePercent(-10, limits.vertical), 25);
  assert.equal(panePercent(120, limits.vertical), 75);
  assert.equal(resizeKey("vertical", "ArrowRight", 74, limits.vertical), 75);
  assert.equal(resizeKey("vertical", "ArrowLeft", 55, limits.vertical), 50);
  assert.equal(resizeKey("vertical", "ArrowUp", 55, limits.vertical), undefined);
  assert.equal(resizeKey("horizontal", "ArrowLeft", 50, limits.horizontal), undefined);
  assert.equal(resizeKey("horizontal", "ArrowUp", 36, limits.horizontal), 34);
  assert.equal(resizeKey("horizontal", "ArrowDown", 50, limits.horizontal), 55);
  assert.equal(resizeKey("horizontal", "Home", 45, limits.horizontal), 34);
  assert.equal(resizeKey("horizontal", "End", 45, limits.horizontal), 66);
  assert.equal(resizeKey("horizontal", "Enter", 66, limits.horizontal), 50);
});

test("single and compact record layouts offer only usable pane shortcuts", () => {
  const actions = {
    splitRecordPane() {},
    focusRecordPane() {},
    closeRecordPane() {},
  };
  assert.deepEqual(Object.keys(paneBindings(actions, paneLimits(30, 65), false)), []);
  assert.deepEqual(Object.keys(paneBindings(actions, paneLimits(80, 30), false)), ["split_vertical"]);
  assert.deepEqual(Object.keys(paneBindings(actions, paneLimits(48, 65), false)), ["split_horizontal"]);
  assert.deepEqual(Object.keys(paneBindings(actions, paneLimits(80, 65), false)), ["split_vertical", "split_horizontal"]);
});

test("the pressed split button closes the split and the other one turns it", () => {
  const calls: string[] = [];
  const actions = {
    splitRecordPane: (direction: string) => { calls.push(direction); },
    unsplitRecordPanes: () => { calls.push("unsplit"); },
  };
  const press = (button: "vertical" | "horizontal", shown?: "vertical" | "horizontal") => {
    calls.length = 0;
    pressPaneButton(actions, button, shown);
    return calls.join();
  };
  assert.equal(press("vertical"), "vertical");
  assert.equal(press("horizontal"), "horizontal");
  assert.equal(press("horizontal", "vertical"), "horizontal");
  assert.equal(press("vertical", "horizontal"), "vertical");
  assert.equal(press("vertical", "vertical"), "unsplit");
  assert.equal(press("horizontal", "horizontal"), "unsplit");
});

test("modified pane shortcuts stay out of editors, pickers and dialogs", () => {
  const surface = { modes: ["nor", "global"], typing: false, dialog: false, list: false };
  assert.equal(acceptsPaneKeys(surface), true);
  assert.equal(acceptsPaneKeys({ ...surface, modes: ["sel", "global"] }), true);
  assert.equal(acceptsPaneKeys({ ...surface, typing: true }), false);
  assert.equal(acceptsPaneKeys({ ...surface, dialog: true }), false);
  assert.equal(acceptsPaneKeys({ ...surface, list: true }), false);
  for (const mode of ["ins", "picker", "command", "form_search"]) {
    assert.equal(acceptsPaneKeys({ ...surface, modes: [mode, "global"] }), false);
  }
});
