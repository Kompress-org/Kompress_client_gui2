import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";
import { BlueprintAction, blueprintActionLabelKey, blueprintImportTableStatuses, blueprintImportSummary, currentBlueprintPlan, type BlueprintCopySuggestion, type BlueprintImportAction, type BlueprintPlanReview, type BlueprintTableDifferences } from "./blueprintImportPlan.ts";

const action = (action: BlueprintAction, resource: string, detail = "server explanation"): BlueprintImportAction => ({ action, resource, detail });

test("import review separates user tables from internal module operations", () => {
  const blueprint = { tables: [
    { name: "Prijem_Vydaj", global: false }, { name: "Uc_Osnova", global: false }, { name: "adresar", global: true },
  ] };
  const configuration = [
    action(BlueprintAction.Add, "profile/accounting_currency", 'set imported accounting currency to Some("EUR")'),
    action(BlueprintAction.Add, "table/Uc_Osnova/account-catalogue"),
    action(BlueprintAction.Create, "module-table/accounting/journal_lines"),
    action(BlueprintAction.Reuse, "profile/documents/verification"),
  ];
  const actions = [
    action(BlueprintAction.Enable, "profile/rok_2017b/module/accounting"),
    action(BlueprintAction.Enable, "profile/rok_2017b/module/documents"),
    action(BlueprintAction.Create, "profile/rok_2017b"),
    action(BlueprintAction.Create, "profile/rok_2017b/Prijem_Vydaj"),
    action(BlueprintAction.Create, "profile/rok_2017b/Uc_Osnova"),
    action(BlueprintAction.Reuse, "global/adresar"), ...configuration,
  ];
  const before = structuredClone(actions);
  assert.deepEqual(blueprintImportSummary(actions, blueprint, "rok_2017b"), {
    profile: "create", created: ["Prijem_Vydaj", "Uc_Osnova"], reused: ["global.adresar"],
    modules: ["accounting", "documents"], configuration, conflicts: [],
  });
  assert.deepEqual(actions, before);
});

test("conflicts remain visible and do not become successful table changes", () => {
  const input = [action(BlueprintAction.Reuse, "profile/target"), action(BlueprintAction.Conflict, "profile/target/orders", "Columns differ"),
    action(BlueprintAction.Conflict, "profile/target/module-table/accounting/journal_lines", "Settings differ")];
  const summary = blueprintImportSummary(input, { tables: [{ name: "orders", global: false }] }, "target");
  assert.equal(summary.profile, "reuse");
  assert.deepEqual(summary.created, []);
  assert.deepEqual(summary.reused, []);
  assert.deepEqual(summary.conflicts, [{ ...input[1], resource: "orders", global: false, table: { name: "orders", global: false } }, { ...input[2], global: false, table: null }]);
  assert.deepEqual(summary.configuration, []);
});

test("unknown actions and reports remain available without being counted as user tables", () => {
  const actions = [action(BlueprintAction.Create, "profile/target/report/id (Sales)"), action(99 as BlueprintAction, "new/resource"),
    action(BlueprintAction.Create, "profile/another/orders")];
  const summary = blueprintImportSummary(actions, { tables: [{ name: "orders", global: false }] }, "target");
  assert.deepEqual(summary.configuration, actions);
  assert.deepEqual(summary.created, []);
  assert.equal(summary.profile, null);
  assert.equal(blueprintActionLabelKey(99), undefined);
});

test("global table conflicts retain structured differences and shared status", () => {
  const differences = { only_in_blueprint: [], only_stored: ["Firma"], changed_columns: [], column_order_differs: false, other_parts: [] };
  const input: BlueprintImportAction = { ...action(BlueprintAction.Conflict, "global/adresar"), differences };
  const summary = blueprintImportSummary([input], { tables: [{ name: "adresar", global: true }] }, "target");
  assert.deepEqual(summary.conflicts, [{ ...input, resource: "global.adresar", global: true, table: { name: "adresar", global: true } }]);
});

test("table statuses distinguish kept, matching, new and conflicting tables by index and scope", () => {
  const blueprint = { tables: [
    { name: "orders", global: true }, { name: "orders", global: false },
    { name: "new_table", global: false }, { name: "conflicting", global: false },
  ] };
  const actions = [action(BlueprintAction.Reuse, "global/orders"), action(BlueprintAction.Reuse, "profile/target/orders"),
    action(BlueprintAction.Create, "profile/target/new_table"), action(BlueprintAction.Conflict, "profile/target/conflicting"),
    action(BlueprintAction.Reuse, "profile/another/conflicting")];
  const keep = [{ name: "orders", global: true }, { name: "conflicting", global: false }];
  const before = structuredClone({ actions, blueprint, keep });
  assert.deepEqual(blueprintImportTableStatuses(actions, blueprint, "target", keep), ["kept", "matches", "new", "conflict"]);
  assert.deepEqual({ actions, blueprint, keep }, before);
});


test("v5 table differences preserve the reported settings parts and default local scope", () => {
  const differences: BlueprintTableDifferences = { only_in_blueprint: [], only_stored: [], changed_columns: [],
    column_order_differs: false, other_parts: [5, 6, 7, 9] };
  const input: BlueprintImportAction = { ...action(BlueprintAction.Conflict, "profile/target/orders"), differences };
  const blueprint = { tables: [{ name: "orders" }] };
  assert.deepEqual(blueprintImportSummary([input], blueprint, "target").conflicts[0].differences, differences);
  assert.deepEqual(blueprintImportTableStatuses([action(BlueprintAction.Reuse, "profile/target/orders")], blueprint, "target", [{ name: "orders", global: false }]), ["kept"]);
});

const suggestions: BlueprintCopySuggestion[] = [
  { table: { name: "Vydaj", global: false }, column: "Cena", link_column: "Karta",
    source_table: { name: "Skladova_karta", global: true }, source_column: "PC", overridable: true },
  { table: { name: "Vydaj", global: false }, column: "Sarza", link_column: "Karta",
    source_table: { name: "Skladova_karta", global: false }, source_column: "Sarza", overridable: false },
];

test("blueprint approval and advice expire together when the file, contents, target or kept tables change", () => {
  const blueprint = { tables: [{ name: "Vydaj", scripts: [{ column: "Cena", script: "@Karta.PC" }] }] };
  const source = { filePath: "prod9.json", blueprint };
  const keep = [{ name: "Orders", global: true }];
  const review: BlueprintPlanReview = {
    filePath: source.filePath,
    payload: { target_profile_name: "books", blueprint_json: JSON.stringify(blueprint), keep_existing_tables: keep },
    plan: { can_import: true, plan_sha256: "reviewed", actions: [], copy_suggestions: suggestions },
  };
  const original = structuredClone({ source, review });
  assert.equal(currentBlueprintPlan(null, source, "books", keep), null);
  assert.equal(currentBlueprintPlan(review, source, " books ", structuredClone(keep)), review.plan);
  assert.equal(currentBlueprintPlan(review, null, "books", keep), null);
  assert.equal(currentBlueprintPlan(review, { ...source, filePath: "another.json" }, "books", keep), null);
  assert.equal(currentBlueprintPlan(review, { ...source, blueprint: { tables: [] } }, "books", keep), null);
  assert.equal(currentBlueprintPlan(review, source, "other", keep), null);
  assert.equal(currentBlueprintPlan(review, source, "books", []), null);
  assert.equal(currentBlueprintPlan(review, source, "books", [{ name: "Orders", global: false }]), null);
  assert.deepEqual({ source, review }, original);
});

test("blueprint review displays the server's scoped suggestions without rechecking local declarations or statuses", () => {
  const { BlueprintImportPlan } = loadSource("tables/components/BlueprintImportPlan.tsx") as typeof import("../components/BlueprintImportPlan");
  const { translate } = loadSource("i18n") as typeof import("../../i18n");
  const props = {
    actions: [action(BlueprintAction.Reuse, "profile/books/Vydaj")],
    blueprint: { tables: [{ name: "Vydaj" }] },
    target: "books", canImport: true, children: null,
  };
  const render = (copySuggestions: BlueprintCopySuggestion[]) =>
    renderToStaticMarkup(createElement(BlueprintImportPlan, { ...props, copySuggestions }));
  const html = render(suggestions);
  assert.ok(html.includes(translate("blueprint-copy-suggestions", { count: 2 })));
  assert.match(html, /aria-expanded="true"/);
  assert.ok(html.includes("Vydaj.Cena"));
  assert.ok(html.includes(translate("blueprint-copy-overridable", { link: "Karta", source: "global.Skladova_karta.PC" })));
  assert.ok(html.includes("Vydaj.Sarza"));
  assert.ok(html.includes(translate("blueprint-copy-strict", { link: "Karta", source: "Skladova_karta.Sarza" })));
  assert.ok(!render([]).includes(translate("blueprint-copy-suggestions-hint")));
});
