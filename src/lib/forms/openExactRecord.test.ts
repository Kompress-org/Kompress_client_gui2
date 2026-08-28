import assert from "node:assert/strict";
import test from "node:test";
import { directRecordNumber, exactRecordNavigation, exactRecordTarget, normalizeRecordVersion, recordIdFromResponse, takeExactRecordTarget } from "./openExactRecord.ts";

test("recognizes a strict direct record number", () => {
  assert.equal(directRecordNumber(":6"), "6");
  assert.equal(directRecordNumber("  :9223372036854775807  "), "9223372036854775807");
  assert.equal(directRecordNumber(":0"), null);
  assert.equal(directRecordNumber(":9223372036854775808"), null);
  assert.equal(directRecordNumber("invoice:6"), null);
});

test("reads the exact ID returned by either navigation lookup shape", () => {
  assert.equal(recordIdFromResponse({ resolved_id: "41" }), "41");
  assert.equal(recordIdFromResponse({ data: { id: "42" } }), "42");
  assert.equal(recordIdFromResponse({ row: { data: { id: "43" } } }), "43");
  assert.equal(recordIdFromResponse({ row: { id: 44 } }), "44");
  assert.equal(recordIdFromResponse({ data: {} }), null);
});

test("creates only valid stable row targets", () => {
  assert.deepEqual(exactRecordTarget("acme", "invoices", 42), { profile: "acme", table: "invoices", id: "42" });
  assert.equal(exactRecordTarget("acme", "invoices", 0), null);
  assert.deepEqual(exactRecordTarget("acme", "invoices", "9223372036854775807"), { profile: "acme", table: "invoices", id: "9223372036854775807" });
  assert.equal(exactRecordTarget("acme", "invoices", "9223372036854775808"), null);
  assert.equal(exactRecordTarget("", "invoices", 42), null);
});

test("versioned targets preserve only positive safe archived versions", () => {
  assert.deepEqual(exactRecordTarget("acme", "invoices", 42, "7"), { profile: "acme", table: "invoices", id: "42", version: 7 });
  assert.equal(exactRecordTarget("acme", "invoices", 42, 0), null);
  assert.equal(exactRecordTarget("acme", "invoices", 42, null), null);
  assert.equal(exactRecordTarget("acme", "invoices", 42, "bad"), null);
  assert.equal(normalizeRecordVersion(Number.MAX_SAFE_INTEGER + 1), null);
  assert.deepEqual(exactRecordTarget("acme", "invoices", 42), { profile: "acme", table: "invoices", id: "42" });
});

test("a matching target is handed off once", () => {
  const target = exactRecordTarget("acme", "invoices", 42);
  const first = takeExactRecordTarget(target, "acme", "invoices");
  assert.deepEqual(first, { id: "42", pending: null });
  assert.deepEqual(takeExactRecordTarget(first.pending, "acme", "invoices"), { id: null, pending: null });
});

test("a mismatched target is discarded so it cannot leak into a later table open", () => {
  const target = exactRecordTarget("acme", "invoices", 42);
  assert.deepEqual(takeExactRecordTarget(target, "acme", "customers"), { id: null, pending: null });
});

test("ID navigation uses the selected database ID", () => {
  assert.deepEqual(exactRecordNavigation("42", "id", null, 80), { current: 42, total: 80, positionKnown: true });
});

test("position navigation never invents an ordinal", () => {
  assert.deepEqual(exactRecordNavigation("9223372036854775807", "position", null, 80), { current: 0, total: 80, positionKnown: false });
  assert.deepEqual(exactRecordNavigation("9223372036854775807", "position", { current: 17, total: 80 }, 0), { current: 17, total: 80, positionKnown: true });
});
