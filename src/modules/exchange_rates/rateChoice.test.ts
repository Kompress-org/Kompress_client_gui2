import assert from "node:assert/strict";
import test from "node:test";
import { CompanionRole, clearRateModeInputs, isRateSelector, rateChoice, rateChoices } from "./rateFields.ts";

test("three choices keep the saved custom date check distinct", () => {
  assert.deepEqual(rateChoices, ["none", "date", "rate"]);
  for (const choice of rateChoices) assert.deepEqual(rateChoice(choice), { choice, checkDate: false });
  assert.deepEqual(rateChoice("date_and_rate"), { choice: "rate", checkDate: true });
  assert.throws(() => rateChoice("custom"));
});

test("a dotted source name still allows a custom link to survive changes to its optional date check", () => {
  const generatedFrom = "Price.USD";
  const mode = { dataKey: "Choice", generatedFrom, generatedRole: CompanionRole.RateMode };
  const fields = [mode, { dataKey: "Day", generatedFrom, generatedRole: CompanionRole.RateDate },
    { dataKey: "Quote", generatedFrom, generatedRole: CompanionRole.Rate }];
  assert.ok(fields.every(isRateSelector));
  const cleared: string[] = [];
  clearRateModeInputs(fields, mode, "date_and_rate", (key) => cleared.push(key));
  assert.deepEqual(cleared, []);
  clearRateModeInputs(fields, mode, "rate", (key) => cleared.push(key));
  assert.deepEqual(cleared, ["Day"]);
});
