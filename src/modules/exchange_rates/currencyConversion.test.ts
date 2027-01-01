import assert from "node:assert/strict";
import test from "node:test";
import { defaultRateSelection, exchangeRateSelection, parseRateDateRule, parseRateSource, RateDateRule, RateSource } from "./currencyConversion.ts";

test("ordinary saves omit explicit options so the server chooses its policy", () => {
  assert.equal(exchangeRateSelection({ ...defaultRateSelection(), sourceId: "stale" }), null);
});

test("saved rates omit inapplicable dates and carry no exact row selector by default", () => {
  const selection = exchangeRateSelection({ ...defaultRateSelection(), mode: "explicit", source: RateSource.SavedCustom,
    dateRule: RateDateRule.OnOrBefore, specificDate: "2026-09-01", sourceId: " treasury ", reason: "Period end" });
  assert.deepEqual(selection, { date_rule: 2, source: 2, reason: "Period end", specific_rate_date: null,
    custom_rate_record_id: null, custom_rate_row_revision: null, rate_source_id: "treasury" });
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
  assert.throws(() => exchangeRateSelection({ ...selection, reason: " " }));
  assert.throws(() => exchangeRateSelection({ ...selection, reason: "a".repeat(1001) }));
  assert.throws(() => exchangeRateSelection({ ...selection, specificDate: "2026-02-30" }));
  assert.throws(() => parseRateSource(3));
});
