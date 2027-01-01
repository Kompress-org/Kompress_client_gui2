import assert from "node:assert/strict";
import test from "node:test";
import { assessSearchHit, extractSearchResponseRecordId, mayHaveMoreHits, responseMatchesSearchHit } from "./searchHit.ts";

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

test("a full-text page offers more rows by its size alone and never by a total", () => {
  const hits = Array.from({ length: 50 }, (_, index) => ({ id: String(index + 1) }));
  assert.equal(mayHaveMoreHits({ hits }, 50), true);
  assert.equal(mayHaveMoreHits({ hits: hits.slice(1) }, 50), false);
  assert.equal(mayHaveMoreHits({ hits: [] }, 50), false);
  // The contract has no total. One that appears anyway must not end or extend the list.
  const counted = { hits, total_count: 50, total_hits: 50 };
  assert.equal(mayHaveMoreHits(counted, 50), true);
});
