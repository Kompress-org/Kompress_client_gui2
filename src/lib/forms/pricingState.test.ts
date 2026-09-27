import assert from "node:assert/strict";
import test from "node:test";
import { PricingChoiceKind, PricingFieldRole, PricingOutcome, type PricingBinding, type PricePreview } from "../pricing.ts";
import { priceColumn, pricingInputKey, pricingChoicesForSave, validSelectedPrice, type SelectedPrice } from "./pricingState.ts";
import { catalogReferenceChoices } from "./catalogReferences.ts";

const binding: PricingBinding = { id: "1", revision: "3", name: "Sale", currency: "EUR", manual_price: 1, missing_price: 1,
  require_manual_reason: false, rounding: 0, fields: [
    { role: PricingFieldRole.Item, column_id: "2", column_name: "Renamed product", via_column_id: null, via_column_name: null },
    { role: PricingFieldRole.Quantity, column_id: "3", column_name: "Quantity", via_column_id: null, via_column_name: null },
    { role: PricingFieldRole.Date, column_id: "4", column_name: "Order date", via_column_id: "5", via_column_name: "Order" },
    { role: PricingFieldRole.Price, column_id: "6", column_name: "Agreed price", via_column_id: null, via_column_name: null },
  ] };
const baseline = { "Renamed product": "10", Quantity: "1", Order: "20", "Agreed price": "12.50", Note: "" };
const preview: PricePreview = { binding_id: "1", outcome: PricingOutcome.Suggested, fingerprint: "a".repeat(64),
  suggested_price: { amount: "12.50", currency: "EUR" }, missing_column_ids: [], rule: null, conversion: null };
const selected = (row = baseline, kind: PricingChoiceKind = PricingChoiceKind.Suggestion): SelectedPrice => ({
  inputKey: pricingInputKey(binding, row), amount: row["Agreed price"],
  choice: { binding_id: "1", kind, fingerprint: preview.fingerprint, reason: "", conversion_options: null },
});

test("unrelated record edits preserve accepted prices without a new preview or decision", () => {
  const row = { ...baseline, Note: "Call customer" };
  assert.equal(pricingInputKey(binding, row), pricingInputKey(binding, baseline));
  assert.deepEqual(pricingChoicesForSave([binding], row, baseline, true, {}, {}, []), []);
  assert.equal(priceColumn(binding), "Agreed price");
});

test("suggestion acceptance is tied to exact inputs, binding revision and accepted amount", () => {
  const choice = selected();
  assert.equal(validSelectedPrice(binding, baseline, choice), true);
  for (const row of [{ ...baseline, Quantity: "100" }, { ...baseline, "Renamed product": "11" },
    { ...baseline, Order: { id: "20", version: "2" } }, { ...baseline, "Agreed price": "10" }]) {
    assert.equal(validSelectedPrice(binding, row, choice), false);
    assert.throws(() => pricingChoicesForSave([binding], row, baseline, true, { "1": choice }, {}, [preview]), /pricing-review-again/);
  }
  assert.equal(validSelectedPrice({ ...binding, revision: "4" }, baseline, choice), false);
  assert.throws(() => pricingChoicesForSave([binding], baseline, baseline, true, { "1": choice }, {}, [{ ...preview, fingerprint: "b".repeat(64) }]), /pricing-review-again/);
});

test("changed sale inputs require an explicit keep or new price decision", () => {
  const row = { ...baseline, Quantity: "100" };
  assert.throws(() => pricingChoicesForSave([binding], row, baseline, true, {}, {}, [preview]), /pricing-review-required/);
  const keep = selected(row, PricingChoiceKind.Keep);
  assert.equal(pricingChoicesForSave([binding], row, baseline, true, { "1": keep }, {}, [preview])[0].kind, PricingChoiceKind.Keep);
  const manualRow = { ...row, "Agreed price": "9.25" };
  const manual = selected(manualRow, PricingChoiceKind.Manual);
  assert.equal(pricingChoicesForSave([binding], manualRow, baseline, true, { "1": manual }, {}, [preview])[0].kind, PricingChoiceKind.Manual);
});

test("manual prices use policy and reasons, while missing and zero remain distinct", () => {
  const noMatch: PricePreview = { ...preview, outcome: PricingOutcome.NoMatch, suggested_price: null };
  const zero = { ...baseline, "Agreed price": "0" };
  assert.equal(pricingChoicesForSave([binding], zero, {}, false, {}, {}, [noMatch])[0].kind, PricingChoiceKind.Manual);
  assert.throws(() => pricingChoicesForSave([{ ...binding, require_manual_reason: true }], zero, {}, false, {}, {}, [noMatch]), /pricing-reason-required/);
  assert.equal(pricingChoicesForSave([{ ...binding, require_manual_reason: true }], zero, {}, false, {}, { "1": "  Sample  " }, [noMatch])[0].reason, "Sample");
  assert.throws(() => pricingChoicesForSave([{ ...binding, missing_price: 2 }], zero, {}, false, {}, {}, [noMatch]), /pricing-match-required/);
  assert.throws(() => pricingChoicesForSave([{ ...binding, manual_price: 2 }], zero, {}, false, {}, {}, [preview]), /pricing-use-suggestion-required/);
  assert.deepEqual(pricingChoicesForSave([binding], { ...baseline, "Agreed price": "" }, {}, false, {}, {}, []), []);
});

test("catalog selectors display names and retain exact stable IDs across alias changes", () => {
  const table = { id: "9223372036854775807", profile_name: "sales", table_name: "orders", global: false,
    columns: [{ id: "9007199254740993", name: "Agreed amount", logical_type: "money", currency: "EUR" }] };
  assert.deepEqual(catalogReferenceChoices([table], "table"), [{ value: table.id, label: "sales.orders" }]);
  assert.deepEqual(catalogReferenceChoices([table], "column"), [{ value: "9007199254740993", label: "sales.orders → Agreed amount" }]);
  const renamed = { ...table, columns: [{ ...table.columns[0], name: "Negotiated price" }] };
  assert.equal(catalogReferenceChoices([renamed], "column")[0].value, "9007199254740993");
});
