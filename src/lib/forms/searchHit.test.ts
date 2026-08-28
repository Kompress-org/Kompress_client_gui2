import assert from "node:assert/strict";
import test from "node:test";
import { assessSearchHit, extractSearchResponseRecordId, responseMatchesSearchHit } from "./searchHit.ts";

test("assesses current and explicitly archived hits without treating versions as archive markers", () => {
  assert.deepEqual(assessSearchHit({ id: 12 }), { kind: "current", id: "12", label: "Current" });
  assert.deepEqual(assessSearchHit({ recordId: " 12 ", rowVersion: 8 }), { kind: "current", id: "12", label: "Current" });
  assert.deepEqual(assessSearchHit({ record_id: "12", is_archived: true, version_number: "3" }), { kind: "archived", id: "12", version: 3, label: "Archived v3" });
  assert.deepEqual(assessSearchHit({ rowId: 12, hitStatus: "archived", archivedVersion: 4 }), { kind: "archived", id: "12", version: 4, label: "Archived v4" });
});

test("marks malformed identities and incomplete archive metadata stale", () => {
  assert.equal(assessSearchHit({ id: 0 }).kind, "stale");
  assert.equal(assessSearchHit({ id: 2, archived: true, version: 0 }).kind, "stale");
  assert.equal(assessSearchHit({ id: "9223372036854775808" }).kind, "stale");
});

test("extracts normalized IDs from supported response shapes and detects mismatch", () => {
  assert.equal(extractSearchResponseRecordId({ row: { data: { id: " 42 " } } }), "42");
  assert.equal(extractSearchResponseRecordId({ data: { record_id: 42 } }), "42");
  assert.equal(extractSearchResponseRecordId({ recordId: "42" }), "42");
  assert.equal(extractSearchResponseRecordId({ row: { data: {} } }), null);
  assert.equal(extractSearchResponseRecordId({ data: { id: "0042" } }), null);
  assert.equal(responseMatchesSearchHit({ row: { data: { id: 42 } } }, "42"), true);
  assert.equal(responseMatchesSearchHit({ data: { id: 43 } }, 42), false);
});
