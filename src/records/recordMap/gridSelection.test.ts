import assert from "node:assert/strict";
import test from "node:test";
import { gridMapField, refreshGridMap, type GridCursor, type MapRequest } from "./gridSelection.ts";

const row: GridCursor = { key: "42", id: "42", field: "price" };
const request: MapRequest = { grid: row, field: row.field, returnTo: null };

test("a toolbar blur keeps the current grid field but never borrows a different row or ID column", () => {
  assert.equal(gridMapField(row, "42", "tax"), "tax");
  assert.equal(gridMapField(row, "42", undefined), "price");
  assert.equal(gridMapField(row, "43", undefined), undefined);
  assert.equal(gridMapField(row, "42", null), undefined);
});

test("grid focus changes keep a closed map closed and preserve the opening field through blur", () => {
  const moved = { ...row, field: "amount" };
  assert.equal(refreshGridMap(null, moved), null);
  assert.equal(refreshGridMap(request, moved), request);
  assert.equal(refreshGridMap(request, { ...row, field: undefined }), request);
});

test("a settling grid edit replaces the draft reader without evaluating a draft during selection", () => {
  let reads = 0;
  const draft = (value: string): GridCursor => ({
    ...row, field: undefined, readDraft: () => {
      reads++;
      return { id: row.id, profileName: "sales", tableName: "items", rowRevision: "3",
        fields: [], values: [value], hasUnsavedChanges: true };
    },
  });
  const first = refreshGridMap(request, draft("12"));
  const latest = refreshGridMap(first, draft("123"));
  assert.equal(reads, 0);
  assert.equal(latest?.field, "price");
  assert.deepEqual(latest?.grid?.readDraft?.().values, ["123"]);
  assert.equal(reads, 1);
  assert.equal(refreshGridMap(latest, row)?.grid?.readDraft, undefined);
});

test("a missing or different grid row closes the map even when two new rows have blank ids", () => {
  assert.equal(refreshGridMap(request, null), null);
  assert.equal(refreshGridMap(request, { ...row, id: "43" }), null);
  const first = { ...row, key: "new-1", id: "" };
  assert.equal(refreshGridMap({ ...request, grid: first }, { ...first, key: "new-2" }), null);
});
