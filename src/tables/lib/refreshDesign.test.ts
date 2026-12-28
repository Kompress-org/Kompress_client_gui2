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
  ledger: null, unresolved: [],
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

const original = {
  source: column("1", "state"), link: column("2", "item"), date: column("3", "issued"),
  table: { id: "20", name: "stock" }, target: column("7", "status"),
};
const posting = { link_column: "item", target_column: "status", date_column: "issued", direction: 0 };
const unresolved = { source: "state", target: "stock", posting };

function schema(patch: Partial<typeof original> = {}, sourceType = "text", otherTargets: ReturnType<typeof column>[] = []) {
  const { source, link, date, table, target } = { ...original, ...patch };
  const columns = [
    { ...source, field_type: sourceType },
    { ...link, link_target: table.name },
    { ...date, field_type: "date", required: true },
  ].filter(field => field.name);
  const links = link.name ? [{ name: link.name, target: table.name }] : [];
  const targets = [target, ...otherTargets];
  const tables = [
    { id: "10", name: "orders", columns, column_behaviors: Object.fromEntries(columns.map(field => [field.name, field])) },
    { ...table, columns: targets, column_behaviors: Object.fromEntries(targets.map(field => [field.name, field])) },
  ];
  return { columns, schema: { table: "orders", tables, links }, offered: [{ link: link.name, table: table.name, target: target.name }] };
}

function refreshPostings(next: ReturnType<typeof schema>, postings = [posting], previous = schema()) {
  return refreshDesign(next.columns, saved, {
    ...draft, columns: previous.columns, order: ["1", "2", "3"],
    ledger: { editor: { columnId: "1", postings }, before: previous.schema, after: next.schema, offered: next.offered },
  });
}

test("designer refresh retains a ledger posting only with its original source, link, date and destination IDs", () => {
  const result = refreshPostings(schema());
  assert.deepEqual(result.ledger, { columnId: "1", postings: [posting] });
  assert.deepEqual(result.unresolved, []);
});

test("ledger drafts follow renamed links, dates, tables and target columns by ID", () => {
  const result = refreshPostings(schema({
    source: column("1", "progress"), link: column("2", "product"), date: column("3", "posted"),
    table: { id: "20", name: "inventory" }, target: column("7", "availability"),
  }));
  assert.deepEqual(result.ledger?.postings, [
    { ...posting, link_column: "product", date_column: "posted", target_column: "availability" },
  ]);
  assert.deepEqual(result.unresolved, []);
});

test("removed or same-name replacement links and dates require repair without losing the original posting", () => {
  for (const patch of [
    { link: column("2", "") }, { link: column("12", "item") },
    { date: column("3", "") }, { date: column("13", "issued") },
    { link: column("12", "item"), table: { id: "21", name: "other" } },
  ]) {
    const result = refreshPostings(schema(patch));
    assert.deepEqual(result.ledger?.postings, []);
    assert.deepEqual(result.unresolved, [unresolved]);
  }
});

test("ledger drafts reject changed destination tables and replaced target columns even when offered by name", () => {
  for (const patch of [
    { table: { id: "21", name: "other" } }, { table: { id: "21", name: "stock" } },
    { target: column("17", "status") }, { target: column("0", "status") },
  ]) {
    const result = refreshPostings(schema(patch));
    assert.deepEqual(result.ledger?.postings, []);
    assert.deepEqual(result.unresolved, [unresolved]);
  }
});

test("ledger repair keeps valid postings editable and preserves choices the picker no longer offers", () => {
  const other = { ...posting, target_column: "archived" };
  const next = schema();
  const previous = schema({}, "text", [column("8", "archived")]);
  const result = refreshPostings(next, [other, posting], previous);
  assert.deepEqual(result.ledger?.postings, [posting]);
  assert.deepEqual(result.unresolved, [{ ...unresolved, posting: other }]);
  next.offered = [];
  assert.deepEqual(refreshPostings(next).unresolved, [unresolved]);
  const optionalDate = schema();
  optionalDate.columns[2].required = false;
  assert.deepEqual(refreshPostings(optionalDate).unresolved, [unresolved]);
});

test("a replacement source cannot inherit a posting draft or a request to clear all postings", () => {
  const next = schema({ source: column("11", "state") });
  const result = refreshPostings(next);
  assert.equal(result.ledger, null);
  assert.deepEqual(result.unresolved, [unresolved]);
  const clearing = refreshPostings(next, []);
  assert.equal(clearing.ledger, null);
  assert.deepEqual(clearing.unresolved, [{ source: "state", target: "", posting: null }]);
});

test("later structural refreshes keep unresolved postings separate even when their names reappear", () => {
  const missing = schema({ link: column("2", "") });
  const first = refreshPostings(missing);
  assert.ok(first.ledger);
  const replacement = schema({ link: column("22", "item") });
  const again = refreshDesign(replacement.columns, saved, {
    ...draft, columns: missing.columns, unresolved: first.unresolved,
    ledger: { editor: first.ledger, before: missing.schema, after: replacement.schema, offered: replacement.offered },
  });
  assert.deepEqual(again.ledger?.postings, []);
  assert.deepEqual(again.unresolved, [unresolved]);
  assert.deepEqual(refreshDesign(replacement.columns, saved).unresolved, []);
});

test("undated quantity postings retain their direction and block a link pointing to a different table", () => {
  const quantity = { ...posting, date_column: "", direction: 1 };
  const previous = schema({}, "numeric");
  const next = schema({ link: column("2", "product") }, "numeric");
  const result = refreshPostings(next, [quantity], previous);
  assert.deepEqual(result.ledger?.postings, [{ ...quantity, link_column: "product" }]);
  next.schema.links[0].target = "other";
  const changed = refreshPostings(next, [quantity], previous);
  assert.deepEqual(changed.ledger?.postings, []);
  assert.deepEqual(changed.unresolved, [{ ...unresolved, posting: quantity }]);
});
