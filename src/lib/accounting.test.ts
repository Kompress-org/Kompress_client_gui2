import assert from "node:assert/strict";
import test from "node:test";

import { accountingTransferTableNames, canClosePeriod, canReopenPeriod, newestPeriod, PERIOD_CLOSED, PERIOD_MONTH, PERIOD_OPEN, PERIOD_PARTIAL, PERIOD_YEAR, validPeriodInput, type AccountingPeriod } from "./accounting.ts";

function period(id: string, start: string, status: number, previous = "0"): AccountingPeriod {
  return {
    id,
    profile_name: "books",
    period_start: start,
    period_end: start.replace(/-01$/, "-31"),
    status,
    previous_period_id: previous,
    closed_at: "",
    closed_by_user_id: "",
    period_type: PERIOD_MONTH,
  };
}

test("period lifecycle only closes after its predecessor", () => {
  const january = period("9007199254740993", "2027-01-01", PERIOD_OPEN);
  const february = period("9007199254740994", "2027-02-01", PERIOD_OPEN, january.id);
  assert.equal(canClosePeriod([january, february], february), false);
  assert.equal(canClosePeriod([{ ...january, status: PERIOD_CLOSED }, february], february), true);
});

test("reopening proceeds newest-first and stops after profile approval", () => {
  const january = period("1", "2027-01-01", PERIOD_CLOSED);
  const february = period("2", "2027-02-01", PERIOD_CLOSED, january.id);
  assert.equal(canReopenPeriod([january, february], january, false), false);
  assert.equal(canReopenPeriod([january, february], february, false), true);
  assert.equal(canReopenPeriod([january, february], february, true), false);
});

test("newest period selection preserves string IDs", () => {
  const earlier = period("9007199254740993", "2027-01-01", PERIOD_CLOSED);
  const later = period("9007199254740994", "2027-02-01", PERIOD_OPEN, earlier.id);
  assert.equal(newestPeriod([later, earlier])?.id, "9007199254740994");
});

test("whole periods start on a month boundary while partial periods may not", () => {
  assert.equal(validPeriodInput(PERIOD_MONTH, "2027-02-01", ""), true);
  assert.equal(validPeriodInput(PERIOD_YEAR, "2027-02-01", ""), true);
  assert.equal(validPeriodInput(PERIOD_MONTH, "2027-02-03", ""), false);
  assert.equal(validPeriodInput(PERIOD_PARTIAL, "2027-02-03", "2027-02-28"), true);
  assert.equal(validPeriodInput(PERIOD_PARTIAL, "2027-02-03", "2027-02-02"), false);
});

test("accounting transfer tables are discovered from expanded connector columns", () => {
  const details = { tables: [
    { name: "carry", profile_name: "books", columns: [{ name: "source_period_id", field_type: "accounting_transfer_source_period" }] },
    { name: "ordinary", profile_name: "books", columns: [{ name: "note", field_type: "text" }] },
    { name: "shared_carry", profile_name: "shared", columns: [{ name: "target_period_id", generated_from: "accounting_transfer" }] },
  ] };
  assert.deepEqual(accountingTransferTableNames(details, "books"), ["carry"]);
});
