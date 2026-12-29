import assert from "node:assert/strict";
import test from "node:test";
import type { RecordBuffer } from "../../workspace/store";
import { hasRecordDraft } from "../lib/rowKey.ts";
import { editingCurrentRow, recordEditOwner, rememberSplitField, splitFieldKey } from "./editing.ts";
import { splitRecordSeed } from "./workspace.ts";

const row: RecordBuffer = {
  key: "1", table: "Invoices", profile: "books", id: "9223372036854775807",
  newRecord: false, dirty: false, saving: false, saveError: "", kept: [],
};
const id = row.id!;
const owner = (buffers: RecordBuffer[], target = id, except = "2") =>
  recordEditOwner(buffers, row.profile, row.table, target, except);

test("a split starts on the source field and both cursors can move independently", () => {
  rememberSplitField("1", "customer");
  const pane = splitRecordSeed({ ...row, editingId: id, dirty: true });
  assert.equal(pane.initialFieldKey, "customer");
  assert.equal(pane.editingId, undefined);
  assert.equal(pane.dirty, undefined);
  rememberSplitField("2", pane.initialFieldKey);
  rememberSplitField("1", "quantity");
  assert.equal(splitFieldKey("2"), "customer");
  rememberSplitField("2", undefined);
  assert.equal(splitFieldKey("1"), "quantity");
  assert.equal(splitFieldKey("2"), undefined);
  rememberSplitField("1", undefined);
});

test("the first form editor owns the exact row until its edit, draft and save end", () => {
  const second = { ...row, key: "2" };
  assert.equal(owner([row, second]), undefined);
  for (const edit of [{ editingId: id }, { dirty: true }, { saving: true }]) {
    const first = { ...row, ...edit };
    assert.equal(owner([first, second]), first);
    assert.equal(owner([first, second], id, first.key), undefined);
    assert.equal(owner([first, second], "9223372036854775806"), undefined);
    assert.equal(owner([{ ...first, profile: "other" }, { ...first, table: "other" }]), undefined);
    assert.equal(hasRecordDraft([first], row.profile, row.table, id), true);
  }
  assert.equal(owner([row, { ...second, editingId: id }], id, row.key)?.key, "2");
});

test("grid ownership follows the live cell and the dirty row independently of selection", () => {
  const grid = { ...row, gridSelectedId: "4" };
  for (const edit of [{ editingId: "3" }, { dirty: true, gridEditId: "3" }, { saving: true, gridEditId: "3" }]) {
    const first = { ...grid, ...edit };
    assert.equal(owner([first], "3"), first);
    assert.equal(owner([first], "4"), undefined);
    assert.equal(owner([first]), undefined);
  }
  assert.equal(owner([{ ...grid, dirty: true, gridEditId: "" }]), undefined);
  assert.equal(owner([{ ...row, newRecord: true, id: undefined, dirty: true }], ""), undefined);
});

test("global records opened directly or through a profile link have one editor", () => {
  const global = { ...row, key: "2", profile: "global" };
  const link = { ...row, ownerProfile: "global" };
  assert.equal(recordEditOwner([{ ...link, editingId: id }, global], "global", row.table, id, "2")?.key, link.key);
  assert.equal(owner([link, { ...global, gridEditId: id, dirty: true }], id, link.key)?.key, global.key);
  assert.equal(hasRecordDraft([link, { ...global, dirty: true }], link.profile, row.table, id), true);
  assert.equal(owner([{ ...global, dirty: true }, row], id, row.key), undefined);
});

test("leaving a row keeps its owner through the draft handoff and reopening", () => {
  const draft = {
    values: { name: "Updated" }, baselineValues: { name: "Before" }, rowRevision: "1" as const,
    stickyValues: {}, lastRowValues: {}, companyQueries: {},
  };
  const kept: RecordBuffer = { ...row, id: "7", dirty: true, kept: [
    { row: { kind: "record", id }, draft, position: 4 },
    { row: { kind: "new" }, draft, position: 5 },
  ] };
  assert.equal(owner([kept]), kept);
  assert.equal(editingCurrentRow(kept, id), false);
  assert.equal(editingCurrentRow(kept, "7"), true);
  assert.equal(owner([kept], "", "2"), undefined);
  const restored = { ...row, editingId: id, dirty: true };
  assert.equal(owner([restored]), restored);
  assert.equal(editingCurrentRow(restored, id), true);
  assert.equal(owner([row]), undefined);
});
