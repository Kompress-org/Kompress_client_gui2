import assert from "node:assert/strict";
import test from "node:test";
import { activeRecordFilterFromCarry, filteredNavigationTarget, normalizeRecordFilterHits, normalizeRecordFilterQuery, normalizeRecordFilterResponse } from "./recordFilter.ts";

test("normalizes a query without changing its terms", () => {
  assert.equal(normalizeRecordFilterQuery("  overdue   %column status  "), "overdue %column status");
  assert.equal(normalizeRecordFilterQuery("   "), "");
});

test("normalizes, de-duplicates, and position-orders search hits", () => {
  assert.deepEqual(normalizeRecordFilterHits({ hits: [
    { id: 9, position: 3 }, { id: "4", position: 1 }, { id: "9", position: 3 }, { id: 0 },
  ] }), [{ id: "4", position: 1 }, { id: "9", position: 3 }]);
  assert.deepEqual(normalizeRecordFilterHits({ results: [{ recordId: "7" }, { id: "8" }] }), [
    { id: "7", position: null }, { id: "8", position: null },
  ]);
});

test("preserves the server count and labels a capped result set", () => {
  assert.deepEqual(normalizeRecordFilterResponse({
    total_count: 3,
    hits: [{ id: "12" }, { id: "18" }, { id: "24" }],
  }, 2), { ids: ["12", "18"], totalCount: 3, limited: true });
  assert.deepEqual(normalizeRecordFilterResponse({ hits: [{ id: "12" }] }), {
    ids: ["12"], totalCount: 1, limited: false,
  });
});

test("filtered navigation stays inside matches and stops at boundaries", () => {
  const ids = ["4", "9", "12"];
  assert.equal(filteredNavigationTarget(ids, "9", -1), "4");
  assert.equal(filteredNavigationTarget(ids, "9", 1), "12");
  assert.equal(filteredNavigationTarget(ids, "4", -1), null);
  assert.equal(filteredNavigationTarget(ids, "12", 1), null);
  assert.equal(filteredNavigationTarget(ids, "outside", -1), "12");
  assert.equal(filteredNavigationTarget(ids, "outside", 1), "4");
  assert.equal(filteredNavigationTarget([], "outside", 1), null);
});

test("builds a unified record filter from carry locked values and free query", () => {
  assert.equal(activeRecordFilterFromCarry(null), null);
  assert.equal(activeRecordFilterFromCarry({ freeQuery: "   ", lockedValues: {} }), null);
  assert.deepEqual(activeRecordFilterFromCarry({ freeQuery: "", lockedValues: { orders_id: "42" } }), {
    query: "",
    fields: [{ kind: "column", column: "orders_id", value: "42", exact: true }],
    lockedValues: { orders_id: "42" },
  });
  assert.deepEqual(activeRecordFilterFromCarry({ freeQuery: "  abc  ", lockedValues: { orders_id: "42", ignored: "" } }), {
    query: "abc",
    fields: [{ kind: "column", column: "orders_id", value: "42", exact: true }],
    lockedValues: { orders_id: "42" },
  });
});
