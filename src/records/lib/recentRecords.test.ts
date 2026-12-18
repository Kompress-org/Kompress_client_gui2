import assert from "node:assert/strict";
import test from "node:test";
import type { RecordVersion } from "./openExactRecord.ts";
import { exactResponseMatchesTarget, normalizeRecentRecords, parseRecentRecords, recentRecordsForProfile, recordDisplayLabel, rememberRecentRecord } from "./recentRecords.ts";

const target = (id: number, version?: RecordVersion, profile = "books") => ({ profile, table: "entries", id: String(id), ...(version ? { version } : {}) });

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

test("current and distinct saved versions have separate identities", () => {
  const first = target(1, "9223372036854775806");
  const second = target(1, "9223372036854775807");
  assert.deepEqual(normalizeRecentRecords([target(1), first, second, first]), [target(1), first, second]);
  assert.equal(exactResponseMatchesTarget({ data: { id: "1" } }, first), false);
  assert.equal(exactResponseMatchesTarget({ data: { id: "1" }, row_version: second.version }, first), false);
  assert.equal(exactResponseMatchesTarget({ data: { id: "1" }, row_version: first.version }, first), true);
});

test("response validation requires the exact normalized target row", () => {
  assert.equal(exactResponseMatchesTarget({ row: { data: { id: " 7 " } } }, target(7)), true);
  assert.equal(exactResponseMatchesTarget({ row: { data: { id: 8 } } }, target(7)), false);
  assert.equal(exactResponseMatchesTarget({ data: { name: "missing id" }, last_id: 7 }, target(7)), false);
  assert.equal(exactResponseMatchesTarget(null, target(7)), false);
});

test("optional human-readable labels survive serialization while older entries parse without labels", () => {
  const parsed = parseRecentRecords(JSON.stringify([
    { profile: "books", table: "invoices", id: "5", label: "INV-2026-005 · Acme" },
    { profile: "books", table: "invoices", id: "4" },
  ]));
  assert.deepEqual(parsed, [
    { profile: "books", table: "invoices", id: "5", label: "INV-2026-005 · Acme" },
    { profile: "books", table: "invoices", id: "4" },
  ]);
  assert.equal(recordDisplayLabel({ rowDisplayValues: ["INV-001", "Acme", "Extra"] }), "INV-001 · Acme");
  assert.equal(recordDisplayLabel({
    fieldValues: [
      { key: "id", value: "10" },
      { key: "code", value: "A-10" },
      { key: "name", display: "Widgets" },
    ],
  }), "A-10 · Widgets");
});

test("retains up to eight recent records per profile and filters recommendations to the highlighted profile", () => {
  const mixed = [
    ...Array.from({ length: 10 }, (_, index) => target(index + 1, undefined, "company-b")),
    ...Array.from({ length: 10 }, (_, index) => target(index + 1, undefined, "company-a")),
    target(99, undefined, "global"),
  ];
  const normalized = normalizeRecentRecords(mixed);
  assert.deepEqual(
    recentRecordsForProfile(normalized, "company-a").map((item) => item.id),
    ["1", "2", "3", "4", "5", "6", "7", "8"],
  );
  assert.deepEqual(
    recentRecordsForProfile(normalized, "company-b").map((item) => item.id),
    ["1", "2", "3", "4", "5", "6", "7", "8"],
  );
  assert.deepEqual(
    recentRecordsForProfile(normalized, "global").map((item) => item.id),
    ["99"],
  );
  assert.deepEqual(recentRecordsForProfile(normalized, "other"), []);
  assert.deepEqual(recentRecordsForProfile(normalized, ""), []);
});
