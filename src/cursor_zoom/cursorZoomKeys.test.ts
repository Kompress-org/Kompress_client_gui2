import assert from "node:assert/strict";
import test from "node:test";
import { accumulateWheel, WHEEL_STEP_PX, wheelPixels } from "./cursorZoomKeys.ts";

// Keyboard shortcuts go through the app keymap and are tested in shared/keybindings/keybindings.test.ts.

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
