import assert from "node:assert/strict";
import test from "node:test";
import { defaultRateSelection, exchangeRateSelection, parseRateDateRule, parseRateSource, RateDateRule, RateSource, savedRateSelection, type ExchangeRateSelection } from "./currencyConversion.ts";

test("ordinary saves omit explicit options so the server chooses its policy", () => {
  assert.equal(exchangeRateSelection({ ...defaultRateSelection(), sourceId: "stale" }), null);
});

test("saved rates omit inapplicable dates and carry no exact row selector by default", () => {
  const selection = exchangeRateSelection({ ...defaultRateSelection(), mode: "explicit", source: RateSource.SavedCustom,
    dateRule: RateDateRule.OnOrBefore, specificDate: "2026-09-01", sourceId: " treasury ", reason: "Period end" });
  assert.deepEqual(selection, { date_rule: 2, source: 2, reason: "Period end", specific_rate_date: null,
    custom_rate_record_id: null, custom_rate_revision: null, rate_source_id: "treasury" });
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

test("a saved choice keeps its storage keys and every digit of the reviewed rate", () => {
  const selection: ExchangeRateSelection = {
    date_rule: RateDateRule.OnOrBefore, source: RateSource.SavedCustom, specific_rate_date: null,
    custom_rate_record_id: "9007199254740993", custom_rate_revision: "9223372036854775807",
    rate_source_id: "treasury", reason: 'Agreed "rate"',
  };
  const { module_id, options_json } = savedRateSelection(selection);
  assert.equal(module_id, "exchange_rates");
  assert.equal(options_json, '{"date_rule":2,"source":2,"specific_rate_date":null,"reason":"Agreed \\"rate\\"","rate_source_id":"treasury",'
    + '"custom_rate_record_id":9007199254740993,"custom_rate_version":9223372036854775807}');
  // The server refuses a key it does not know, so the name of the contract must not get in here.
  assert.deepEqual(Object.keys(JSON.parse(options_json)), ["date_rule", "source", "specific_rate_date", "reason",
    "rate_source_id", "custom_rate_record_id", "custom_rate_version"]);
  const open = savedRateSelection({ ...selection, custom_rate_record_id: null, custom_rate_revision: null });
  assert.match(open.options_json, /"custom_rate_record_id":null,"custom_rate_version":null\}$/);
});
