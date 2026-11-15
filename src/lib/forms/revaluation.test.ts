import assert from "node:assert/strict";
import test from "node:test";
import { fxHelpKey, revaluationChoices, revaluationEntries, type Revaluation } from "./revaluation.ts";

const value = { rule: { adjustment_account: "bank-adjustment", gain_account: "fx-gain", loss_account: "fx-loss" } } as Revaluation;

test("revaluation selects configured gain/loss accounts without losing decimal precision", () => {
  assert.deepEqual(revaluationEntries({ ...value, difference: "6.00" }), { debit: "bank-adjustment", credit: "fx-gain", amount: "6.00" });
  assert.deepEqual(revaluationEntries({ ...value, difference: "-4.00" }), { debit: "fx-loss", credit: "bank-adjustment", amount: "4.00" });
  assert.equal(revaluationEntries({ ...value, difference: "9007199254740993.01" })?.amount, "9007199254740993.01");
});

test("revaluation omits zero postings and rejects malformed amounts", () => {
  assert.equal(revaluationEntries({ ...value, difference: "-0.00" }), null);
  assert.throws(() => revaluationEntries({ ...value, difference: "NaN" }));
});

test("revaluation mode starts unconfigured and offers three explicit decisions", () => {
  assert.deepEqual(revaluationChoices.account_revaluation_mode.map((choice) => choice.value), [
    "", "manual", "automatic", "not_applicable",
  ]);
});

test("fx help is chosen by field, then by mode for the decision field", () => {
  assert.equal(fxHelpKey("fx_rules", { dataKey: "account", dataType: "account_currency" }, ""), "forms-fx-currency-help");
  assert.equal(fxHelpKey("fx_rules", { dataKey: "gain_account", dataType: "text" }, "automatic"), "forms-fx-destination-help");
  assert.equal(fxHelpKey("fx_rules", { dataKey: "account", dataType: "text" }, ""), "forms-fx-account-help");
  assert.equal(fxHelpKey("fx_rules", { dataKey: "account_revaluation_mode", dataType: "text" }, "manual"), "forms-fx-manual-help");
  assert.equal(fxHelpKey("fx_rules", { dataKey: "account_revaluation_mode", dataType: "text" }, "not_applicable"), "forms-fx-not-applicable-help");
  assert.equal(fxHelpKey("fx_rules", { dataKey: "account_revaluation_mode", dataType: "text" }, ""), "forms-fx-unconfigured-help");
  assert.equal(fxHelpKey("other_table", { dataKey: "account", dataType: "text" }, ""), null);
  assert.equal(fxHelpKey("fx_rules", undefined, ""), null);
});
