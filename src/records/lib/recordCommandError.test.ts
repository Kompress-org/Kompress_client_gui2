import assert from "node:assert/strict";
import test from "node:test";
import { blockedRateField, parseRecordCommandError } from "./recordCommandError.ts";

test("a failed rate review points to the local calculation or input, never a namesake on another table", () => {
  const fields = [{ dataKey: "Net EUR" }, { dataKey: "Commission" }];
  const error = parseRecordCommandError(JSON.stringify({ kind: "rate-dependency", message: "translated detail",
    args: { table_name: "Invoices", input_column: "Net EUR", calculation_column: "Commission" } }))!;
  assert.equal(blockedRateField(error, "Invoices", fields), 1);
  assert.equal(blockedRateField(error, "Invoices", fields.slice(0, 1)), 0);
  assert.equal(blockedRateField(error, "Lines", fields), -1);
  assert.equal(blockedRateField({ ...error, kind: "row-stale" }, "Invoices", fields), -1);
});
