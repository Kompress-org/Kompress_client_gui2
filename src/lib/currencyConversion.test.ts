import assert from "node:assert/strict";
import test from "node:test";
import { hasMoneyConversion, currencyConversionOptions, defaultRateSelection, exchangeRateSelection, parseRateDateRule, parseRateSource, RateDateRule, RateSource } from "./currencyConversion.ts";

test("ordinary saves omit explicit options so the server chooses its policy", () => {
  assert.equal(currencyConversionOptions(defaultRateSelection()), null);
  assert.equal(exchangeRateSelection({ ...defaultRateSelection(), manualRate: "stale", sourceId: "stale" }), null);
});

test("manual quotes retain exact decimal text inside the named module envelope", () => {
  const options = currencyConversionOptions({ ...defaultRateSelection(), mode: "explicit", source: RateSource.Manual,
    dateRule: RateDateRule.SpecificDate, specificDate: "2026-09-07", manualRate: "9007199254740993.00000001", reason: " Bank quote " });
  assert.equal(options?.module_id, "exchange_rates");
  assert.deepEqual(JSON.parse(options!.options_json), {
    date_rule: 3, source: 3, reason: "Bank quote", specific_rate_date: "2026-09-07",
    manual_foreign_units: "9007199254740993.00000001", rate_source_id: null,
  });
});

test("switching away from manual or specific dates clears inapplicable wire fields", () => {
  const selection = exchangeRateSelection({ ...defaultRateSelection(), mode: "explicit", source: RateSource.SavedCustom,
    dateRule: RateDateRule.OnOrBefore, manualRate: "2.5", specificDate: "2026-09-01", sourceId: " treasury ", reason: "Period end" });
  assert.deepEqual(selection, { date_rule: 2, source: 2, reason: "Period end", specific_rate_date: null, manual_foreign_units: null, rate_source_id: "treasury" });
});

test("rejects unspecified or unknown protocol choices", () => {
  for (const value of [0, 4, -1, "1", null, undefined]) {
    assert.throws(() => parseRateDateRule(value));
    assert.throws(() => parseRateSource(value));
  }
});

test("validates real publication dates, audit reasons, and positive manual quotes", () => {
  const manual = { ...defaultRateSelection(), mode: "explicit" as const, source: RateSource.Manual,
    dateRule: RateDateRule.SpecificDate, specificDate: "2026-09-07", manualRate: "1.20", reason: "Audited quote" };
  for (const badRate of ["0", "0.000", "-1", "NaN", "Infinity", "1e3", "1,20"]) {
    assert.throws(() => currencyConversionOptions({ ...manual, manualRate: badRate }));
  }
  assert.throws(() => currencyConversionOptions({ ...manual, reason: " " }));
  assert.throws(() => currencyConversionOptions({ ...manual, reason: "a".repeat(1001) }));
  assert.throws(() => currencyConversionOptions({ ...manual, dateRule: RateDateRule.PreviousPublication }));
  assert.throws(() => currencyConversionOptions({ ...manual, specificDate: "2026-02-30" }));
});

test("converted money is detected through schema relationships after aliases change", () => {
  const columns = [
    { name: "Cena", field_type: "money" },
    { name: "Prepočet", field_type: "money", read_only: true, generated: true, generated_from: "Cena" },
    { name: "Doklad", field_type: "link(conversions)", read_only: true, generated: true, generated_from: "Cena" },
  ];
  assert.equal(hasMoneyConversion(columns), true);
  assert.equal(hasMoneyConversion(columns.map((column) => ({ ...column, read_only: false }))), false);
  assert.equal(hasMoneyConversion(columns.filter((column) => column.name !== "Cena")), false);
  assert.equal(hasMoneyConversion([{ name: "posting", field_type: "accounting" },
    { name: "amount", field_type: "money", read_only: true, generated: true, generated_from: "posting" }]), false);
});
