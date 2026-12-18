import assert from "node:assert/strict";
import test from "node:test";
import type { RecordBuffer } from "../../workspace/store.ts";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { BuildRecordCommandsArgs } from "./recordCommands.ts";
import { hasRecordDraft } from "./rowKey.ts";

const { buildRecordCommands } = loadSource("records/lib/recordCommands") as typeof import("./recordCommands.ts");

test("a saved owner can review its children from the form or grid, while history and new records cannot", () => {
  const command = (change: Partial<BuildRecordCommandsArgs> = {}) => buildRecordCommands({
    viewMode: "form", recordId: "9", form: { id: "9", lookupsSuspended: false },
    recordAccess: { canUpdate: true }, actions: { onRestoreLookups: () => {} }, ...change,
  } as BuildRecordCommandsArgs).find(item => item.id === "restoreLookups");
  assert.ok(command());
  assert.equal(command()?.blocked, undefined);
  assert.equal(command({ recordId: "" }), undefined);
  assert.equal(command({ viewingSavedVersion: true }), undefined);
  assert.equal(command({ recordAccess: { canUpdate: false, canInsert: true, canDelete: true } }), undefined);
  assert.ok(command({ dirty: true })?.blocked);
  assert.ok(command({ editing: true })?.blocked);
  assert.equal(command({ viewMode: "grid", gridHasSelection: false }), undefined);
  assert.ok(command({ viewMode: "grid", gridHasSelection: true }));
  assert.ok(command({ viewMode: "grid", gridHasSelection: true, gridDirty: true })?.blocked);
});

test("draft protection follows the actual edited row across forms, grids and kept edits", () => {
  const child = "9223372036854775807";
  const buffer: RecordBuffer = {
    key: "5", profile: "billing", table: "lines", id: "9", dirty: true, newRecord: false, saving: false, saveError: "",
    kept: [{ row: { kind: "record", id: "42" }, position: 1, draft: {
      values: {}, baselineValues: {}, rowRevision: "3", stickyValues: {}, lastRowValues: {}, companyQueries: {},
    } }],
  };
  assert.ok(hasRecordDraft([buffer], "billing", "lines", "9"));
  buffer.gridEditId = child;
  assert.ok(hasRecordDraft([buffer], "billing", "lines", child));
  assert.ok(hasRecordDraft([buffer], "billing", "lines", "42"));
  assert.equal(hasRecordDraft([buffer], "billing", "lines", "9"), false);
  assert.equal(hasRecordDraft([buffer], "billing", "invoices", child), false);
  assert.equal(hasRecordDraft([buffer], "other", "lines", child), false);
});
