import assert from "node:assert/strict";
import test from "node:test";
import { moduleAllowsFieldType, moduleScope, moduleScopeKey, parseModuleConfiguration, sameModuleSelection, validModuleScope } from "./modules.ts";

function configuration(selected: string[], inherited: string[] = []) {
  return parseModuleConfiguration({ scope: moduleScope("books"), available_modules: ["accounting", "exchange_rates"],
    selected_modules: selected, inherited_modules: inherited, accounting_currency: "", effective_modules: [...new Set([...selected, ...inherited])] });
}

test("local selection and global inheritance remain separate", () => {
  const before = configuration(["accounting"], ["accounting", "exchange_rates"]);
  const after = configuration([], before.inherited_modules);
  assert.deepEqual(after.selected_modules, []);
  assert.deepEqual(after.effective_modules, ["accounting", "exchange_rates"]);
  assert.equal(sameModuleSelection(before.selected_modules, after.selected_modules), false);
  assert.equal(sameModuleSelection(["accounting", "exchange_rates"], ["exchange_rates", "accounting"]), true);
});

test("global and profile targets have distinct explicit scopes", () => {
  assert.deepEqual(moduleScope("global"), { kind: "global" });
  assert.deepEqual(moduleScope(" books "), { kind: "profile", profile_name: "books" });
  assert.notEqual(moduleScopeKey(moduleScope("global")), moduleScopeKey(moduleScope("books")));
  for (const name of ["", "global", "public", "pg_data", "Uppercase", "two names", "a".repeat(64)]) {
    assert.equal(validModuleScope({ kind: "profile", profile_name: name }), false, name);
  }
  assert.equal(validModuleScope({ kind: "profile", profile_name: "future_profile" }), true);
});

test("rejects incomplete or inconsistent module state instead of assuming disabled", () => {
  const valid = configuration(["accounting"]);
  for (const invalid of [null, {}, { ...valid, scope: { kind: "profile" } },
    { ...valid, available_modules: [] }, { ...valid, selected_modules: ["accounting", "accounting"] },
    { ...valid, effective_modules: [] }, { ...valid, inherited_modules: ["exchange_rates"] },
    { ...valid, scope: { kind: "global" }, inherited_modules: ["accounting"] }]) {
    assert.throws(() => parseModuleConfiguration(invalid));
  }
});

test("the server catalogue can expose additional named modules", () => {
  const state = parseModuleConfiguration({ scope: moduleScope("books"), available_modules: ["inventory"],
    selected_modules: ["inventory"], inherited_modules: [], accounting_currency: "", effective_modules: ["inventory"] });
  assert.deepEqual(state.selected_modules, ["inventory"]);
});

test("plain types work without accounting and conversion fields require both modules", () => {
  const plain = configuration([]);
  for (const type of ["text", "money", "numeric", "link(customers)"]) assert.equal(moduleAllowsFieldType(plain, type), true);
  for (const type of ["ACCOUNT", "Accounting", "accounting_transfer", "account_group"]) assert.equal(moduleAllowsFieldType(plain, type), false);
  assert.equal(moduleAllowsFieldType(configuration(["accounting"]), "accounting"), true);
  assert.equal(moduleAllowsFieldType(configuration(["accounting"]), "account_currency"), false);
  assert.equal(moduleAllowsFieldType(configuration(["accounting"], ["exchange_rates"]), "account_currency"), true);
  assert.equal(moduleAllowsFieldType(null, "accounting"), true, "a user unable to inspect module state still relies on server authorization");
});


test("profile bookkeeping currency is retained and must be present in the contract", () => {
  const configured = { ...configuration(["accounting"]), accounting_currency: "EUR" };
  assert.equal(parseModuleConfiguration(configured).accounting_currency, "EUR");
  assert.throws(() => parseModuleConfiguration({ ...configured, accounting_currency: undefined }));
});
