import assert from "node:assert/strict";
import test from "node:test";
import { CompanionRole as Role, clearRateModeInputs, conversionInputLocked, needsRateReview, recordRates } from "./rateFields.ts";
import { rateRatio } from "./rateReview.ts";
import type { FieldDefinition } from "../../records/lib/state";
import { planOwnerMoves, moveGuard } from "../../records/lib/ownerMoves.ts";

const invoice = { column: "", date_column: "Day", target_currency: "EUR", rate_group: "Invoice", inherit_owner_rate: false };
const choice = { dataKey: "Treatment", generatedFrom: "Net", generatedRole: Role.RateMode };
const fields = [
  { dataKey: "VAT", conversion: invoice, conversionInputs: ["Day", "Currency"] },
  { dataKey: "Net", conversion: invoice, conversionInputs: ["Day", "Currency"] },
  choice,
  { dataKey: "Publication", generatedFrom: "Net", generatedRole: Role.RateDate },
  { dataKey: "Stored", generatedFrom: "Net", generatedRole: Role.Rate },
  { dataKey: "Proof", generatedFrom: "VAT", generatedRole: Role.Conversion },
  { dataKey: "Total", conversion: { ...invoice, rate_group: "" } },
  { dataKey: "Independent", generatedFrom: "Total", generatedRole: Role.RateMode },
  { dataKey: "Total rate", generatedFrom: "Total", generatedRole: Role.Rate },
];
const saved: Record<string, string> = { VAT: "20.00", Day: "2026-12-11", Currency: "CZK", Proof: "42", Treatment: "none" };
const read = (key: string) => saved[key] ?? "";

test("the actual aliased selector owns the group even if another member is listed first", () => {
  const rates = recordRates(fields);
  assert.equal(rates.length, 2);
  assert.equal(rates[0].first.dataKey, "Net");
  assert.deepEqual(rates[0].members.map((field) => field.dataKey), ["VAT", "Net"]);
  assert.deepEqual(rates[0].proofs.map((field) => field.dataKey), ["Proof"]);
  assert.deepEqual(rates[1].members.map((field) => field.dataKey), ["Total"]);
  const cleared: string[] = [];
  clearRateModeInputs(fields, choice, "none", (key) => cleared.push(key));
  assert.deepEqual(cleared, ["Publication", "Stored"]);
});

test("drafts with proof can change amounts, posting inputs and inherited selectors stay protected", () => {
  assert.equal(conversionInputLocked(fields, fields[0], read), false);
  assert.equal(conversionInputLocked(fields, fields[5], read), true);
  assert.equal(conversionInputLocked(fields, fields[4], read), true);
  assert.equal(conversionInputLocked(fields, fields[4], (key) => key === "Treatment" ? "rate" : read(key)), false);
  const inherited = fields.map((field) => field.conversion ? { ...field, conversion: { ...invoice, inherit_owner_rate: true } } : field);
  assert.equal(conversionInputLocked(inherited, choice, read), true);
  const accounting = [{ dataKey: "Debit", generatedFrom: "accounting", conversionInputs: ["Day"] },
    { dataKey: "Proof", generatedFrom: "Debit", generatedRole: Role.Conversion },
    { dataKey: "Posting rate", generatedFrom: "Debit", generatedRole: Role.RateMode }];
  assert.equal(conversionInputLocked(accounting, { dataKey: "Day" }, read), true);
  assert.equal(needsRateReview(accounting, {}, { "Posting rate": "date" }), false);
});

test("date, currency, rate, member and indirect changes request review, unrelated edits keep the proof", () => {
  for (const data of [{ Currency: "GBP" }, { Day: "2026-12-12" }, { VAT: "20.01" }, { Treatment: "date" }, { Stored: { id: "4", version: "2" } }]) {
    assert.equal(needsRateReview(fields, saved, data), true);
  }
  assert.equal(needsRateReview(fields, saved, { VAT: saved.VAT, Note: "memo" }), false);
  assert.equal(needsRateReview([{ ...fields[0], isComputed: true }], saved, { Quantity: "2" }), true);
  for (const scripted of [{ dataKey: "Day", isComputed: true }, { dataKey: "Currency", overridableScript: true }]) {
    assert.equal(needsRateReview([...fields, scripted], saved, { Quantity: "2" }), true);
  }
  assert.equal(needsRateReview([...fields, { dataKey: "Currency", isComputed: true, sourceCurrency: true }], saved, { Note: "memo" }), false);
});

test("returning a named rate to automatic clears the explicit date and custom link before review", () => {
  const baseline = { ...saved, Treatment: "date_and_rate", Publication: "2026-12-10", Stored: "42" };
  const data: Record<string, string> = { Treatment: "none" };
  clearRateModeInputs(fields, choice, data.Treatment, (key) => { data[key] = ""; });
  assert.deepEqual(data, { Treatment: "none", Publication: "", Stored: "" });
  assert.equal(needsRateReview(fields, baseline, data), true);
});

test("review and confirmation bind the exact group refresh even without a link change", async () => {
  const formFields: FieldDefinition[] = fields.map((field) => ({
    ...field, dataType: "text", originalDisplayName: field.dataKey, displayName: field.dataKey, isLink: false, isComputed: false,
  }));
  const [move] = await planOwnerMoves("Orders", formFields, [{
    id: "3", revision: "9007199254740993", data: {}, baseline: saved, refreshRateColumns: ["VAT"],
  }], {
    status: async () => ({
      supported: true, dynamic: true, state: "open", manual: false, retired: null, inherited: false,
      ownerTable: null, ownerId: null, ownerRetired: false, ownerColumn: null, reviewLinkColumns: [], revision: "9007199254740993",
    }),
    read: async () => assert.fail("no owner move"),
    blocked: () => new Error("locked"),
  });
  assert.deepEqual(moveGuard(move), { owner: null, previewToken: null, refreshRateColumns: ["VAT"] });
  assert.deepEqual(moveGuard(move, "verified"), { owner: null, previewToken: "verified", refreshRateColumns: ["VAT"] });
});

test("review preserves the full unit ratio for reverse conversions", () => {
  assert.equal(rateRatio({
    evidence_id: "0", selection_reason: "",
    original: { amount: "1.00", currency: "EUR" }, converted: { amount: "24.15", currency: "CZK" },
    foreign_units: "1", accounting_units: "24.153", source_id: "ecb", conversion_basis_date: "2026-12-12",
    rate_date: "2026-12-11", official_observation_id: "9223372036854775807", custom_rate_record_id: null,
    custom_rate_version: null, custom_rate_row_revision: null,
  }), "1 EUR = 24.153 CZK");
});
