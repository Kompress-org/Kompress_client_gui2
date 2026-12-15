import assert from "node:assert/strict";
import test from "node:test";
import { recordMutationGuard } from "./recordArchivePolicy.ts";

test("a saved version blocks all record mutation", () => {
  assert.equal(recordMutationGuard({ viewingSavedVersion: true }), "Saved versions are read only.");
  assert.equal(recordMutationGuard({ viewingSavedVersion: false }), null);
});
