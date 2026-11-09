import assert from "node:assert/strict";
import test from "node:test";
import { blueprintImportSummary, type BlueprintImportAction } from "./blueprintImportPlan.ts";

const action = (action: string, resource: string, detail = "server explanation"): BlueprintImportAction => ({ action, resource, detail });

test("import review separates user tables from internal module operations", () => {
  const blueprint = { tables: [
    { name: "Prijem_Vydaj", global: false }, { name: "Uc_Osnova", global: false }, { name: "adresar", global: true },
  ] };
  const configuration = [
    action("add", "profile/accounting_currency", 'set imported accounting currency to Some("EUR")'),
    action("add", "table/Uc_Osnova/account-catalogue"),
    action("create", "module-table/accounting/journal_lines"),
    action("reuse", "profile/documents_typst/verification"),
  ];
  const actions = [
    action("enable", "profile/rok_2017b/module/accounting"),
    action("enable", "profile/rok_2017b/module/documents_typst"),
    action("create", "profile/rok_2017b"),
    action("create", "profile/rok_2017b/Prijem_Vydaj"),
    action("create", "profile/rok_2017b/Uc_Osnova"),
    action("reuse", "global/adresar"), ...configuration,
  ];
  const before = structuredClone(actions);
  assert.deepEqual(blueprintImportSummary(actions, blueprint, "rok_2017b"), {
    profile: "create", created: ["Prijem_Vydaj", "Uc_Osnova"], reused: ["global.adresar"],
    modules: ["accounting", "documents_typst"], configuration, conflicts: [],
  });
  assert.deepEqual(actions, before);
});

test("conflicts remain visible and do not become successful table changes", () => {
  const input = [action("reuse", "profile/target"), action("conflict", "profile/target/orders", "Columns differ"),
    action("conflict", "profile/target/module-table/accounting/journal_lines", "Settings differ")];
  const summary = blueprintImportSummary(input, { tables: [{ name: "orders", global: false }] }, "target");
  assert.equal(summary.profile, "reuse");
  assert.deepEqual(summary.created, []);
  assert.deepEqual(summary.reused, []);
  assert.deepEqual(summary.conflicts, [{ ...input[1], resource: "orders", global: false, table: { name: "orders", global: false } }, { ...input[2], global: false, table: null }]);
  assert.deepEqual(summary.configuration, []);
});

test("unknown actions and reports remain available without being counted as user tables", () => {
  const actions = [action("create", "profile/target/report/id (Sales)"), action("future-action", "new/resource"),
    action("create", "profile/another/orders")];
  const summary = blueprintImportSummary(actions, { tables: [{ name: "orders", global: false }] }, "target");
  assert.deepEqual(summary.configuration, actions);
  assert.deepEqual(summary.created, []);
  assert.equal(summary.profile, null);
});

test("sourced import operations remain visible and do not rewrite portable snapshots", () => {
  const blueprint = { tables: [{ name: "orders", global: false, value_sources: [
    { output: "1", selector: "2", position: 0, option: "manual", source: "Manual" },
  ] }] };
  const before = structuredClone(blueprint);
  const sourced = action("add", "profile/target/orders/value-sources", "Install sourced value metadata");
  const summary = blueprintImportSummary([action("create", "profile/target/orders"), sourced], blueprint, "target");
  assert.deepEqual(summary.created, ["orders"]);
  assert.deepEqual(summary.configuration, [sourced]);
  assert.deepEqual(blueprint, before);
});

test("global table conflicts retain structured differences and shared status", () => {
  const differences = { only_in_blueprint: [], only_stored: ["Firma"], changed_columns: [], column_order_differs: false, other_parts: [] };
  const input: BlueprintImportAction = { ...action("conflict", "global/adresar"), differences };
  const summary = blueprintImportSummary([input], { tables: [{ name: "adresar", global: true }] }, "target");
  assert.deepEqual(summary.conflicts, [{ ...input, resource: "global.adresar", global: true, table: { name: "adresar", global: true } }]);
});
