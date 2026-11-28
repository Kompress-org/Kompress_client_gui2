import assert from "node:assert/strict";
import test from "node:test";
import { gridCanRefresh, recordRefreshDecision, type RecordRefreshState } from "./recordRefresh.ts";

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
