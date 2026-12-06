import assert from "node:assert/strict";
import test from "node:test";
import { temporalInputPattern, temporalInputPlaceholder, temporalInputValue, withTemporalInputValue } from "./temporalInput.ts";
import { inputScalar } from "../../reporting/lib/runtime.ts";
import { DataType } from "../../reporting/lib/contracts.ts";

for (const order of ["day-month-year", "year-month-day"] as const) {
  const date = order === "day-month-year" ? "29-02-2024" : "2024-02-29";
  test(`${order}: input commits canonical API values and restores the displayed draft and caret`, () => {
    for (const kind of ["date", "datetime-local"] as const) {
      const suffix = kind === "date" ? "" : "T12:34:56.123456789+02:00";
      const target = {
        value: date + suffix, selectionStart: 2, selectionEnd: 5, validationMessage: "old error",
        setCustomValidity(message: string) { this.validationMessage = message; },
        setSelectionRange(start: number | null, end: number | null) { assert.equal(start, 2); assert.equal(end, 5); },
      };
      let submitted: unknown;
      withTemporalInputValue(target, kind, order, () => {
        submitted = inputScalar(kind === "date" ? DataType.Date : DataType.Timestamp, target.value);
      });
      assert.deepEqual(submitted, { value: { [kind === "date" ? "Date" : "Timestamp"]: `2024-02-29${suffix}` } });
      assert.equal(target.value, date + suffix);
      assert.equal(target.validationMessage, "");
      assert.match(target.value, new RegExp(`^${temporalInputPattern(kind, order)}$`));
    }
  });
  test(`${order}: bounds are compared in canonical order, not display order`, () => {
    assert.equal(temporalInputValue(date, "date", order, "2024-02-01", "2024-03-01").valid, true);
    assert.equal(temporalInputValue(date, "date", order, "2024-03-01").valid, false);
    assert.equal(temporalInputValue(date, "date", order, undefined, "2024-02-28").valid, false);
    assert.equal(temporalInputValue(date, "date", order, "2024-02-29", "2024-02-29").valid, true);
  });
}

test("invalid calendar dates, partial drafts and wrong display order fail validation; empty optional input clears", () => {
  for (const text of ["29-02-2026", "31-04-2026", "18-09-", "2026-09-18", "18/09/2026"]) {
    assert.equal(temporalInputValue(text, "date", "day-month-year").valid, false, text);
  }
  for (const text of ["18-09-2026", "18-09-2026T25:00", "18-09-2026T12:70", "31-04-2026T12:00"]) {
    assert.equal(temporalInputValue(text, "datetime-local", "day-month-year").valid, false, text);
  }
  assert.deepEqual(temporalInputValue("", "date", "day-month-year"), { canonical: "", valid: true });
  assert.equal(temporalInputPlaceholder("date", "day-month-year"), "DD-MM-YYYY");
  assert.equal(temporalInputPlaceholder("datetime-local", "year-month-day"), "YYYY-MM-DDTHH:mm:ss");
});

test("a rejected change cannot leave the DOM showing a canonical date", () => {
  const target = { value: "18-09-2026", selectionStart: 0, selectionEnd: 2,
    setCustomValidity() {}, setSelectionRange() {} };
  assert.throws(() => withTemporalInputValue(target, "date", "day-month-year", () => { throw new Error("rejected"); }), /rejected/);
  assert.equal(target.value, "18-09-2026");
});
