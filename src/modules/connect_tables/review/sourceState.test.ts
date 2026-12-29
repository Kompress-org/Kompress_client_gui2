import assert from "node:assert/strict";
import test from "node:test";
import type { Group, Source } from "../api";
import { recordHeading, sourceState } from "./sourceState.ts";

const source: Source = { id: 15, display: "2026-015", rows: 4, linked: 0, left_out: 0, taken_by: "", records: [] };
const table = { id: 6, name: "Documents", global: false };
const records = [{ table, row: 25, display: source.display }];

test("linked and left out parts count towards finishing the same source", () => {
  assert.deepEqual(sourceState(source), { kind: "waiting" });
  assert.deepEqual(sourceState({ ...source, other_year: { date: "2027-01-02", profile: "2027" } }), { kind: "waiting", year: "2027" });
  assert.deepEqual(sourceState({ ...source, other_year: { date: "2030-01-02", profile: "" } }), { kind: "waiting" });
  const partial = { kind: "partial", part: 2, total: 4, records };
  assert.deepEqual(sourceState({ ...source, linked: 2, records }), partial);
  assert.deepEqual(sourceState({ ...source, linked: 1, left_out: 1, records }), partial);
  assert.deepEqual(sourceState({ ...source, linked: 3, left_out: 1, records }), { kind: "done", records });
  assert.deepEqual(sourceState({ ...source, left_out: 4 }), { kind: "done", records: [] });
  assert.deepEqual(sourceState({ ...source, linked: 4, records, taken_by: "2025" }), { kind: "takenBy", year: "2025" });
});

test("record links use the heading of the group that links to the source itself", () => {
  const link = { table, id: 8, name: "Source" };
  const main = { key: "main", table, label: "Document", find: [], can_create: true, pairs: [] };
  const group: Group = { key: "root", label: "Receipt", targets: [main], main: main.key, link_back: link, can_leave_out: false };
  const child = { ...group, each: link, label: "Line" };
  assert.equal(recordHeading([child, group], table), "Receipt");
  assert.equal(recordHeading([{ ...group, label: "" }], table), "Document");
  assert.equal(recordHeading([{ ...group, label: "", targets: [{ ...main, label: "" }] }], table), table.name);
});
