import assert from "node:assert/strict";
import test from "node:test";
import { saveVersionGuard, recordMutationGuard } from "./recordArchivePolicy.ts";

test("a saved version blocks all record mutation", () => {
  assert.equal(recordMutationGuard({ viewingSavedVersion: true }), "Saved versions are read only.");
  assert.equal(recordMutationGuard({ viewingSavedVersion: false }), null);
});

test("saving a version requires a clean current row", () => {
  assert.equal(saveVersionGuard({ viewingSavedVersion: false, dirty: false }), null);
  assert.equal(saveVersionGuard({ viewingSavedVersion: false, dirty: true }), "Save or discard the draft before saving a version of this record.");
  assert.equal(saveVersionGuard({ viewingSavedVersion: true, dirty: false }), "This saved version is read only.");
});
