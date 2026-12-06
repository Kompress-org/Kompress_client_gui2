import assert from "node:assert/strict";
import test from "node:test";
import { hasMoneyConversion, currencyConversionOptions, defaultRateSelection, exchangeRateSelection, parseRateDateRule, parseRateSource, RateDateRule, RateSource, CompanionRole, conversionInputLocked, clearRateModeInputs, parseRateMode } from "./currencyConversion.ts";

test("ordinary saves omit explicit options so the server chooses its policy", () => {
  assert.equal(currencyConversionOptions(defaultRateSelection()), null);
  assert.equal(exchangeRateSelection({ ...defaultRateSelection(), sourceId: "stale" }), null);
});

test("saved rates omit inapplicable dates and carry no exact row selector by default", () => {
  const selection = exchangeRateSelection({ ...defaultRateSelection(), mode: "explicit", source: RateSource.SavedCustom,
    dateRule: RateDateRule.OnOrBefore, specificDate: "2026-09-01", sourceId: " treasury ", reason: "Period end" });
  assert.deepEqual(selection, { date_rule: 2, source: 2, reason: "Period end", specific_rate_date: null,
    custom_rate_record_id: null, custom_rate_version: null, rate_source_id: "treasury" });
});

test("rejects unspecified or unknown protocol choices", () => {
  for (const value of [0, 4, -1, "1", null, undefined]) {
    assert.throws(() => parseRateDateRule(value));
    assert.throws(() => parseRateSource(value));
  }
});

test("validates publication dates and audit reasons", () => {
  const selection = { ...defaultRateSelection(), mode: "explicit" as const,
    dateRule: RateDateRule.SpecificDate, specificDate: "2026-09-07", reason: "Audited date" };
  assert.throws(() => currencyConversionOptions({ ...selection, reason: " " }));
  assert.throws(() => currencyConversionOptions({ ...selection, reason: "a".repeat(1001) }));
  assert.throws(() => currencyConversionOptions({ ...selection, specificDate: "2026-02-30" }));
  assert.throws(() => parseRateSource(3));
});

test("converted money is detected through schema relationships after aliases change", () => {
  const columns = [
    { name: "Cena", field_type: "money" },
    { name: "Prepočet", field_type: "money", read_only: true, generated: true, generated_from: "Cena", generated_role: CompanionRole.Converted },
    { name: "Doklad", field_type: "link(conversions)", read_only: true, generated: true, generated_from: "Cena", generated_role: CompanionRole.Conversion },
  ];
  assert.equal(hasMoneyConversion(columns), true);
  assert.equal(hasMoneyConversion(columns.map((column) => ({ ...column, read_only: false }))), false);
  assert.equal(hasMoneyConversion(columns.filter((column) => column.name !== "Cena")), false);
  assert.equal(hasMoneyConversion([{ name: "posting", field_type: "accounting" },
    { name: "amount", field_type: "money", read_only: true, generated: true, generated_from: "posting" }]), false);
});


test("aliased row choices gate inputs and clear fields when changing mode", () => {
  const fields = [
    { dataKey: "Amount" },
    { dataKey: "Proof", generatedFrom: "Amount", generatedRole: CompanionRole.Conversion },
    { dataKey: "Choice", generatedFrom: "Amount", generatedRole: CompanionRole.RateMode },
    { dataKey: "Publication", generatedFrom: "Amount", generatedRole: CompanionRole.RateDate },
    { dataKey: "Quote", generatedFrom: "Amount", generatedRole: CompanionRole.Rate },
  ];
  for (const mode of ["none", "date", "rate", "date_and_rate"]) {
    const values: Record<string, string> = { Choice: mode, Publication: "2026-09-07", Quote: "123" };
    const read = (key: string) => values[key] ?? "";
    assert.equal(conversionInputLocked(fields, fields[3], read), mode === "none" || mode === "rate");
    assert.equal(conversionInputLocked(fields, fields[4], read), mode === "none" || mode === "date");
    clearRateModeInputs(fields, fields[2], mode, (key) => { values[key] = ""; });
    assert.equal(values.Publication, mode === "date" || mode === "date_and_rate" ? "2026-09-07" : "");
    assert.equal(values.Quote, mode === "rate" || mode === "date_and_rate" ? "123" : "");
    values.Proof = "456";
    for (const field of fields) assert.equal(conversionInputLocked(fields, field, read), true);
  }
  assert.throws(() => parseRateMode("unknown"));
});
