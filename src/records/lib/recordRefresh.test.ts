import assert from "node:assert/strict";
import test from "node:test";
import {
  addRecordChange, affectsRecord, gridCanRefresh, missingOnRefresh, placeAmongMatches, recordRefreshDecision, type PendingRows, type RecordRefreshState,
} from "./recordRefresh.ts";

test("a missing record clears only an unchanged sibling and never blanks it for a network failure", () => {
  const missing = JSON.stringify({ kind: "grpc", code: 5 });
  assert.equal(missingOnRefresh(missing, "7", "7", false), true);
  assert.equal(missingOnRefresh(missing, "7", "8", false), false);
  assert.equal(missingOnRefresh(missing, "7", "7", true), false);
  assert.equal(missingOnRefresh({ kind: "grpc", code: 14 }, "7", "7", false), false);
  assert.equal(missingOnRefresh("not found", "7", "7", false), false);
});

test("row, table and reconnect events keep separate scopes and exact record IDs", () => {
  const rows: PendingRows = new Map();
  const table = "Skladova_karta";
  addRecordChange(rows, { kind: "row", table, id: "9223372036854775807" });
  assert.equal(affectsRecord(rows, table, "9223372036854775807"), true);
  assert.equal(affectsRecord(rows, table, "9223372036854775806"), false);
  addRecordChange(rows, { kind: "table", table });
  addRecordChange(rows, { kind: "row", table, id: "7" });
  assert.equal(affectsRecord(rows, table, "9223372036854775806"), true);
  assert.equal(affectsRecord(rows, "Tovar", "7"), false);
  assert.equal(affectsRecord(null, "Tovar", "7"), true);
});

const idle: RecordRefreshState = {
  shown: true, editing: false, fieldEditing: false, busy: false, saving: false, conflict: false,
  filterEntry: false, linkPickerOpen: false, confirmOpen: false, shownKeptRow: false, unsaved: false,
};

test("an idle clean form reloads the saved row", () => {
  assert.equal(recordRefreshDecision(idle), "reload");
});

test("edits are never replaced; only the read-only counts refresh", () => {
  for (const key of ["unsaved", "shownKeptRow", "conflict"] as const) {
    assert.equal(recordRefreshDecision({ ...idle, [key]: true }), "childCounts", key);
  }
  assert.equal(recordRefreshDecision({ ...idle, unsaved: true, editing: true }), "childCounts");
});

test("a busy or open form waits until it is idle", () => {
  for (const key of ["editing", "fieldEditing", "busy", "saving", "filterEntry", "linkPickerOpen", "confirmOpen"] as const) {
    assert.equal(recordRefreshDecision({ ...idle, [key]: true }), "wait", key);
  }
});

test("the grid view does not reload the form", () => {
  assert.equal(recordRefreshDecision({ ...idle, shown: false }), "wait");
});

test("the grid reloads only with no edited, saving or loading rows", () => {
  const quiet = { dirtyRows: 0, editingCells: 0, saving: false, loading: false };
  assert.equal(gridCanRefresh(quiet), true);
  assert.equal(gridCanRefresh({ ...quiet, dirtyRows: 1 }), false);
  assert.equal(gridCanRefresh({ ...quiet, editingCells: 1 }), false);
  assert.equal(gridCanRefresh({ ...quiet, saving: true }), false);
  assert.equal(gridCanRefresh({ ...quiet, loading: true }), false);
});

function matches(ids: string[]) {
  const reads: (number | "first")[] = [];
  return {
    reads,
    at: async (offset: number) => {
      reads.push(offset);
      return offset < ids.length ? { id: ids[offset], total: ids.length } : null;
    },
    first: async () => { reads.push("first"); return ids.slice(0, 200); },
  };
}

test("a filtered form finds its row again once the index holds the save", async () => {
  // While the edited row is missing from the index, the next match takes its place.
  assert.deepEqual(await placeAmongMatches("7", 2, matches(["5", "8", "9"])), { current: 0, total: 3 });
  assert.deepEqual(await placeAmongMatches("7", 0, matches(["5", "8", "9", "7"])), { current: 4, total: 4 });
  assert.deepEqual(await placeAmongMatches("7", 2, matches(["5", "7", "8", "9"])), { current: 2, total: 4 });
  assert.deepEqual(await placeAmongMatches("7", 0, matches(["5", "8", "7", "9"])), { current: 3, total: 4 });
  assert.deepEqual(await placeAmongMatches("7", 4, matches(["7"])), { current: 1, total: 1 });
});

test("a row at its old place or at the end needs no longer search", async () => {
  const kept = matches(["5", "7", "8", "9"]);
  await placeAmongMatches("7", 2, kept);
  assert.deepEqual(kept.reads, [0, 1]);
  const last = matches(["5", "8", "9", "7"]);
  await placeAmongMatches("7", 2, last);
  assert.deepEqual(last.reads, [0, 1, 3]);
});

test("a row that left the filter, or a filter without matches, has no place", async () => {
  assert.deepEqual(await placeAmongMatches("7", 1, matches(["5"])), { current: 0, total: 1 });
  assert.deepEqual(await placeAmongMatches("7", 1, matches([])), { current: 0, total: 0 });
});

test("a failed search does not report the row as outside the matches", async () => {
  const failing = { ...matches(["5", "8"]), first: async () => { throw new Error("unavailable"); } };
  await assert.rejects(placeAmongMatches("7", 1, failing));
});
