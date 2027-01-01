import assert from "node:assert/strict";
import test from "node:test";
import { assessSearchHit, extractSearchResponseRecordId, responseMatchesSearchHit } from "./searchHit.ts";

test("assesses current search hits", () => {
  assert.deepEqual(assessSearchHit({ id: 12 }), { kind: "current", id: "12" });
  assert.deepEqual(assessSearchHit({ recordId: " 12 ", rowRevision: 8 }), { kind: "current", id: "12" });
});

test("marks malformed identities stale", () => {
  assert.equal(assessSearchHit({ id: 0 }).kind, "stale");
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
