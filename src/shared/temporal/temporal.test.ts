import test from "node:test";
import assert from "node:assert/strict";
import { configureDateOrder, formatLocalDateTime, formatTemporal, parseTemporal, formatFieldValue, getDateOrder, isCanonicalDate, subscribeDateOrder } from "./temporal.ts";

test("local timestamps respect date order and optional minute precision", () => {
  const previous = getDateOrder();
  const instant = new Date(2026, 11, 15, 20, 13, 59, 123).toISOString();
  try {
    configureDateOrder("day-month-year");
    assert.equal(formatLocalDateTime(instant, "minute"), "15-12-2026 20:13");
    assert.equal(formatLocalDateTime(instant), "15-12-2026 20:13:59");
    configureDateOrder("year-month-day");
    assert.equal(formatLocalDateTime(instant, "minute"), "2026-12-15 20:13");
    assert.equal(formatLocalDateTime("", "minute"), "");
  } finally { configureDateOrder(previous); }
});

test("both configured date orders round-trip dates and retain timestamp precision and offsets", () => {
  for (const order of ["day-month-year", "year-month-day"] as const) {
    for (const suffix of ["", "T23:59:58.123456789+02:00", " 12:30:00Z"]) {
      const canonical = `2024-02-29${suffix}`;
      const displayed = formatTemporal(canonical, order);
      assert.equal(displayed, `${order === "day-month-year" ? "29-02-2024" : "2024-02-29"}${suffix}`);
      assert.equal(parseTemporal(displayed, order), canonical);
    }
  }
});

test("partial input, empty values and time-only values are retained", () => {
  for (const value of ["", "29-02-", "12:34:56.123", "—"]) {
    assert.equal(parseTemporal(value, "day-month-year"), value);
    assert.equal(formatTemporal(value, "day-month-year"), value);
  }
});

test("configuration changes notify consumers and only temporal fields are formatted", () => {
  const initial = getDateOrder();
  let notifications = 0;
  const unsubscribe = subscribeDateOrder(() => { notifications += 1; });
  try {
    configureDateOrder("year-month-day");
    notifications = 0;
    configureDateOrder("day-month-year");
    configureDateOrder("day-month-year");
    assert.equal(notifications, 1);
    assert.equal(formatFieldValue("2026-09-18", "date"), "18-09-2026");
    assert.equal(formatFieldValue("2026-09-18", "text"), "2026-09-18");
    assert.equal(formatFieldValue("2026-09-18T12:00:00Z", "timestamp with time zone"), "18-09-2026T12:00:00Z");
    assert.throws(() => configureDateOrder("month-day-year"));
    assert.equal(getDateOrder(), "day-month-year");
  } finally {
    unsubscribe();
    configureDateOrder(initial);
  }
});

test("calendar validation rejects rollover dates and noncanonical wire values", () => {
  assert.equal(isCanonicalDate("2024-02-29"), true);
  for (const value of ["2026-02-29", "2026-04-31", "2026-13-01", "18-09-2026", "2026-9-18", "2026-09-18T12:00:00Z"]) {
    assert.equal(isCanonicalDate(value), false);
  }
});

test("all supported temporal domain types use date order while non-temporal types remain untouched", () => {
  const previous = getDateOrder();
  try {
    configureDateOrder("day-month-year");
    for (const type of ["date", "datetime", "raw_datetime", "instant", "user_datetime", "timestamp", "timestamptz", "timestamp with time zone", "timestamp without time zone", " DATE "]) {
      assert.equal(formatFieldValue("2026-09-18", type), "18-09-2026", type);
    }
    for (const type of ["text", "numeric", "time", "boolean", "email", "link(events)"]) {
      assert.equal(formatFieldValue("2026-09-18", type), "2026-09-18", type);
    }
  } finally { configureDateOrder(previous); }
});

test("configuration rejects malformed values without changing state or notifying subscribers; unsubscribe stops updates", () => {
  const previous = getDateOrder();
  let count = 0;
  const unsubscribe = subscribeDateOrder(() => { count += 1; });
  try {
    for (const value of [null, undefined, 1, true, {}, "", "DAY-MONTH-YEAR"]) assert.throws(() => configureDateOrder(value));
    assert.equal(getDateOrder(), previous);
    assert.equal(count, 0);
    unsubscribe();
    configureDateOrder(previous === "day-month-year" ? "year-month-day" : "day-month-year");
    assert.equal(count, 0);
  } finally { unsubscribe(); configureDateOrder(previous); }
});
