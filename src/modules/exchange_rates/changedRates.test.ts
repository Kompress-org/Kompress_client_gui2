import assert from "node:assert/strict";
import test from "node:test";
import { canViewChangedRates, changedRatios, type ChangedRate } from "./changedRates.ts";
import type { AcceptedRate } from "./rateReview.ts";

const used: AcceptedRate = {
  original_currency: "CZK", target_currency: "EUR", source_id: "ecb", source_units: "25", target_units: "1",
  conversion_basis_date: "2026-12-21", rate_date: "2026-12-20", official_observation_id: "7",
  custom_rate_table_definition_id: null, custom_rate_record_id: null, custom_rate_version: null,
};
const change = (current: Partial<AcceptedRate>): ChangedRate =>
  ({ rate_column: "Sale", used, current: { ...used, ...current }, refreshable: true });

test("a corrected rate shows both ratios and a moved publication also shows its dates", () => {
  const date = (value: string) => `on ${value}`;
  assert.deepEqual(changedRatios(change({ source_units: "24" }), date), { used: "25 CZK = 1 EUR", current: "24 CZK = 1 EUR" });
  assert.deepEqual(changedRatios(change({ rate_date: "2026-12-21" }), date), {
    used: "25 CZK = 1 EUR (on 2026-12-20)", current: "25 CZK = 1 EUR (on 2026-12-21)",
  });
});

test("changed rates are asked for only on a saved record with access to the profile's rates", () => {
  const read = [{ object: "exchange-rates:Books", action: "read" }];
  const id = "9223372036854775807";
  assert.ok(canViewChangedRates("Books", "Invoices", id, read));
  assert.ok(!canViewChangedRates("Books", "Invoices", "", read));
  assert.ok(!canViewChangedRates("Other", "Invoices", id, read));
  assert.ok(!canViewChangedRates("global", "Invoices", id, [{ object: "exchange-rates:*", action: "read" }]));
  assert.ok(!canViewChangedRates("Books", "Invoices", id, [...read, { object: "exchange-rates:Books", action: "deny_read" }]));
});
