import assert from "node:assert/strict";
import test from "node:test";
import {
  canRestore, itemDecisions, restoreBranches, restoreDecisions, type RestoreChange, type RestoreConflict, type RestorePreview,
} from "./restoreReview.ts";

const copy = { id: "4", version: "2", entry: null, overridden: true, underlying: { Decimal: "200" }, fromRecreatedOwner: false };
const change: RestoreChange = {
  column: "Cost", fieldType: "decimal", before: { Decimal: "130" }, after: { Decimal: "130" }, sourceChanged: true,
  manualBefore: null, manualAfter: null, copyBefore: copy, copyAfter: { ...copy, version: "1", underlying: { Decimal: "150" } },
};
const preview: RestorePreview = {
  previewToken: "review", changes: [], conflicts: [], conversions: [],
  items: [{ decisionKey: "", choices: [], selected: null, originalOwner: null, currentOwner: null,
    table: "Items", id: "9223372036854775807", version: "2", issue: null, conflicts: [], changes: [change], conversions: [], recreateParentIndex: null }],
};

test("one choice covers the entire deleted branch even with repeated IDs across tables", () => {
  const saved = preview.items[0];
  const tree: RestorePreview = { ...preview, items: [
    { ...saved, decisionKey: "restore-line", choices: ["keep", "recreate"], issue: "missing", selected: "recreate" },
    { ...saved, table: "Discounts", originalOwner: saved.id, recreateParentIndex: 0 },
    { ...saved, table: "Notes", originalOwner: saved.id, recreateParentIndex: 1 },
  ] };
  const roots = restoreBranches(tree.items)!;
  assert.equal(roots.length, 1);
  assert.equal(roots[0].children[0].children[0].item.table, "Notes");
  assert.deepEqual(itemDecisions(tree, new Map()), [{ key: "restore-line", action: "recreate" }]);
  assert.equal(canRestore(tree, true), true);
  tree.items[0].selected = null;
  assert.equal(canRestore(tree, true), false);
  tree.items[0].selected = "keep";
  tree.items.forEach(item => { item.changes = []; });
  assert.equal(canRestore(tree, true), false);
  tree.items[2].changes = [change];
  assert.equal(restoreBranches(tree.items), null);
});

test("a broken parent index or owner cannot hide an item in the confirmation", () => {
  const item = preview.items[0];
  for (const index of [-1, 0, 1, 2]) {
    const tree = { ...preview, items: [item, { ...item, originalOwner: "other", recreateParentIndex: index }] };
    assert.equal(restoreBranches(tree.items), null);
    assert.equal(canRestore(tree, true), false);
  }
});

test("a copy through a recreated owner must identify the saved parent of that item", () => {
  const saved = preview.items[0];
  const source = { ...copy, id: saved.id, fromRecreatedOwner: true };
  const tree: RestorePreview = { ...preview, items: [
    { ...saved, decisionKey: "restore-line", choices: ["keep", "recreate"], issue: "missing", selected: "recreate" },
    { ...saved, table: "Discounts", originalOwner: saved.id, recreateParentIndex: 0,
      changes: [{ ...change, copyAfter: source }] },
  ] };
  assert.equal(canRestore(tree, true), true);
  source.id = "3";
  assert.equal(canRestore(tree, true), false);
});

test("a child-only change, including a change of source at the same price, needs explicit selection", () => {
  assert.equal(canRestore(preview, false), false);
  assert.equal(canRestore(preview, true), true);
  assert.equal(canRestore({ ...preview, items: [] }, true), false);
  assert.equal(canRestore({ ...preview, items: [], changes: [change] }, false), true);
});

test("rate review permits a proof-only restore on the record or a selected child", () => {
  const rate = {
    evidence_id: "9223372036854775807", selection_reason: "", original: { amount: "12.00", currency: "USD" },
    converted: { amount: "10.00", currency: "EUR" }, conversion_basis_date: "2026-12-12", rate_date: "2026-12-11",
    source_id: "ecb", accounting_units: "1", foreign_units: "1.2", official_observation_id: "9007199254740993",
    custom_rate_record_id: null, custom_rate_version: null, custom_rate_row_revision: null,
  };
  const conversions = [{
    table_name: "Items", id: preview.items[0].id, amount_column: "Net", rate_column: "Sale", before_rate: null, after_rate: null, before_waiting: false,
    before: rate, after: { ...rate, evidence_id: "9223372036854775806", official_observation_id: "9007199254740992" }, waiting: false,
  }];
  const root = { ...preview, items: [], conversions };
  assert.equal(canRestore(root, false), true);
  assert.equal(canRestore({ ...root, previewToken: "" }, false), false);
  const item = { ...preview.items[0], changes: [], conversions };
  const child = { ...preview, items: [item] };
  assert.equal(canRestore(child, false), false);
  assert.equal(canRestore(child, true), true);
  assert.equal(canRestore({ ...child, items: [{ ...item, selected: "keep" }] }, true), false);
});

test("rate review blocks a hidden conversion under a skipped recreation branch", () => {
  const saved = preview.items[0];
  const tree: RestorePreview = { ...preview, items: [
    { ...saved, changes: [], decisionKey: "line", choices: ["keep", "recreate"], issue: "missing", selected: "keep" },
    { ...saved, changes: [], table: "Taxes", originalOwner: saved.id, recreateParentIndex: 0, conversions: [{
      table_name: "Taxes", id: saved.id, amount_column: "Tax", rate_column: "Sale", before_rate: null, after_rate: null, before_waiting: false, before: null, after: null, waiting: true,
    }] },
  ] };
  assert.equal(restoreBranches(tree.items), null);
  tree.items[0].selected = "recreate";
  assert.equal(canRestore(tree, true), true);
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
