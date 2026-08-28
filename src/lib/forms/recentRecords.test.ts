import assert from "node:assert/strict";
import test from "node:test";
import { exactResponseMatchesTarget, normalizeRecentRecords, parseRecentRecords, rememberRecentRecord } from "./recentRecords.ts";

const target = (id: number, version?: number) => ({ profile: "books", table: "entries", id: String(id), ...(version ? { version } : {}) });

test("caps normalized recent records at eight", () => {
  assert.deepEqual(normalizeRecentRecords(Array.from({ length: 12 }, (_, index) => target(index + 1))).map((item) => item.id), ["1", "2", "3", "4", "5", "6", "7", "8"]);
});

test("reopened targets move first while duplicates retain their prior order", () => {
  const result = rememberRecentRecord([target(1), target(2), target(1)], target(2));
  assert.deepEqual(result, [target(2), target(1)]);
});

test("malformed and oversized storage is safely ignored", () => {
  assert.deepEqual(parseRecentRecords("not json"), []);
  assert.deepEqual(parseRecentRecords(JSON.stringify({ id: 1 })), []);
  assert.deepEqual(parseRecentRecords("[" + " ".repeat(70_000) + "]"), []);
  assert.deepEqual(parseRecentRecords(JSON.stringify([null, { profile: "", table: "t", id: 1 }, target(3)])), [target(3)]);
});

test("current and distinct archived versions have separate identities", () => {
  assert.deepEqual(normalizeRecentRecords([target(1), target(1, 2), target(1, 3), target(1, 2)]), [target(1), target(1, 2), target(1, 3)]);
});

test("response validation requires the exact normalized target row", () => {
  assert.equal(exactResponseMatchesTarget({ row: { data: { id: " 7 " } } }, target(7)), true);
  assert.equal(exactResponseMatchesTarget({ row: { data: { id: 8 } } }, target(7)), false);
  assert.equal(exactResponseMatchesTarget({ data: { name: "missing id" }, last_id: 7 }, target(7)), false);
  assert.equal(exactResponseMatchesTarget(null, target(7)), false);
});
