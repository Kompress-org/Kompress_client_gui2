import assert from "node:assert/strict";
import test from "node:test";
import { parseBinding, parseSetup, transitions, DocumentKind } from "./contracts.ts";
import { parseBlueprintDraft } from "../../lib/blueprintDraft.ts";

test("terminal documents cannot reopen and quote/order transitions stay distinct", () => {
  assert.deepEqual(transitions(DocumentKind.Quote, "sent"), ["draft", "accepted", "cancelled"]);
  assert.deepEqual(transitions(DocumentKind.Order, "confirmed"), ["cancelled"]);
  for (const state of ["accepted", "cancelled", "Sent", "unknown"]) assert.deepEqual(transitions(DocumentKind.Quote, state), []);
  assert.deepEqual(transitions(DocumentKind.Order, "sent"), []);
});
test("bindings retain exact column identities and reject ambiguous roles", () => {
  const binding = { table_id: "9007199254740993", state_column_id: "21", kind: 1, line_link_column_ids: ["50"], revision: "1" };
  assert.deepEqual(parseBinding(binding), binding);
  for (const invalid of [{ ...binding, kind: 0 }, { ...binding, table_id: 9007199254740993 }, { ...binding, line_link_column_ids: ["50", "50"] }]) assert.throws(() => parseBinding(invalid));
  assert.throws(() => parseSetup({ enabled: true, bindings: [], tables: [{ id: "1", name: "quotes", columns: [{ id: "2", name: "state", field_type: "text", linked_table_id: 1 }] }] }));
});
test("existing and Sales blueprints retain all profile configuration", () => {
  const original = { format: "komp-ac-profile-blueprint", version: 3, modules: ["sales"], module_tables: [], reports: [], tables: [],
    profile: { sales_bindings: [{ table: "Quotes", state_column: "Approval", kind: "Quote", lines: [{ table: "Items", parent_column: "Quote" }] }] } };
  assert.deepEqual(parseBlueprintDraft(JSON.stringify(original)), original);
  const legacy = { ...original, modules: [], profile: {} };
  assert.deepEqual(parseBlueprintDraft(JSON.stringify(legacy)), legacy);
});
