import assert from "node:assert/strict";
import test from "node:test";
import { FINANCIAL_REPORTS_MODULE, moduleDataDescription, moduleDataExportKey, moduleAllowsFieldType, moduleScope, moduleScopeKey, parseModuleConfiguration, sameModuleSelection, validModuleScope } from "./modules.ts";

function configuration(selected: string[]) {
  return parseModuleConfiguration({ scope: moduleScope("books"), available_modules: ["accounting", "exchange_rates"],
    selected_modules: selected, accounting_currency: "", effective_modules: selected, data_access_requests: [] });
}

test("profile selection determines effective modules", () => {
  const before = configuration(["accounting", "exchange_rates"]);
  const after = configuration([]);
  assert.deepEqual(after.selected_modules, []);
  assert.deepEqual(after.effective_modules, []);
  assert.equal(sameModuleSelection(before.selected_modules, after.selected_modules), false);
  assert.equal(sameModuleSelection(["accounting", "exchange_rates"], ["exchange_rates", "accounting"]), true);
});

test("global is a profile and defaults have a separate scope", () => {
  assert.deepEqual(moduleScope("global"), { kind: "profile", profile_name: "global" });
  assert.notEqual(moduleScopeKey(moduleScope("global")), moduleScopeKey({ kind: "defaults" }));
  assert.deepEqual(moduleScope(" books "), { kind: "profile", profile_name: "books" });
  assert.notEqual(moduleScopeKey(moduleScope("global")), moduleScopeKey(moduleScope("books")));
  for (const name of ["", "public", "pg_data", "Uppercase", "two names", "a".repeat(64)]) {
    assert.equal(validModuleScope({ kind: "profile", profile_name: name }), false, name);
  }
  assert.equal(validModuleScope({ kind: "profile", profile_name: "future_profile" }), true);
});

test("rejects incomplete or inconsistent module state instead of assuming disabled", () => {
  const valid = configuration(["accounting"]);
  for (const invalid of [null, {}, { ...valid, scope: { kind: "profile" } },
    { ...valid, available_modules: [] }, { ...valid, selected_modules: ["accounting", "accounting"] },
    { ...valid, effective_modules: [] }, { ...valid, effective_modules: ["exchange_rates"] }]) {
    assert.throws(() => parseModuleConfiguration(invalid));
  }
});

test("the server catalogue can expose additional named modules", () => {
  const state = parseModuleConfiguration({ scope: moduleScope("books"), available_modules: ["inventory"],
    selected_modules: ["inventory"], accounting_currency: "", effective_modules: ["inventory"], data_access_requests: [] });
  assert.deepEqual(state.selected_modules, ["inventory"]);
});

test("plain types work without accounting and conversion fields require both modules", () => {
  const plain = configuration([]);
  for (const type of ["text", "money", "numeric", "link(customers)"]) assert.equal(moduleAllowsFieldType(plain, type), true);
  for (const type of ["ACCOUNT", "Accounting", "accounting_transfer", "account_group"]) assert.equal(moduleAllowsFieldType(plain, type), false);
  assert.equal(moduleAllowsFieldType(configuration(["accounting"]), "accounting"), true);
  assert.equal(moduleAllowsFieldType(configuration(["accounting"]), "account_currency"), false);
  assert.equal(moduleAllowsFieldType(configuration(["accounting", "exchange_rates"]), "account_currency"), true);
  assert.equal(moduleAllowsFieldType(null, "accounting"), true, "a user unable to inspect module state still relies on server authorization");
});


test("profile bookkeeping currency is retained and must be present in the contract", () => {
  const configured = { ...configuration(["accounting"]), accounting_currency: "EUR" };
  assert.equal(parseModuleConfiguration(configured).accounting_currency, "EUR");
  assert.throws(() => parseModuleConfiguration({ ...configured, accounting_currency: undefined }));
});

function dataExport(provider = "accounting", name = "period_balances", version = 1) {
  return { id: { providing_module: provider, name, version }, description: "Account balances",
    translations: { sk: "Zostatky účtov" } };
}

test("module data requests distinguish pending access from an explicit grant", () => {
  const selected = ["accounting", FINANCIAL_REPORTS_MODULE];
  const request = { requesting_module: FINANCIAL_REPORTS_MODULE, data_export: dataExport(), granted: false };
  const raw = { scope: moduleScope("books"), available_modules: selected, selected_modules: selected,
    effective_modules: selected, accounting_currency: "EUR", data_access_requests: [request] };
  assert.equal(parseModuleConfiguration(raw).data_access_requests[0].granted, false);
  assert.equal(parseModuleConfiguration({ ...raw, data_access_requests: [{ ...request, granted: true }] }).data_access_requests[0].granted, true);
  assert.equal(parseModuleConfiguration({ ...raw, selected_modules: [], effective_modules: [] }).data_access_requests[0].granted, false);
});

test("module data grants reject missing, duplicate, and inconsistent requests", () => {
  const selected = ["accounting", FINANCIAL_REPORTS_MODULE];
  const request = { requesting_module: FINANCIAL_REPORTS_MODULE, data_export: dataExport(), granted: true };
  const raw = { scope: moduleScope("books"), available_modules: selected, selected_modules: selected,
    effective_modules: selected, accounting_currency: "EUR", data_access_requests: [request] };
  for (const data_access_requests of [undefined, {}, [null], [request, request], [{ ...request, data_export: null }],
    [{ ...request, data_export: dataExport("unknown") }], [{ ...request, requesting_module: "unknown" }],
    [{ ...request, requesting_module: "accounting" }], [{ ...request, granted: "true" }],
    [{ requesting_module: FINANCIAL_REPORTS_MODULE, providing_module: "accounting", permission: 1, granted: true }]]) {
    assert.throws(() => parseModuleConfiguration({ ...raw, data_access_requests }));
  }
  assert.throws(() => parseModuleConfiguration({ ...raw, selected_modules: ["accounting"], effective_modules: ["accounting"] }));
  assert.throws(() => parseModuleConfiguration({ ...raw, scope: { kind: "defaults" } }));
});

test("new provider exports and versions render without a client permission catalogue", () => {
  const selected = ["inventory", "staffing", "planning"];
  const requests = [
    { requesting_module: "planning", data_export: { ...dataExport("inventory", "balances"), description: "Stock quantities" }, granted: true },
    { requesting_module: "planning", data_export: { ...dataExport("staffing", "balances"), description: "Staff leave", translations: {} }, granted: false },
    { requesting_module: "planning", data_export: { ...dataExport("inventory", "balances", 2), description: "Stock quantities and costs" }, granted: false },
  ];
  const parsed = parseModuleConfiguration({ scope: moduleScope("books"), available_modules: selected,
    selected_modules: selected, effective_modules: selected, accounting_currency: "", data_access_requests: requests });
  assert.deepEqual(parsed.data_access_requests, requests);
  assert.equal(new Set(parsed.data_access_requests.map((request) => moduleDataExportKey(request.data_export.id))).size, 3);
  assert.equal(moduleDataDescription(parsed.data_access_requests[0].data_export, "sk"), "Zostatky účtov");
  assert.equal(moduleDataDescription(parsed.data_access_requests[1].data_export, "sk"), "Staff leave");
  assert.equal(moduleDataDescription(parsed.data_access_requests[2].data_export, "en"), "Stock quantities and costs");
  assert.equal(moduleDataDescription(parsed.data_access_requests[1].data_export, "constructor"), "Staff leave");
});

test("export identities and descriptions must be complete and well typed", () => {
  const selected = ["accounting", FINANCIAL_REPORTS_MODULE];
  const valid = dataExport();
  const invalid = [null, {}, { ...valid, id: null },
    ...["", "bad name", "a".repeat(129)].map((name) => dataExport("accounting", name)),
    ...[0, -1, 0.5, 0x100000000, NaN, Infinity, "1", undefined].map((version) => ({ ...valid, id: { ...valid.id, version } })),
    { ...valid, description: " " }, { ...valid, description: 5 }, { ...valid, translations: undefined },
    { ...valid, translations: [] }, { ...valid, translations: { sk: "" } }, { ...valid, translations: { sk: false } },
    { ...valid, translations: { "bad language": "Description" } }];
  for (const data_export of invalid) {
    assert.throws(() => parseModuleConfiguration({ scope: moduleScope("books"), available_modules: selected,
      selected_modules: selected, effective_modules: selected, accounting_currency: "EUR",
      data_access_requests: [{ requesting_module: FINANCIAL_REPORTS_MODULE, data_export, granted: false }] }));
  }
});
