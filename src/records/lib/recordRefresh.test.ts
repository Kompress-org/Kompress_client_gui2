import assert from "node:assert/strict";
import test from "node:test";
import {
  addRecordChange, affectsRecord, gridCanRefresh, missingOnRefresh, recordRefreshDecision, type PendingRows, type RecordRefreshState,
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
