import assert from "node:assert/strict";
import test from "node:test";
import type { RecordBuffer } from "../../workspace/store";
import { patchRecordBuffer } from "./recordBufferUpdate.ts";

function buffer(key: string): RecordBuffer {
  return {
    key, profile: "books", table: "entries", id: "7", label: "Sale",
    newRecord: false, dirty: false, saving: false, saveError: "", kept: [],
  };
}

test("repeated form metadata and updates to closed tabs keep the exact workspace snapshot", () => {
  const state = { recordBuffers: Array.from({ length: 30 }, (_, i) => buffer(String(i))) };
  assert.equal(patchRecordBuffer(state, "12", { id: "7", label: "Sale", version: undefined, newRecord: false }), state);
  assert.equal(patchRecordBuffer(state, "12", { dirty: false, gridEditId: undefined }), state);
  assert.equal(patchRecordBuffer(state, "closed", { dirty: true }), state);
});

test("a changed label, dirty flag or save result updates only its tab and retains drafts", () => {
  const current = buffer("1");
  const other = buffer("2");
  const state = { recordBuffers: [current, other] };
  const edited = patchRecordBuffer(state, "1", { id: "7", label: "Sale 2" });
  assert.equal(edited.recordBuffers[0].label, "Sale 2");
  assert.equal(current.label, "Sale");
  const dirty = patchRecordBuffer(edited, "1", { dirty: true });
  const saving = patchRecordBuffer(dirty, "1", { saving: true });
  assert.equal(saving.recordBuffers[0].saving, true);
  const failed = patchRecordBuffer(saving, "1", { saving: false, saveError: "conflict" });
  assert.deepEqual(failed.recordBuffers[0], { ...current, label: "Sale 2", dirty: true, saveError: "conflict" });
  assert.equal(failed.recordBuffers[0].kept, current.kept);
  assert.equal(failed.recordBuffers[1], other);
});

test("changing versions, consuming requests and clearing the displayed row are real changes", () => {
  const current = buffer("1");
  current.request = { kind: "new", sequence: 1 };
  const state = { recordBuffers: [current] };
  const saved = patchRecordBuffer(state, "1", { version: "3" });
  assert.equal(saved.recordBuffers[0].version, "3");
  const requested = patchRecordBuffer(saved, "1", { request: { kind: "new", sequence: 2 } });
  assert.equal(requested.recordBuffers[0].request?.sequence, 2);
  const consumed = patchRecordBuffer(requested, "1", { request: undefined });
  assert.equal(consumed.recordBuffers[0].request, undefined);
  const next = patchRecordBuffer(consumed, "1", { id: undefined, version: undefined, label: undefined, newRecord: true });
  assert.equal(next.recordBuffers[0].newRecord, true);
  assert.equal(next.recordBuffers[0].id, undefined);
  assert.equal(next.recordBuffers[0].version, undefined);
  assert.equal(next.recordBuffers[0].label, undefined);
});
