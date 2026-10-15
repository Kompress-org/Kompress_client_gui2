import assert from "node:assert/strict";
import test from "node:test";
import { parseBinding, parseSetup, transitions, DocumentKind, businessSetupIssues, businessSetupWarnings, type Table } from "./contracts.ts";
import { parseBlueprintDraft } from "../../lib/blueprintDraft.ts";

test("terminal documents cannot reopen and quote/order transitions stay distinct", () => {
  assert.deepEqual(transitions(DocumentKind.Quote, "sent"), ["draft", "accepted", "cancelled"]);
  assert.deepEqual(transitions(DocumentKind.Order, "confirmed"), ["cancelled"]);
  for (const state of ["accepted", "cancelled", "Sent", "unknown"]) assert.deepEqual(transitions(DocumentKind.Quote, state), []);
  assert.deepEqual(transitions(DocumentKind.Order, "sent"), []);
});
test("bindings retain exact column identities and reject ambiguous roles", () => {
  const binding = { table_id: "9007199254740993", state_column_id: "21", customer_column_id: "22", total_column_id: "23", kind: 1, line_link_column_ids: ["50"] };
  assert.deepEqual(parseBinding(binding), binding);
  for (const invalid of [{ ...binding, kind: 0 }, { ...binding, table_id: 9007199254740993 }, { ...binding, line_link_column_ids: ["50", "50"] }, { ...binding, customer_column_id: 22 }, { ...binding, total_column_id: undefined }, { ...binding, customer_column_id: "" }]) assert.throws(() => parseBinding(invalid));
  assert.throws(() => parseSetup({ enabled: true, bindings: [], tables: [{ id: "1", name: "quotes", columns: [{ id: "2", name: "state", field_type: "text", linked_table_id: 1 }] }], configuration_tables: [] }));
  assert.deepEqual(parseSetup({ enabled: true, bindings: [], tables: [], configuration_tables: ["sales_bindings"] }).configuration_tables, ["sales_bindings"]);
  for (const configuration_tables of [undefined, ["quotes"]]) assert.throws(() => parseSetup({ enabled: true, bindings: [], tables: [], configuration_tables }));
});
test("existing and Sales blueprints retain all profile configuration", () => {
  const original = { format: "komp-ac-profile-blueprint", version: 4, modules: ["sales"], module_tables: [], reports: [], tables: [],
    profile: { sales_bindings: [{ table: "Quotes", state_column: "Approval", kind: "Quote", lines: [{ table: "Items", parent_column: "Quote" }] }] } };
  assert.deepEqual(parseBlueprintDraft(JSON.stringify(original)), original);
  const configured = structuredClone(original);
  Object.assign(configured.profile.sales_bindings[0], { customer_column: "Client", total_column: "Agreed amount" });
  assert.deepEqual(parseBlueprintDraft(JSON.stringify(configured)), configured);
  const legacy = { ...original, modules: [], profile: {} };
  assert.deepEqual(parseBlueprintDraft(JSON.stringify(legacy)), legacy);
});

test("setup guidance follows column identities and required/script metadata", () => {
  const binding = { table_id: "1", state_column_id: "2", customer_column_id: "3", total_column_id: "4", kind: DocumentKind.Quote, line_link_column_ids: [] };
  const table: Table = { id: "1", name: "offers", columns: [
    { id: "3", name: "Renamed customer", field_type: "link(clients)", linked_table_id: "10", required: true, calculated: false, currency: "" },
    { id: "4", name: "Agreed amount", field_type: "MONEY", linked_table_id: "", required: false, calculated: true, currency: "EUR" },
  ] };
  assert.deepEqual(businessSetupIssues(binding, table), []);
  assert.deepEqual(businessSetupWarnings(binding, table), []);
  assert.deepEqual(parseSetup({ enabled: true, bindings: [binding], tables: [table], configuration_tables: [] }).tables, [table]);
  table.columns[1].calculated = false;
  assert.deepEqual(businessSetupIssues(binding, table), []);
  assert.deepEqual(businessSetupWarnings(binding, table), ["sales-total-calculation-warning"]);
  table.columns[0].required = false;
  assert.deepEqual(businessSetupIssues(binding, table), ["sales-customer-required"]);
  assert.deepEqual(businessSetupIssues({ ...binding, customer_column_id: "", total_column_id: "" }, table), ["sales-customer-missing", "sales-total-missing"]);
  table.columns[1].currency = "";
  assert.ok(businessSetupIssues(binding, table).includes("sales-total-missing"));
  assert.deepEqual(businessSetupWarnings(binding, table), []);
  table.columns[1].currency = "EUR";
  table.columns[1].field_type = "numeric";
  assert.ok(businessSetupIssues(binding, table).includes("sales-total-missing"));
  assert.deepEqual(businessSetupWarnings(binding, table), []);
  assert.throws(() => parseSetup({ enabled: true, bindings: [binding], tables: [{ ...table, columns: [{ ...table.columns[0], required: "true" }] }], configuration_tables: [] }));
});
