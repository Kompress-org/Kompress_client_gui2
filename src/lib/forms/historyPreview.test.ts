import assert from "node:assert/strict";
import test from "node:test";
import { hasValidSavedVersionMetadata, historyPreviewValue, normalizeHistoryPreview } from "./historyPreview.ts";

test("normalizes row.data, data, and direct saved version payloads", () => {
  assert.deepEqual(normalizeHistoryPreview({ row: { data: { customer: "Ada", id: 4 } } })?.fields, [
    { name: "customer", value: "Ada" },
  ]);
  assert.deepEqual(normalizeHistoryPreview({ row: { id: 4, row_revision: 2, data: { customer: "Ada" } } })?.systemFields, [
    { name: "id", value: 4 },
    { name: "row_revision", value: 2 },
  ]);
  assert.deepEqual(normalizeHistoryPreview({ data: { total: 12 } })?.fields, [{ name: "total", value: 12 }]);
  assert.deepEqual(normalizeHistoryPreview({ note: "Paid", row_revision: 3 })?.systemFields, [
    { name: "row_revision", value: 3 },
  ]);
});

test("renders empty values consistently", () => {
  assert.equal(historyPreviewValue(null), "—");
  assert.equal(historyPreviewValue(undefined), "—");
  assert.equal(historyPreviewValue(""), "—");
});

test("rejects saved versions with invalid identity metadata", () => {
  assert.equal(hasValidSavedVersionMetadata({ id: null, version: 2 }, "profile", "table"), false);
  assert.equal(hasValidSavedVersionMetadata({ id: 1, version: "invalid" }, "profile", "table"), false);
  assert.equal(hasValidSavedVersionMetadata({ id: 1, version: 2 }, "profile", "table"), true);
});
