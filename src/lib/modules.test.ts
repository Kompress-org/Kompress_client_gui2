import assert from "node:assert/strict";
import test from "node:test";
import { FINANCIAL_REPORTS_MODULE, ModuleDataPermission, moduleAllowsFieldType, moduleScope, moduleScopeKey, parseModuleConfiguration, sameModuleSelection, validModuleScope } from "./modules.ts";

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

test("module data requests distinguish pending access from an explicit grant", () => {
  const selected = ["accounting", FINANCIAL_REPORTS_MODULE];
  const request = { requesting_module: FINANCIAL_REPORTS_MODULE, providing_module: "accounting",
    permission: ModuleDataPermission.AccountingPeriodBalances, granted: false };
  const raw = { scope: moduleScope("books"), available_modules: selected, selected_modules: selected,
    effective_modules: selected, accounting_currency: "EUR", data_access_requests: [request] };
  assert.equal(parseModuleConfiguration(raw).data_access_requests[0].granted, false);
  assert.equal(parseModuleConfiguration({ ...raw, data_access_requests: [{ ...request, granted: true }] }).data_access_requests[0].granted, true);
  assert.equal(parseModuleConfiguration({ ...raw, selected_modules: [], effective_modules: [] }).data_access_requests[0].granted, false);
});

test("module data grants reject missing, unknown, duplicate, and inconsistent permissions", () => {
  const selected = ["accounting", FINANCIAL_REPORTS_MODULE];
  const request = { requesting_module: FINANCIAL_REPORTS_MODULE, providing_module: "accounting",
    permission: ModuleDataPermission.AccountingPeriodBalances, granted: true };
  const raw = { scope: moduleScope("books"), available_modules: selected, selected_modules: selected,
    effective_modules: selected, accounting_currency: "EUR", data_access_requests: [request] };
  for (const data_access_requests of [undefined, {}, [null], [request, request], [{ ...request, permission: 999 }],
    [{ ...request, providing_module: "exchange_rates" }], [{ ...request, requesting_module: "unknown" }],
    [{ ...request, granted: "true" }]]) {
    assert.throws(() => parseModuleConfiguration({ ...raw, data_access_requests }));
  }
  assert.throws(() => parseModuleConfiguration({ ...raw, selected_modules: ["accounting"], effective_modules: ["accounting"] }));
  assert.throws(() => parseModuleConfiguration({ ...raw, scope: { kind: "defaults" } }));
});
