import assert from "node:assert/strict";
import test from "node:test";
import { blueprintTableRemovalBlockers, blueprintTables, type BlueprintTable } from "./blueprintTables.ts";

const table = (name: string, global = false): BlueprintTable => ({ name, global, columns: [], links: [], scripts: [] });
const rows = (tables: BlueprintTable[], extra = {}) => blueprintTables(JSON.stringify({
  tables, profile: { documents_typst: { templates: [], enabled_templates: [], invoice_bindings: [], ...extra } },
}));

test("incoming links block removal by case-insensitive name and matching scope", () => {
  const owner = table("Invoices");
  owner.links.push({ target_table: "ACCOUNTS", target_global: false });
  const result = rows([table("Accounts"), table("Accounts", true), owner]);
  assert.deepEqual(result.map(({ blockers }) => blockers), [["Invoices"], [], []]);
  assert.deepEqual(rows([table("Accounts")])[0].blockers, []);
});

test("self-links do not prevent removal but family children do", () => {
  const root = table("Root");
  root.links.push({ target_table: "Root", target_global: false });
  assert.deepEqual(rows([root])[0].blockers, []);
  const child = { ...table("Child"), root_table: "ROOT" };
  assert.deepEqual(rows([root, child]).map(({ blockers }) => blockers), [["Child"], []]);
});

test("template roots and binding targets and sources prevent removal", () => {
  const result = rows([table("Root"), table("Target"), table("Source"), table("Source", true)], {
    enabled_templates: [{ template_name: "Invoice", root_table: "root" }],
    invoice_bindings: [{ template_name: "Invoice", table: "target", source_table: "source" }],
  });
  assert.deepEqual(result.map(({ blockers }) => blockers), [["Invoice"], ["Invoice"], ["Invoice"], []]);
});

test("script references block removal without matching longer table names", () => {
  const owner = table("Invoices");
  owner.scripts.push({ script: '(lookup "profile.ACCOUNTS" "1")' });
  assert.deepEqual(rows([table("Accounts"), table("Account"), owner]).map(({ blockers }) => blockers), [["Invoices"], [], []]);
});

test("invalid files do not crash the table list", () => {
  for (const json of ["", "{", "null", "{}", '{"tables":[null],"enabled_templates":[],"invoice_bindings":[]}']) {
    assert.deepEqual(blueprintTables(json), []);
  }
});

test("ACCOUNT ownership is required by accounting, ledger links and ledger scripts", () => {
  const catalog = { ...table("Uc_Osnova"), columns: [{ field_type: "ACCOUNT" }] };
  const accounting = { ...table("Uctovnictvo"), accounting: {} };
  const linked = { ...table("Balances"), links: [{ target_table: "LEDGER_ACCOUNTS", target_global: false }] };
  const scripted = { ...table("Report"), scripts: [{ script: '(steel_get_column "ledger_accounts" "id")' }] };
  assert.deepEqual(rows([catalog, accounting, linked, scripted])[0].blockers,
    ["Uctovnictvo", "Balances", "Report"]);
  assert.deepEqual(rows([catalog])[0].blockers, []);
});

test("money and quantity columns alone do not require an ACCOUNT catalogue", () => {
  const catalog = { ...table("Accounts"), columns: [{ field_type: "account" }] };
  const prices = { ...table("Prices"), columns: [{ field_type: "money" }] };
  assert.deepEqual(rows([catalog, prices])[0].blockers, []);
});

test("related aggregates protect unnamed intermediate tables on reverse FK paths", () => {
  const source = { ...table("Source"), links: [{ target_table: "Anchor", target_global: false }],
    scripts: [{ script: '(steel_related_count_rows "End" "Anchor")' }] };
  const bridge = { ...table("Bridge"), links: [
    { target_table: "Anchor", target_global: false }, { target_table: "End", target_global: false },
  ] };
  const result = rows([source, table("Anchor"), bridge, table("End"), table("Unrelated")]);
  assert.deepEqual(result[2].blockers, ["Source"]);
  assert.deepEqual(result[4].blockers, []);
  const globals = [source, table("Anchor"), bridge, table("End")].map((item) => ({
    ...item, global: true, links: item.links.map((link) => ({ ...link, target_global: true })),
  }));
  assert.deepEqual(rows(globals)[2].blockers, ["Source"]);
  assert.deepEqual(rows([table("Anchor"), bridge, table("End")])[1].blockers, []);
});

test("sourced definitions prevent removing their source table even without a redundant link entry", () => {
  const prices = { name: "prices", global: false, columns: [], links: [], scripts: [] };
  const orders = { name: "orders", global: false, columns: [], links: [], scripts: [], value_sources: [
    { output: "1", selector: "2", position: 0, option: "prices", source: { Table: { global: false, table: "prices", column: "7", link: "3" } } },
  ] };
  assert.deepEqual(blueprintTableRemovalBlockers({ tables: [prices, orders] }, prices), ["orders"]);
});
