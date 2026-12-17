import assert from "node:assert/strict";
import test from "node:test";
import { canRestore, type RestorePreview } from "./restoreReview.ts";

const copy = { id: "4", version: "2", entry: null, overridden: true, underlying: "200" };
const change = {
  column: "Cost", fieldType: "decimal", before: "130", after: "130", sourceChanged: true,
  copyBefore: copy, copyAfter: { ...copy, version: "1", underlying: "150" },
};
const preview: RestorePreview = {
  previewToken: "review", changes: [],
  items: [{ table: "Items", id: "9223372036854775807", version: "2", issue: null, changes: [change] }],
};

test("a child-only change, including a change of source at the same price, needs explicit selection", () => {
  assert.equal(canRestore(preview, false), false);
  assert.equal(canRestore(preview, true), true);
  assert.equal(canRestore({ ...preview, items: [] }, true), false);
  assert.equal(canRestore({ ...preview, items: [], changes: [change] }, false), true);
});

test("incomplete or blocked preview cannot restore any part of the selection", () => {
  assert.equal(canRestore(undefined, true), false);
  assert.equal(canRestore({ ...preview, previewToken: "" }, true), false);
  for (const issue of ["missing", "extra", "moved", "restricted", "ledger", "unavailable"] as const) {
    assert.equal(canRestore({ ...preview, changes: [change], items: [{ ...preview.items[0], issue }] }, true), false);
  }
});
