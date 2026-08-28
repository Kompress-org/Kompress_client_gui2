import assert from "node:assert/strict";
import test from "node:test";
import { archiveGuard, recordMutationGuard } from "./recordArchivePolicy.ts";

test("an archived row blocks all record mutation", () => {
  assert.equal(recordMutationGuard({ viewingArchived: true }), "Archived versions are read only.");
  assert.equal(recordMutationGuard({ viewingArchived: false }), null);
});

test("archive is allowed only for a clean, non-archived row", () => {
  assert.equal(archiveGuard({ viewingArchived: false, dirty: false }), null);
  assert.equal(archiveGuard({ viewingArchived: false, dirty: true }), "Save or discard the draft before archiving this record.");
  assert.equal(archiveGuard({ viewingArchived: true, dirty: false }), "This version is already archived and is read only.");
});
