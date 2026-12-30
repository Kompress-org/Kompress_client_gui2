import assert from "node:assert/strict";
import test from "node:test";
import { blueprintTables, type BlueprintTable } from "./blueprintTables.ts";

const table = (name: string, global = false): BlueprintTable => ({ name, global, columns: [], scripts: [] });
const rows = (tables: BlueprintTable[], extra = {}) => {
  const blueprint = {
    format: "kompress-profile-blueprint", version: 5, source_profile: "source", modules: [], module_tables: [], reports: [],
    tables, profile: { description: null, is_active: true, documents: { templates: [], enabled_templates: [], invoice_bindings: [], ...extra } },
  };
  return blueprintTables(blueprint);
};

test("incoming links block removal by case-insensitive name and matching scope", () => {
  const owner = table("Invoices");
  owner.columns.push({ name: "Account", field_type: "link(ACCOUNTS)" });
  const result = rows([table("Accounts"), table("Accounts", true), owner]);
  assert.deepEqual(result.map(({ blockers }) => blockers), [["Invoices"], [], []]);
  assert.deepEqual(rows([table("Accounts")])[0].blockers, []);
});

test("self-links do not prevent removal but family children do", () => {
  const root = table("Root");
  root.columns.push({ name: "Root", field_type: "link(Root)" });
  assert.deepEqual(rows([root])[0].blockers, []);
  const child = { ...table("Child"), root_table: "ROOT" };
  assert.deepEqual(rows([root, child]).map(({ blockers }) => blockers), [["Child"], []]);
});

test("template roots and binding targets and sources prevent removal", () => {
  const result = rows([table("Root"), table("Target"), table("Source"), table("Source", true)], {
    enabled_templates: [{ template_name: "Invoice", root_table: "root", input_table_name: "root" }],
    invoice_bindings: [{ template_name: "Invoice", table: "target", column: "Value", field_path: "value", source_table: "source" }],
  });
  assert.deepEqual(result.map(({ blockers }) => blockers), [["Invoice"], ["Invoice"], ["Invoice"], []]);
});

test("shared template lists and longer links retain their source tables", () => {
  const result = rows([table("Items"), table("Address"), table("Address", true)], {
    enabled_templates: [{ template_name: "A", root_table: "Invoices", existing_tables: { lists: [{ table_name: "Items" }] } }],
    invoice_bindings: [{ template_name: "B", table: "customer", later_columns: [{ table: "Address", global: true }] }],
  });
  assert.deepEqual(result.map(({ blockers }) => blockers), [["A"], [], ["B"]]);
});

test("script references block removal without matching longer table names", () => {
  const owner = table("Invoices");
  owner.scripts!.push({ column: "Value", script: '(lookup "profile.ACCOUNTS" "1")' });
  assert.deepEqual(rows([table("Accounts"), table("Account"), owner]).map(({ blockers }) => blockers), [["Invoices"], [], []]);
});

test("empty parsed blueprints have no table rows", () => {
  assert.deepEqual(blueprintTables({ tables: [] }), []);
});

test("ACCOUNT ownership is required by accounting, ledger links and ledger scripts", () => {
  const catalog = { ...table("Uc_Osnova"), columns: [{ name: "Value", field_type: "ACCOUNT" }] };
  const accounting = { ...table("Uctovnictvo"), columns: [{ name: "accounting", field_type: "accounting" }] };
  const linked = { ...table("Balances"), columns: [{ name: "Account", field_type: "link(LEDGER_ACCOUNTS)" }] };
  const scripted = { ...table("Report"), scripts: [{ column: "Value", script: '(steel_get_column "ledger_accounts" "id")' }] };
  assert.deepEqual(rows([catalog, accounting, linked, scripted])[0].blockers,
    ["Uctovnictvo", "Balances", "Report"]);
  assert.deepEqual(rows([catalog])[0].blockers, []);
});

test("money and quantity columns alone do not require an ACCOUNT catalogue", () => {
  const catalog = { ...table("Accounts"), columns: [{ name: "Value", field_type: "account" }] };
  const prices = { ...table("Prices"), columns: [{ name: "Value", field_type: "money" }] };
  assert.deepEqual(rows([catalog, prices])[0].blockers, []);
});

test("related aggregates protect unnamed intermediate tables on reverse FK paths", () => {
  const source = { ...table("Source"), columns: [{ name: "Anchor", field_type: "link(Anchor)" }],
    scripts: [{ column: "Value", script: '(steel_related_count_rows "End" "Anchor")' }] };
  const bridge = { ...table("Bridge"), columns: [
    { name: "Anchor", field_type: "link(Anchor)" }, { name: "End", field_type: "link(End)" },
  ] };
  const result = rows([source, table("Anchor"), bridge, table("End"), table("Unrelated")]);
  assert.deepEqual(result[2].blockers, ["Source"]);
  assert.deepEqual(result[4].blockers, []);
  const globals = [source, table("Anchor"), bridge, table("End")].map((item) => ({
    ...item, global: true,
  }));
  assert.deepEqual(rows(globals)[2].blockers, ["Source"]);
  assert.deepEqual(rows([table("Anchor"), bridge, table("End")])[1].blockers, []);
});

test("omitted global defaults and shared declarations resolve incoming links", () => {
  const target = { name: "Countries", global: true, columns: [] };
  const owner = { name: "Invoices", columns: [{ name: "Country", field_type: "link(Countries)" }] };
  assert.deepEqual(rows([target, owner]).map(({ blockers }) => blockers), [["Invoices"], []]);
});
