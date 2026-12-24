import assert from "node:assert/strict";
import test from "node:test";
import { initializeValueOverrides, markManualValue, overrideModeChanged, overrideWriteData, reviewLedger } from "./computedScripts.ts";
import type { FormStateShape } from "./state.ts";

const movement = "9223372036854775806";
const point = (entry_id: string | null, amount: string) => ({ reference: { entry_id }, balance: { currency: "EUR", amount } });

function record() {
  const form: Pick<FormStateShape, "fields" | "values" | "valueOverrides" | "id" | "duplicateSource"> = {
    fields: [{ dataKey: "net", displayName: "Net", originalDisplayName: "Net", dataType: "money",
      isLink: false, isComputed: false, ledgerOverride: true }],
    id: "7", values: ["99.99"], valueOverrides: {},
  };
  initializeValueOverrides(form, [], { value_overrides: [{
    column: "net", actual_value: "99.99", expected_value: "120.00", overridden_at: "2026-12-24T00:00:00Z",
    source: 4, ledger_decision: point("2", "100.00"), ledger_current: point(movement, "120.00"),
    keep_difference: { amount: "119.99", currency: "EUR" },
  }] });
  return form;
}

test("unrelated edits preserve the original choice and movement", () => {
  const form = record();
  assert.deepEqual(overrideWriteData({ label: "A" }, form), { label: "A" });
  assert.equal(form.valueOverrides?.net.ledger?.original, "2");
  assert.equal(form.valueOverrides?.net.ledger?.entry, movement);
});

test("each explicit decision uses the exact reviewed movement and only one save", () => {
  for (const [action, amount] of [["amount", "99.99"], ["difference", "119.99"], ["automatic", "120.00"]] as const) {
    const form = record();
    reviewLedger(form, 0, action);
    assert.ok(overrideModeChanged(form.valueOverrides?.net));
    assert.equal(form.values[0], amount);
    assert.deepEqual(overrideWriteData({}, form).net, action === "automatic"
      ? { mode: "automatic", ledgerEntry: movement }
      : { mode: "manual", value: amount, ledgerEntry: movement });
  }
});

test("a missing preview differs from a preview before the first movement", () => {
  const form = record();
  initializeValueOverrides(form, [], { ledger_points: { net: point(null, "0.00") } });
  markManualValue(form, 0);
  assert.deepEqual(overrideWriteData({}, form).net, { mode: "manual", value: "99.99", ledgerEntry: null });
  initializeValueOverrides(form, [], {});
  markManualValue(form, 0);
  assert.throws(() => overrideWriteData({}, form), /Reload/);
});

test("a later movement with the same balance still needs an explicit decision", () => {
  const form = record();
  initializeValueOverrides(form, [], { value_overrides: [{
    column: "net", actual_value: "99.99", expected_value: "100.00", overridden_at: "2026-12-24T00:00:00Z",
    source: 4, ledger_decision: point("2", "100.00"), ledger_current: point("4", "100.00"),
    keep_difference: { amount: "99.99", currency: "EUR" },
  }] });
  assert.deepEqual(overrideWriteData({}, form), {});
  reviewLedger(form, 0, "amount");
  assert.deepEqual(overrideWriteData({}, form).net, { mode: "manual", value: "99.99", ledgerEntry: "4" });
});

test("a carried amount stays fixed until automatic is explicitly chosen", () => {
  const form = record();
  reviewLedger(form, 0, "difference");
  initializeValueOverrides(form, [], { value_overrides: [{
    column: "net", actual_value: "119.99", expected_value: "130.00", overridden_at: "2026-12-24T00:00:00Z",
    source: 4, ledger_decision: point(movement, "120.00"), ledger_current: point("9223372036854775807", "130.00"),
    keep_difference: { amount: "129.99", currency: "EUR" },
  }] });
  assert.equal(form.values[0], "119.99");
  assert.deepEqual(overrideWriteData({}, form), {});
  reviewLedger(form, 0, "automatic");
  assert.equal(form.values[0], "130.00");
  assert.deepEqual(overrideWriteData({}, form).net, { mode: "automatic", ledgerEntry: "9223372036854775807" });
});

test("a carry preview in a different currency cannot be applied", () => {
  const form = record();
  assert.throws(() => initializeValueOverrides(form, [], { value_overrides: [{
    column: "net", actual_value: "99.99", expected_value: "120.00", overridden_at: "2026-12-24T00:00:00Z",
    source: 4, ledger_decision: point("2", "100.00"), ledger_current: point(movement, "120.00"),
    keep_difference: { amount: "119.99", currency: "CZK" },
  }] }), /currency/);
});
