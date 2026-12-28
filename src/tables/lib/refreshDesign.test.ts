import assert from "node:assert/strict";
import test from "node:test";
import { finishVisibilitySave, refreshDesign } from "./refreshDesign.ts";

const column = (column_id: string, name: string) => ({
  column_id, name, required: false, unique: false, selected_for_removal: false,
  option_value_aliases: [{ value: "paid", alias: "Paid" }],
});
const amount = column("1", "amount");
const status = column("2", "status");
const customer = column("3", "customer");
const saved = { owner: "amount", display: ["status"], indexes: ["status", "customer"], groups: [] };
const draft = {
  columns: [amount, { ...status, selected_for_removal: true }],
  aliases: { "1": "Total", "2": "status" }, order: ["2", "1"],
  options: { "2": { paid: "Settled" } }, required: { "1": true }, unique: { "2": true },
  owner: null, display: ["amount"], indexes: { saved: ["status"], draft: ["amount"] },
  groups: [{ columns: ["amount", "status"] }],
  ledger: { columnId: "1", postings: [{ link_column: "item", target_column: "quantity", date_column: "date" }] },
  pendingLedger: "amount",
};

test("appending columns keeps other designer edits and includes newly indexed fields", () => {
  const result = refreshDesign([amount, status, customer], saved, draft);
  assert.deepEqual(result.order, ["2", "1", "3"]);
  assert.deepEqual(result.aliases, { "1": "Total", "2": "status", "3": "customer" });
  assert.equal(result.required["1"], true);
  assert.equal(result.unique["2"], true);
  assert.equal(result.options["2"].paid, "Settled");
  assert.equal(result.columns[1].selected_for_removal, true);
  assert.deepEqual(result.indexes, ["amount", "customer"]);
  assert.equal(result.owner, null);
  assert.deepEqual(result.groups, draft.groups);
  assert.deepEqual(result.display, draft.display);
  assert.equal(result.ledger, draft.ledger);
  assert.equal(result.pendingLedger, "amount");
});

test("physical reordering keeps server order and remaps edited references by column ID", () => {
  const renamed = { ...amount, name: "value", unique: true };
  const result = refreshDesign([status, customer, renamed], saved, { ...draft, order: ["1", "2"] });
  assert.deepEqual(result.order, ["2", "3", "1"]);
  assert.equal(result.aliases["1"], "Total");
  assert.equal(result.unique["1"], true);
  assert.deepEqual(result.display, ["value"]);
  assert.deepEqual(result.groups, [{ columns: ["value", "status"] }]);
  assert.equal(result.pendingLedger, "value");
});

test("removing a column keeps surviving drafts without applying them to same-name replacements", () => {
  const result = refreshDesign([column("4", "amount"), status], saved, draft);
  assert.deepEqual(result.order, ["4", "2"]);
  assert.equal(result.aliases["4"], "amount");
  assert.equal(result.required["4"], false);
  assert.equal(result.ledger, null);
  assert.equal(result.pendingLedger, null);
  assert.equal(result.options["2"].paid, "Settled");
  assert.deepEqual(result.display, []);
  assert.deepEqual(result.groups, [{ columns: ["status"] }]);
});

test("a successful visibility write invalidates the owning session even after leaving the designer", () => {
  let invalidations = 0;
  const invalidate = () => { invalidations++; };
  assert.equal(finishVisibilitySave(true, () => false, invalidate), false);
  assert.equal(invalidations, 1);
  assert.equal(finishVisibilitySave(false, () => true, invalidate), true);
  assert.equal(invalidations, 1);
  assert.equal(finishVisibilitySave(true, () => invalidations === 1, invalidate), true);
  assert.equal(invalidations, 2);
});
