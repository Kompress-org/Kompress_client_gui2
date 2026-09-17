import assert from "node:assert/strict";
import test from "node:test";
import { displayAccountPath, storeAccountPath } from "./accountPathEncoding.ts";

test("transfer account editors round-trip paths without exposing storage JSON", () => {
  const stored = '["221","Bank-EUR"]';
  const displayed = displayAccountPath(stored, "segments");
  assert.equal(displayed, "221/Bank-EUR");
  assert.equal(storeAccountPath(displayed, "segments"), stored);
  assert.deepEqual(JSON.parse(storeAccountPath('221/Bank \"A\"', "segments")), ["221", 'Bank \"A\"']);
});

test("ordinary account paths and malformed stored values are not silently rewritten", () => {
  assert.equal(displayAccountPath("221/001"), "221/001");
  assert.equal(storeAccountPath("221/001"), "221/001");
  assert.equal(displayAccountPath("[invalid", "segments"), "[invalid");
  assert.equal(displayAccountPath('[1,"bank"]', "segments"), '[1,"bank"]');
  assert.equal(storeAccountPath("", "segments"), "");
});
