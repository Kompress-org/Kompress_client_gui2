import assert from "node:assert/strict";
import test from "node:test";
import { calendarDate, calendarDayOfYear, calendarDaysBetween, calendarToday, calendarValue, calendarYearStart, shiftCalendarDay, shiftCalendarMonth } from "./temporalCalendar.ts";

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

test("month navigation lands on the first day and crosses years", () => {
  assert.equal(shiftCalendarMonth("2024-01-31", 1), "2024-02-01");
  assert.equal(shiftCalendarMonth("2026-11-15", 2), "2027-01-01");
  assert.equal(shiftCalendarMonth("2026-03-31", -3), "2025-12-01");
  assert.equal(shiftCalendarMonth("0099-12-31", 0), "0099-12-01");
  assert.equal(calendarYearStart("2026-10-15"), "2026-01-01");
  assert.equal(calendarYearStart("0099-07-04"), "0099-01-01");
});

test("day counts are whole days across leap years and daylight saving", () => {
  assert.equal(calendarDaysBetween("2026-03-28", "2026-03-30"), 2);
  assert.equal(calendarDaysBetween("2024-12-31", "2024-01-01"), -365);
  assert.equal(calendarDayOfYear("2026-01-01"), 1);
  assert.equal(calendarDayOfYear("2024-12-31"), 366);
  assert.equal(calendarDayOfYear("0099-12-31"), 365);
});

test("today is read in the requested time zone", () => {
  const now = new Date("2026-10-15T23:30:00Z");
  assert.equal(calendarToday("UTC", now), "2026-10-15");
  assert.equal(calendarToday("Europe/Bratislava", now), "2026-10-16");
  assert.equal(calendarToday("Pacific/Honolulu", now), "2026-10-15");
  assert.throws(() => calendarToday("Not/A_Zone", now));
});
