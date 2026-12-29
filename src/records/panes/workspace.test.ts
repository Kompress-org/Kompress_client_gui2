import assert from "node:assert/strict";
import test from "node:test";
import type { RecordBuffer } from "../../workspace/store";
import type { BuffersSnapshot } from "../buffers";
import { rememberSplitField } from "./editing.ts";
import { protectedRecordBuffers, recordBeside, recordPaneSelection, showsRecord, splitRecordSeed } from "./workspace.ts";

function buffer(key: string, id = "7"): RecordBuffer {
  return {
    key, profile: "p", table: "invoices", id,
    dirty: false, newRecord: false, saving: false, saveError: "", kept: [],
  };
}

function snapshot(): BuffersSnapshot {
  return {
    buffers: [1, 2, 3].map((key) => ({ key, profile: key === 2 ? "global" : "p", table: "invoices", kept: [] })),
    tabs: [], active: 2, panes: { direction: "horizontal", keys: [1, 2] },
  };
}

test("pending pane clicks survive an earlier reply and replace only the focused slot", () => {
  const state = snapshot();
  assert.deepEqual(recordPaneSelection(state, "p", ["1"]), {
    activeRecordBufferKey: "1", recordPanes: { direction: "horizontal", keys: ["1", "2"] },
  });
  assert.deepEqual(recordPaneSelection(state, "p", ["1", "3", "2"]), {
    activeRecordBufferKey: "2", recordPanes: { direction: "horizontal", keys: ["3", "2"] },
  });
});

test("profile changes and closed tabs cannot restore an obsolete split", () => {
  const state = snapshot();
  assert.deepEqual(recordPaneSelection(state, "other", ["1"]), { activeRecordBufferKey: "2", recordPanes: null });
  state.buffers.splice(1, 1);
  state.active = 1;
  assert.deepEqual(recordPaneSelection(state, "p", ["2"]), { activeRecordBufferKey: "1", recordPanes: null });
});

test("splitting starts at the saved row or grid selection without copying edits", () => {
  const source = buffer("1", "9007199254740993");
  source.version = "9007199254740994";
  source.dirty = true;
  source.editingId = source.id;
  rememberSplitField(source.key, "customer");
  assert.deepEqual(splitRecordSeed(source), { id: "9007199254740993", version: "9007199254740994", initialFieldKey: "customer" });
  rememberSplitField(source.key, undefined);
  source.way = { id: source.id, steps: [{ label: "Received", to: "/einvoicing/received" }] };
  assert.deepEqual(splitRecordSeed(source).way, source.way);
  source.gridSelectedId = "8";
  assert.deepEqual(splitRecordSeed(source), { id: "8", version: undefined });
  assert.deepEqual(splitRecordSeed({ ...source, gridSelectedId: "", gridEditId: "" }), { newRecord: true });
  source.request = { kind: "new", sequence: 1 };
  assert.deepEqual(splitRecordSeed(source), { newRecord: true });
  assert.deepEqual(splitRecordSeed({ ...buffer("2", ""), newRecord: true, dirty: true }), { newRecord: true });
});

test("opening beside reuses an exact tab and gives a different version a clean buffer", () => {
  const source = buffer("1");
  const existing = { ...buffer("2"), dirty: true };
  const target = { kind: "record", profile: "p", table: "invoices", id: "7" } as const;
  const tabs = [source, existing];
  assert.deepEqual(recordBeside(tabs, "1", "p", target)?.destination, { kind: "buffer", key: 2 });
  const historical = recordBeside(tabs, "1", "p", { ...target, version: "3" });
  assert.deepEqual(historical?.destination, { kind: "table", profile: "p", table: "invoices" });
  assert.deepEqual(historical?.seed, { id: "7", version: "3" });
  assert.equal(existing.dirty, true);
  assert.equal(recordBeside(tabs, "1", "p", { ...target, version: "0" }), null);
  assert.equal(recordBeside(tabs, "1", "other", { kind: "buffer", key: "2" }), null);
});

test("exact navigation distinguishes a form from a grid and a pending different row", () => {
  const target = { profile: "p", table: "invoices", id: "7" };
  const source = buffer("1");
  assert.ok(showsRecord(source, target));
  assert.ok(!showsRecord({ ...source, gridSelectedId: "8" }, target));
  source.request = { kind: "record", sequence: 1, target: { ...target, id: "9" } };
  assert.ok(!showsRecord(source, target));
  assert.ok(showsRecord(source, { ...target, id: "9" }));
});

test("exact and carried opens protect busy editors and pending drafts", () => {
  const tabs = [buffer("1"), { ...buffer("2"), dirty: true }, { ...buffer("3"), saving: true },
    { ...buffer("4"), editingId: "7" }, buffer("5")];
  tabs[4].kept = [{
    row: { kind: "new" }, position: 0,
    draft: { values: {}, baselineValues: {}, rowRevision: "0", stickyValues: {}, lastRowValues: {}, companyQueries: {} },
  }];
  assert.deepEqual(protectedRecordBuffers(tabs, false), [2, 3, 4]);
  assert.deepEqual(protectedRecordBuffers(tabs, true), [2, 3, 4, 5]);
});
