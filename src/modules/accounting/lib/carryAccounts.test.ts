import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { FluentBundle, FluentResource } from "@fluent/bundle";
import { loadSource } from "../../../shared/test/loadSource.ts";

const { carryAccountsMode, parseModuleConfiguration, ModuleRole, moduleScope, selectModule } = loadSource("modules/shared/modules") as typeof import("../../shared/modules.ts");
const { accountingView, accountingLocation } = loadSource("modules/accounting/lib/accountingWorkspace") as typeof import("./accountingWorkspace.ts");

function configuration(selected: string[]) {
  return parseModuleConfiguration({ scope: moduleScope("books"), available_modules: ["carry_basic", "carry_exact", "carry_manual"],
    modules: ["carry_basic", "carry_exact", "carry_manual"].map((id) => ({ id, exclusive_roles: [ModuleRole.YearCarry], column_roles: [], field_types: [] })),
    selected_modules: selected, effective_modules: selected, accounting_currency: "EUR", data_access_requests: [] });
}

test("year closing gates on the selected carry mode and accepts YearCarry contracts", () => {
  assert.equal(carryAccountsMode([]), null);
  assert.equal(carryAccountsMode(["carry_manual"]), null);
  assert.equal(carryAccountsMode(["carry_basic"]), "basic");
  assert.equal(carryAccountsMode(["carry_exact"]), "exact");
  assert.throws(() => configuration(["carry_basic", "carry_exact"]));
  assert.deepEqual(selectModule(configuration(["carry_basic"]), ["carry_basic"], "carry_exact", true), ["carry_exact"]);
});

test("year closing navigation retains target period and journal navigation retains source profile", () => {
  // Year closing sits in the Opening tab of the target period.
  assert.equal(accountingView("opening"), "opening");
  const opening = new URL(accountingLocation("new_year", "13", "opening"), "http://localhost");
  assert.equal(opening.searchParams.get("view"), "opening");
  assert.equal(opening.searchParams.get("period"), "13");
  const journal = new URL(accountingLocation("old_year", "12", "journal", "", false, "9007199254740993"), "http://localhost");
  assert.equal(journal.searchParams.get("profile"), "old_year");
  assert.equal(journal.searchParams.get("period"), "12");
  assert.equal(journal.searchParams.get("journal"), "9007199254740993");
});

test("year closing messages exist in every locale with matching variables", () => {
  let expected: string[] | undefined;
  for (const language of ["en", "sk", "cs", "hu"]) {
    const source = readFileSync(new URL(`../../../i18n/locales/${language}/main.ftl`, import.meta.url), "utf8");
    const messages = source.split("\n").filter((line) => line.startsWith("year-closing-"));
    const signatures = messages.map((line) => `${line.split(" = ")[0]}:${[...line.matchAll(/\$([a-z]+)/g)].map((match) => match[1]).sort().join(",")}`).sort();
    assert.ok(messages.length >= 40);
    if (expected) assert.deepEqual(signatures, expected); else expected = signatures;
    const bundle = new FluentBundle(language);
    assert.deepEqual(bundle.addResource(new FluentResource(messages.join("\n"))), []);
    for (const line of messages) {
      const id = line.split(" = ")[0];
      const errors: Error[] = [];
      bundle.formatPattern(bundle.getMessage(id)!.value!, { id: "1", rule: "A", account: "702", closing: "702", opening: "701", count: 2 }, errors);
      assert.deepEqual(errors, []);
    }
  }
});
