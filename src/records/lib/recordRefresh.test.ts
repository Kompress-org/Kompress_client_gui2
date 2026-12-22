import assert from "node:assert/strict";
import test from "node:test";
import {
  addRecordChange, affectsRecord, committedRecords, committedTables, onCommittedRecords, gridCanRefresh, recordRefreshDecision, type PendingRows, type RecordRefreshState,
} from "./recordRefresh.ts";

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
  shown: true, editing: false, fieldEditing: false, busy: false, saving: false, conflict: false, viewingSavedVersion: false,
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

test("the grid view and saved versions never reload the form", () => {
  assert.equal(recordRefreshDecision({ ...idle, shown: false }), "wait");
  assert.equal(recordRefreshDecision({ ...idle, viewingSavedVersion: true, unsaved: true }), "wait");
});

test("the grid reloads only with no edited, saving or loading rows", () => {
  const quiet = { dirtyRows: 0, editingCells: 0, saving: false, loading: false };
  assert.equal(gridCanRefresh(quiet), true);
  assert.equal(gridCanRefresh({ ...quiet, dirtyRows: 1 }), false);
  assert.equal(gridCanRefresh({ ...quiet, editingCells: 1 }), false);
  assert.equal(gridCanRefresh({ ...quiet, saving: true }), false);
  assert.equal(gridCanRefresh({ ...quiet, loading: true }), false);
});

test("committed edits and imports invalidate dependent rows even when their revision stays pinned", () => {
  const events: PendingRows = new Map();
  const off = onCommittedRecords((profile, changes) => {
    assert.equal(profile, "Books");
    for (const change of changes) addRecordChange(events, change);
  });
  const result = {
    success: false,
    affected_records: [{ table_name: "Invoice", id: "9223372036854775807", row_revision: "3" as const, field_states: {}, changes: [], waiting_amounts: 0 }],
  };
  committedRecords("Books", result);
  assert.equal(events.size, 0);
  committedRecords("Books", { ...result, success: true });
  assert.equal(affectsRecord(events, "Invoice", "9223372036854775807"), true);
  assert.equal(recordRefreshDecision({ ...idle, unsaved: true }), "childCounts");
  assert.equal(recordRefreshDecision(idle), "reload");
  committedTables("Books", ["Bank", "Invoice"]);
  assert.equal(affectsRecord(events, "Invoice", "2"), true);
  off();
  committedTables("Books", ["Stock"]);
  assert.equal(events.has("Stock"), false);
});
