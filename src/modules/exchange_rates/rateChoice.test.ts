import assert from "node:assert/strict";
import test from "node:test";
import { CompanionRole, clearRateModeInputs, isRateSelector, parseRateMode, rateModeValues, laterRateDate, manualDateBasis } from "./rateFields.ts";

test("only three row modes are accepted", () => {
  assert.deepEqual(rateModeValues, ["automatic", "ecb_for_date", "manual"]);
  for (const choice of rateModeValues) assert.equal(parseRateMode(choice), choice);
  for (const old of ["none", "date", "rate", "date_and_rate"]) assert.throws(() => parseRateMode(old));
});

test("only complete document dates can request a Manual prefill", () => {
  for (const date of ["", "2026-10", "2026-02-29", "2026-9-1"]) assert.equal(manualDateBasis(date), undefined);
  assert.equal(manualDateBasis("2026-11-02"), "2026-11-02");
});

test("dotted names preserve the entered date and flag dates after the document", () => {
  const generatedFrom = "Price.USD";
  const mode = { dataKey: "Choice", generatedFrom, generatedRole: CompanionRole.RateMode };
  const fields = [mode, { dataKey: "Day", generatedFrom, generatedRole: CompanionRole.RateDate },
    { dataKey: "Quote", generatedFrom, generatedRole: CompanionRole.Rate }];
  assert.deepEqual(fields.map(isRateSelector), [true, true, false]);
  for (const choice of rateModeValues) {
    const cleared: string[] = [];
    clearRateModeInputs(fields, mode, choice, key => cleared.push(key));
    assert.deepEqual(cleared, choice === "ecb_for_date" ? [] : ["Day"]);
    const later = (day: string, document: string) => laterRateDate(fields, fields[1],
      key => key === "Choice" ? choice : key === "Day" ? day : document, "Document");
    assert.equal(later("2026-10-31", "2026-10-30"), choice !== "automatic");
    assert.equal(later("2026-10-31", "2026-10-31"), false);
    assert.equal(later("2026-9-1", "2026-10-31"), false);
    assert.equal(later("2026-10-31", "2026-10"), false);
  }
});
