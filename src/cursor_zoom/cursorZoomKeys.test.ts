import assert from "node:assert/strict";
import test from "node:test";
import { accumulateWheel, cursorZoomStepDirection, isCursorZoomExit, isCursorZoomOut, isCursorZoomToggle, WHEEL_STEP_PX, wheelPixels } from "./cursorZoomKeys.ts";

const key = (overrides: Partial<KeyboardEvent>) => ({ code: "", key: "", altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...overrides }) as KeyboardEvent;

test("Alt+Z works on QWERTY, QWERTZ (SK/CS/HU) and macOS Option+Z", () => {
  assert.ok(isCursorZoomToggle(key({ code: "KeyZ", key: "z", altKey: true })));
  assert.ok(isCursorZoomToggle(key({ code: "KeyZ", key: "Z", altKey: true })));
  // QWERTZ: the key labelled Z sits at physical KeyY and reports key "z".
  assert.ok(isCursorZoomToggle(key({ code: "KeyY", key: "z", altKey: true })));
  // QWERTZ: the key labelled Y sits at physical KeyZ and must not trigger Alt+Z.
  assert.ok(!isCursorZoomToggle(key({ code: "KeyZ", key: "y", altKey: true })));
  // macOS Option+Z produces "Ω" with physical code KeyZ.
  assert.ok(isCursorZoomToggle(key({ code: "KeyZ", key: "Ω", altKey: true })));
  assert.ok(!isCursorZoomToggle(key({ code: "KeyZ", key: "z", altKey: true, ctrlKey: true })));
  assert.ok(!isCursorZoomToggle(key({ code: "KeyZ", key: "z", altKey: true, shiftKey: true })));
  assert.ok(!isCursorZoomToggle(key({ code: "KeyZ", key: "z", altKey: true, metaKey: true })));
  assert.ok(!isCursorZoomToggle(key({ code: "KeyZ", key: "z" })));
});

test("Alt+Shift+Z works on QWERTY, QWERTZ (SK/CS/HU) and macOS Option+Shift+Z", () => {
  assert.ok(isCursorZoomOut(key({ code: "KeyZ", key: "Z", altKey: true, shiftKey: true })));
  assert.ok(isCursorZoomOut(key({ code: "KeyZ", key: "z", altKey: true, shiftKey: true })));
  // QWERTZ: the key labelled Z sits at physical KeyY and reports key "Z" with Shift.
  assert.ok(isCursorZoomOut(key({ code: "KeyY", key: "Z", altKey: true, shiftKey: true })));
  // QWERTZ: the key labelled Y sits at physical KeyZ and must not trigger Alt+Shift+Z.
  assert.ok(!isCursorZoomOut(key({ code: "KeyZ", key: "Y", altKey: true, shiftKey: true })));
  // macOS Option+Shift+Z produces "¸" with physical code KeyZ.
  assert.ok(isCursorZoomOut(key({ code: "KeyZ", key: "¸", altKey: true, shiftKey: true })));
  assert.ok(!isCursorZoomOut(key({ code: "KeyZ", key: "Z", altKey: true, shiftKey: true, ctrlKey: true })));
  assert.ok(!isCursorZoomOut(key({ code: "KeyZ", key: "Z", altKey: true, shiftKey: true, metaKey: true })));
  assert.ok(!isCursorZoomOut(key({ code: "KeyZ", key: "Z", shiftKey: true })));
});

test("Alt+Z and Alt+Shift+Z never both match one key press", () => {
  const presses = [
    key({ code: "KeyZ", key: "z", altKey: true }),
    key({ code: "KeyY", key: "z", altKey: true }),
    key({ code: "KeyZ", key: "Ω", altKey: true }),
    key({ code: "KeyZ", key: "Z", altKey: true, shiftKey: true }),
    key({ code: "KeyY", key: "Z", altKey: true, shiftKey: true }),
    key({ code: "KeyZ", key: "¸", altKey: true, shiftKey: true }),
  ];
  for (const press of presses) assert.equal(Number(isCursorZoomToggle(press)) + Number(isCursorZoomOut(press)), 1, JSON.stringify(press));
});

test("Escape exits only without modifiers", () => {
  assert.ok(isCursorZoomExit(key({ key: "Escape" })));
  assert.ok(!isCursorZoomExit(key({ key: "Escape", shiftKey: true })));
});

test("plus, equals and minus step the zoom", () => {
  assert.equal(cursorZoomStepDirection(key({ key: "+" })), 1);
  assert.equal(cursorZoomStepDirection(key({ key: "+", shiftKey: true })), 1);
  assert.equal(cursorZoomStepDirection(key({ key: "=" })), 1);
  assert.equal(cursorZoomStepDirection(key({ key: "-" })), -1);
  assert.equal(cursorZoomStepDirection(key({ key: "-", ctrlKey: true })), 0);
  assert.equal(cursorZoomStepDirection(key({ key: "a" })), 0);
});

test("wheel input accumulates into zoom steps", () => {
  assert.equal(wheelPixels(3, 1), 48);
  assert.equal(wheelPixels(-1, 2), -400);
  let state = accumulateWheel(0, -WHEEL_STEP_PX / 2);
  assert.equal(state.direction, 0);
  state = accumulateWheel(state.total, -WHEEL_STEP_PX / 2);
  assert.equal(state.direction, 1);
  assert.equal(state.total, 0);
  assert.equal(accumulateWheel(0, 120).direction, -1);
  // Reversing discards the partial step in the other direction.
  assert.deepEqual(accumulateWheel(-50, 20), { total: 20, direction: 0 });
});
