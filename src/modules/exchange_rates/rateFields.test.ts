import assert from "node:assert/strict";
import test from "node:test";
import { CompanionRole as Role, clearRateModeInputs, conversionInputLocked, conversionDependents, recordRates } from "./rateFields.ts";
import { rateRatio } from "./rateReview.ts";
import type { FieldDefinition } from "../../records/lib/state";
import { planRecordChanges, changeGuard } from "../../records/lib/recordChanges.ts";

const invoice = { column: "", rate_column: "Invoice", ledger_postings: [] };
const exchangeRate = { source_currency_column: "Currency", source_currency: "", date_column: "Day", target_currency: "EUR", owner_rate_column: "" };
const choice = { dataKey: "Treatment", generatedFrom: "Invoice", generatedRole: Role.RateMode };
const fields = [
  { dataKey: "VAT", conversion: invoice, conversionInputs: ["Day", "Currency"] },
  { dataKey: "Net", conversion: invoice, conversionInputs: ["Day", "Currency"] },
  choice,
  { dataKey: "Publication", generatedFrom: "Invoice", generatedRole: Role.RateDate },
  { dataKey: "Stored", generatedFrom: "Invoice", generatedRole: Role.Rate },
  { dataKey: "Proof", generatedFrom: "VAT", generatedRole: Role.Conversion },
  { dataKey: "Total", conversion: { ...invoice, rate_column: "Payment" } },
  { dataKey: "Independent", generatedFrom: "Payment", generatedRole: Role.RateMode },
  { dataKey: "Total rate", generatedFrom: "Payment", generatedRole: Role.Rate },
  { dataKey: "Invoice", exchangeRate, conversionInputs: ["Day", "Currency"] },
  { dataKey: "Payment", exchangeRate, conversionInputs: ["Day", "Currency"] },
];
const saved: Record<string, string> = { Invoice: "12", Payment: "13", VAT: "20.00", Day: "2026-12-11", Currency: "CZK", Proof: "42", Treatment: "automatic" };
const read = (key: string) => saved[key] ?? "";

test("the actual aliased selector owns the group even if another member is listed first", () => {
  const rates = recordRates(fields);
  assert.equal(rates.length, 2);
  assert.equal(rates[0].selection.dataKey, "Invoice");
  assert.deepEqual(rates[0].members.map((field) => field.dataKey), ["VAT", "Net"]);
  assert.deepEqual(rates[0].proofs.map((field) => field.dataKey), ["Proof"]);
  assert.deepEqual(rates[1].members.map((field) => field.dataKey), ["Total"]);
  const cleared: string[] = [];
  clearRateModeInputs(fields, choice, "automatic", (key) => cleared.push(key));
  assert.deepEqual(cleared, ["Publication"]);
});

test("drafts with proof can change amounts, posting inputs stay protected", () => {
  assert.equal(conversionInputLocked(fields, fields[0], read), false);
  assert.equal(conversionInputLocked(fields, fields[5], read), true);
  assert.equal(conversionInputLocked(fields, fields[4], read), true);
  assert.equal(conversionInputLocked(fields, fields[4], (key) => key === "Treatment" ? "manual" : read(key)), true);
  const accounting = [{ dataKey: "Debit", generatedFrom: "accounting", conversionInputs: ["Day"] },
    { dataKey: "Proof", generatedFrom: "Debit", generatedRole: Role.Conversion },
    { dataKey: "Posting rate", generatedFrom: "Debit", generatedRole: Role.RateMode }];
  assert.equal(conversionInputLocked(accounting, { dataKey: "Day" }, read), true);
});

test("only Automatic marks the accepted amount stale on a document date edit", () => {
  const form = [...fields, { dataKey: "VAT EUR", generatedRole: Role.Converted, generatedFrom: "VAT" }];
  for (const mode of ["automatic", "ecb_for_date", "manual"]) {
    const values = form.map(field => field === choice ? mode : read(field.dataKey));
    assert.equal(conversionDependents(form, "Day", values).length, mode === "automatic" ? 1 : 0);
    for (const key of ["Currency", "VAT", "Publication", "Treatment"]) {
      assert.equal(conversionDependents(form, key, values).length, 1);
    }
  }
});

test("returning a named rate to automatic clears the explicit date before review", () => {
  const data: Record<string, string> = { Treatment: "automatic" };
  clearRateModeInputs(fields, choice, data.Treatment, (key) => { data[key] = ""; });
  assert.deepEqual(data, { Treatment: "automatic", Publication: "" });
});

test("review and confirmation bind the exact group refresh even without a link change", async () => {
  const formFields: FieldDefinition[] = fields.map((field) => ({
    ...field, dataType: "text", originalDisplayName: field.dataKey, displayName: field.dataKey, isLink: false, isComputed: false,
  }));
  const [move] = await planRecordChanges("Orders", formFields, [{
    id: "3", revision: "9007199254740993", data: {}, baseline: saved, refreshRateColumns: ["Invoice"],
  }], {
    status: async () => ({
      supported: true, dynamic: true, state: "open", manual: false, retired: null, inherited: false,
      ownerTable: null, ownerId: null, ownerRetired: false, ownerColumn: null, reviewLinkColumns: [], revision: "9007199254740993",
    }),
    read: async () => assert.fail("no owner move"),
    blocked: () => new Error("locked"),
  });
  assert.deepEqual(changeGuard(move), { owner: null, previewToken: null, refreshRateColumns: ["Invoice"] });
  assert.deepEqual(changeGuard(move, "verified"), { owner: null, previewToken: "verified", refreshRateColumns: ["Invoice"] });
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

test("an invoice without local money still protects its accepted selection", () => {
  const header = fields.filter(f => f.dataKey === "Invoice" || f.generatedFrom === "Invoice");
  const [rate] = recordRates(header);
  assert.equal(rate.members.length, 0);
  assert.equal(rate.selection.dataKey, "Invoice");
  assert.ok(conversionInputLocked(header, rate.selection, read));
});
