import assert from "node:assert/strict";
import test from "node:test";
import { calendarDate, calendarValue, shiftCalendarDay } from "./temporalCalendar.ts";

test("calendar selections round-trip canonical dates including early years and DST boundaries", () => {
  for (const value of ["0001-01-01", "0099-12-31", "2024-02-29", "2026-03-29", "2026-10-25", "9999-12-31"]) {
    const date = calendarDate(value);
    assert.equal(date.getUTCHours(), 0);
    assert.equal(calendarValue(date), value);
  }
});

test("calendar navigation crosses leap days, months and years using canonical dates", () => {
  assert.equal(shiftCalendarDay("2024-02-28", 1), "2024-02-29");
  assert.equal(shiftCalendarDay("2024-02-29", 1), "2024-03-01");
  assert.equal(shiftCalendarDay("2025-03-01", -1), "2025-02-28");
  assert.equal(shiftCalendarDay("2026-01-01", -1), "2025-12-31");
  assert.equal(shiftCalendarDay("2026-12-31", 1), "2027-01-01");
});

test("calendar week navigation does not shift with daylight saving transitions", () => {
  assert.equal(shiftCalendarDay("2026-03-27", 7), "2026-04-03");
  assert.equal(shiftCalendarDay("2026-10-23", 7), "2026-10-30");
  assert.equal(shiftCalendarDay("0099-12-31", 1), "0100-01-01");
});
