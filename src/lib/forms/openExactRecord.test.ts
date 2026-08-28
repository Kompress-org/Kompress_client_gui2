import assert from "node:assert/strict";
import test from "node:test";
import { adjacentRecordNavigation, directRecordNumber, exactRecordNavigation, exactRecordTarget, isLegacyNavigationLookupError, navigationBoundsFromResponse, normalizeRecordVersion, recordIdFromResponse, takeExactRecordTarget } from "./openExactRecord.ts";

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

test("reads navigation bounds from either response location", () => {
  assert.deepEqual(navigationBoundsFromResponse({ navigation: { current: 4, total: 12 } }), { current: 4, total: 12 });
  assert.deepEqual(navigationBoundsFromResponse({ row: { navigation: { current: "5", total: "12" } } }), { current: 5, total: 12 });
  assert.equal(navigationBoundsFromResponse({ row: { navigation: {} } }), null);
});

test("adjacent ID navigation follows the loaded row when metadata is absent", () => {
  assert.deepEqual(adjacentRecordNavigation({}, {
    mode: "id", direction: -1, previous: { current: 12, total: 30 }, recordId: "9",
  }), { current: 9, total: 30 });
});

test("adjacent position navigation advances when metadata is absent", () => {
  assert.deepEqual(adjacentRecordNavigation({}, {
    mode: "position", direction: 1, previous: { current: 4, total: 12 }, recordId: "20",
  }), { current: 5, total: 12 });
  assert.deepEqual(adjacentRecordNavigation({}, {
    mode: "position", direction: -1, previous: { current: 4, total: 12 }, recordId: "10",
  }), { current: 3, total: 12 });
});

test("server navigation metadata remains authoritative", () => {
  assert.deepEqual(adjacentRecordNavigation({ navigation: { current: 7, total: 19 } }, {
    mode: "position", direction: 1, previous: { current: 4, total: 12 }, recordId: "20",
  }), { current: 7, total: 19 });
});

test("recognizes only the legacy zero-position navigation failure", () => {
  assert.equal(isLegacyNavigationLookupError("GetTableDataForNavigation failed: Position must be at least 1"), true);
  assert.equal(isLegacyNavigationLookupError(new Error("GetTableDataForNavigation failed: Position must be at least 1")), true);
  assert.equal(isLegacyNavigationLookupError("GetTableDataForNavigation failed: permission denied"), false);
});
