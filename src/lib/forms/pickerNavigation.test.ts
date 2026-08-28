import assert from "node:assert/strict";
import test from "node:test";

import { nextPickerIndex } from "./pickerNavigation.ts";

test("an empty result list never has a highlighted index", () => {
  assert.equal(nextPickerIndex(null, 0, 1), null);
  assert.equal(nextPickerIndex(0, 0, -1), null);
});

test("moving down starts at the first result and advances", () => {
  assert.equal(nextPickerIndex(null, 3, 1), 0);
  assert.equal(nextPickerIndex(0, 3, 1), 1);
});

test("moving up starts at the last result and retreats", () => {
  assert.equal(nextPickerIndex(null, 3, -1), 2);
  assert.equal(nextPickerIndex(2, 3, -1), 1);
});

test("navigation stops at the first and last result", () => {
  assert.equal(nextPickerIndex(0, 3, -1), 0);
  assert.equal(nextPickerIndex(2, 3, 1), 2);
});
