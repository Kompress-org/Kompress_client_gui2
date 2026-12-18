import assert from "node:assert/strict";
import test from "node:test";
import {
  canRestore, itemDecisions, restoreDecisions, type RestoreChange, type RestoreConflict, type RestorePreview,
} from "./restoreReview.ts";

const copy = { id: "4", version: "2", entry: null, overridden: true, underlying: { Decimal: "200" } };
const change: RestoreChange = {
  column: "Cost", fieldType: "decimal", before: { Decimal: "130" }, after: { Decimal: "130" }, sourceChanged: true,
  manualBefore: null, manualAfter: null, copyBefore: copy, copyAfter: { ...copy, version: "1", underlying: { Decimal: "150" } },
};
const preview: RestorePreview = {
  previewToken: "review", changes: [], conflicts: [],
  items: [{ decisionKey: "", choices: [], selected: null, originalOwner: null, currentOwner: null,
    table: "Items", id: "9223372036854775807", version: "2", issue: null, conflicts: [], changes: [change] }],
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
  for (const issue of ["missing", "extra", "moved", "restricted", "ledger", "unavailable", "incompatible"] as const) {
    assert.equal(canRestore({ ...preview, changes: [change], items: [{ ...preview.items[0], issue }] }, true), false);
  }
});

test("membership changes only apply after the server returns the exact reviewed decision", () => {
  const item = { ...preview.items[0], issue: "extra" as const, decisionKey: "before", choices: ["keep", "delete_extra"] as const };
  const pending: RestorePreview = { ...preview, items: [{ ...item, choices: [...item.choices] }] };
  assert.deepEqual(itemDecisions(pending, new Map([["before", "move_back"]])), []);
  assert.deepEqual(itemDecisions(pending, new Map([["another", "delete_extra"]])), []);
  const selected = new Map([["before", "delete_extra" as const]]);
  assert.deepEqual(itemDecisions(pending, selected), [{ key: "before", action: "delete_extra" }]);
  assert.equal(canRestore(pending, true), false);
  const review: RestorePreview = { ...pending, items: [{ ...pending.items[0], selected: "delete_extra" }] };
  assert.equal(canRestore(review, true), true);
  assert.equal(canRestore({ ...review, previewToken: "" }, true), false);
  assert.equal(canRestore(review, false), false);
  assert.deepEqual(itemDecisions(review, new Map()), itemDecisions(pending, selected));
});

const removed: RestoreConflict = {
  kind: "removed", current: null, resolved: false,
  keep: {
    tableId: "7", rowId: "11", version: "2", rowRevision: "9223372036854775807",
    schemaRevision: "9223372036854775806", columnId: "9223372036854775805",
  },
  saved: {
    key: "9223372036854775805", name: "Cost", currentName: null,
    fieldType: "money", value: { Money: { amount: "150.00", currency: "EUR" } }, unavailable: false,
  },
};

test("a standalone posting input needs explicit review even when the ordinary fields can be restored", () => {
  const count = { ...removed.saved, name: "Count", fieldType: "integer" as const };
  const quantity: RestoreConflict = {
    ...removed, kind: "ledger_input", saved: { ...count, value: { Integer: "100" } },
    current: { ...count, value: { Integer: "90" } },
  };
  const row = { ...preview, items: [], changes: [change], conflicts: [quantity] };
  assert.equal(canRestore(row, false), false);
  assert.deepEqual(restoreDecisions(row, new Set([quantity.keep])), [quantity.keep]);
  assert.equal(canRestore({ ...row, conflicts: [{ ...quantity, resolved: true }] }, false), true);
});

test("a parent conflict requires a new server preview after choosing to skip the field", () => {
  const blocked = { ...preview, changes: [change], conflicts: [removed], items: [] };
  assert.equal(canRestore(blocked, false), false);
  assert.deepEqual(restoreDecisions(blocked, new Set()), []);
  assert.deepEqual(restoreDecisions(blocked, new Set([removed.keep])), [removed.keep]);
  assert.equal(canRestore(blocked, false), false);
  const review = { ...blocked, conflicts: [{ ...removed, resolved: true }] };
  assert.equal(canRestore({ ...review, previewToken: "" }, false), false);
  assert.equal(canRestore(review, false), true);
  assert.deepEqual(restoreDecisions(review, new Set()), [removed.keep]);
});

test("identically named fields on different rows require separate decisions in preview order", () => {
  const child: RestoreConflict = {
    ...removed, kind: "currency_changed", keep: { ...removed.keep, tableId: "8", rowId: preview.items[0].id },
    current: { ...removed.saved, value: { Money: { amount: "175.00", currency: "USD" } } },
  };
  const tree = { ...preview, conflicts: [removed], items: [{ ...preview.items[0], conflicts: [child] }] };
  assert.equal(canRestore(tree, true), false);
  assert.deepEqual(restoreDecisions(tree, new Set([removed.keep])), [removed.keep]);
  assert.deepEqual(restoreDecisions(tree, new Set([child.keep, removed.keep])), [removed.keep, child.keep]);
  assert.deepEqual(restoreDecisions(tree, new Set([{ ...child.keep }])), []);
  assert.equal(canRestore({ ...tree, conflicts: [{ ...removed, resolved: true }] }, true), false);
  assert.equal(canRestore({
    ...tree, conflicts: [{ ...removed, resolved: true }],
    items: [{ ...preview.items[0], conflicts: [{ ...child, resolved: true }] }],
  }, true), true);
});
