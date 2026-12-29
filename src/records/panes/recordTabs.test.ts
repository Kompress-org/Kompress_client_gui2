import assert from "node:assert/strict";
import test from "node:test";
import type { RecordBuffer } from "../../workspace/store";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { RecordTab } from "../buffers";
import { recordTabStatus } from "../lib/recordTabStatus.ts";
import { recordEditOwner } from "./editing.ts";
import { recordTabLayout, recordTabs, tabEditors } from "./recordTabs.ts";
import { splitRecordSeed, type RecordPanes } from "./workspace.ts";

const order: RecordBuffer = {
  key: "1", profile: "sales", table: "Zakazka", id: "1001", newRecord: false,
  dirty: false, saving: false, saveError: "", kept: [],
};
const copy: RecordBuffer = { ...order, ...splitRecordSeed(order), key: "2" };
const split: RecordPanes = { direction: "vertical", keys: ["1", "2"] };
const tab = (key: number): RecordTab => ({ kind: "buffer", key });

function workspace(recordBuffers: RecordBuffer[], activeRecordBufferKey = "2", recordPanes: RecordPanes | null = split) {
  const state = { recordBuffers, activeRecordBufferKey, recordPanes };
  const layout = recordTabLayout(state);
  const places = recordBuffers.map((buffer) => tab(Number(buffer.key)));
  const tabs = recordTabs(places, layout.shared);
  assert.deepEqual(tabs.map((entry) => String(entry.key)), layout.buffers.map((buffer) => buffer.key));
  return { ...state, ...layout, tabs };
}

test("one saved order stays one tab on split, becomes two while edited and returns to one on save", () => {
  const start = workspace([order], "1", null);
  const both = workspace([order, copy]);
  assert.deepEqual(start.tabs, [tab(1)]);
  assert.deepEqual(both.tabs, [tab(2)]);
  assert.deepEqual(both.unused, []);
  assert.deepEqual(tabEditors(both, "2"), [order, copy]);
  const draft = { ...copy, editingId: order.id, dirty: true };
  const editing = workspace([order, draft]);
  assert.deepEqual(editing.tabs, [tab(1), tab(2)]);
  assert.equal(recordTabStatus(editing.buffers[0]), "clean");
  assert.equal(recordTabStatus(editing.buffers[1]), "dirty");
  assert.equal(recordEditOwner(editing.buffers, "sales", "Zakazka", "1001", "1"), draft);
  assert.deepEqual(tabEditors(editing, "2"), [draft]);
  assert.deepEqual(workspace([order, { ...draft, saving: true }]).tabs, editing.tabs);
  const saved = workspace([order, { ...draft, dirty: false, editingId: undefined }]);
  assert.deepEqual(saved.tabs, [tab(2)]);
  assert.deepEqual(saved.recordPanes, split);
  assert.deepEqual(saved.unused, []);
});

test("focus, a failed save and discard keep the correct editor attached to the tab", () => {
  const failed = { ...order, dirty: true, saveError: "conflict" };
  assert.deepEqual(workspace([failed, copy], "1").tabs, [tab(1), tab(2)]);
  assert.deepEqual(workspace([failed, copy], "2").tabs, [tab(1), tab(2)]);
  assert.deepEqual(workspace([order, copy], "1").tabs, [tab(1)]);
  assert.deepEqual(workspace([order, copy], "2").tabs, [tab(2)]);
  assert.deepEqual(workspace([order, copy], "1", null).unused, [2]);
  assert.deepEqual(workspace([failed, copy], "2", null).unused, []);
});

test("following the customer link retires only the hidden clean view of the order", () => {
  const customer = { ...order, key: "3", table: "Customers", id: "42" };
  const panes: RecordPanes = { direction: "vertical", keys: ["1", "3"] };
  const linked = workspace([order, copy, customer], "3", panes);
  assert.deepEqual(linked.tabs, [tab(1), tab(3)]);
  assert.deepEqual(linked.unused, [2]);
  assert.deepEqual(linked.shared, [{ key: 1, members: [1, 2] }]);
  const moved = workspace([order, { ...copy, id: "1002" }, customer], "3", panes);
  assert.deepEqual(moved.tabs, [tab(1), tab(2), tab(3)]);
  assert.deepEqual(moved.unused, []);
  const draft = workspace([order, { ...copy, dirty: true }, customer], "3", panes);
  assert.equal(draft.tabs.length, 3);
  assert.deepEqual(draft.unused, []);
});

test("different saved versions, rows, profiles and new entries never share a tab", () => {
  for (const patch of [
    { version: "2" }, { id: "1002" }, { profile: "other" }, { table: "Other" },
    { newRecord: true }, { gridSelectedId: "1002" }, { gridEditId: "1001" },
    { editingId: "1001" }, { saving: true }, { saveError: "conflict" },
    { request: { kind: "new", sequence: 4 } },
  ] satisfies Partial<RecordBuffer>[]) {
    assert.deepEqual(workspace([order, { ...copy, ...patch }]).tabs, [tab(1), tab(2)]);
  }
  assert.deepEqual(workspace([{ ...order, gridSelectedId: "1001" }, copy]).tabs, [tab(2)]);
  assert.deepEqual(workspace([{ ...order, newRecord: true }, { ...copy, newRecord: true }]).tabs, [tab(1), tab(2)]);
});

test("a shared saved tab keeps its opening position and every kept draft has a separate place", () => {
  const row = { kind: "record", id: "1002" } as const;
  const kept = {
    row, position: 2,
    draft: { values: {}, baselineValues: {}, rowRevision: "1" as const, stickyValues: {}, lastRowValues: {}, companyQueries: {} },
  };
  const customer = { ...order, key: "3", table: "Customers" };
  const state = workspace([{ ...order, kept: [kept] }, customer, { ...copy, key: "4" }], "4", null);
  const keptTab: RecordTab = { kind: "kept", key: 1, row };
  assert.deepEqual(recordTabs([tab(1), keptTab, tab(3), tab(4)], state.shared), [tab(4), keptTab, tab(3)]);
  assert.deepEqual(state.unused, []);
  assert.equal(tabEditors(state, "4")[0].kept[0], kept);
});

test("closing a draft asks once and cannot close the saved view when discard clears the dirty flag", async t => {
  const { useWorkspace } = loadSource("workspace/store") as typeof import("../../workspace/store");
  const unsaved = loadSource("shared/utils/unsaved") as typeof import("../../shared/utils/unsaved");
  const { requestCloseRecordTab } = loadSource("records/panes/closeTab") as typeof import("./closeTab");
  const closed: string[][] = [];
  let allowed = false;
  const state = {
    ...workspace([order, { ...copy, dirty: true }]),
    closeRecordTab: (keys: string[]) => closed.push(keys),
  };
  t.mock.method(useWorkspace, "getState", () => state);
  const confirm = t.mock.method(unsaved, "confirmUnsavedChanges", async () => allowed);
  const discard = t.mock.method(unsaved, "discardRecordBuffer", (key: string) => {
    state.recordBuffers = state.recordBuffers.map(buffer => buffer.key === key ? { ...buffer, dirty: false } : buffer);
  });
  await requestCloseRecordTab("2");
  assert.equal(confirm.mock.callCount(), 1);
  assert.equal(discard.mock.callCount(), 0);
  assert.deepEqual(closed, []);
  allowed = true;
  await requestCloseRecordTab("2");
  assert.equal(confirm.mock.callCount(), 2);
  assert.deepEqual(closed, [["2"]]);
  assert.equal(discard.mock.callCount(), 1);
});

test("close buffer targets only the focused editor of a shared record tab", async t => {
  const { useWorkspace } = loadSource("workspace/store") as typeof import("../../workspace/store");
  const unsaved = loadSource("shared/utils/unsaved") as typeof import("../../shared/utils/unsaved");
  const { requestCloseFocusedBuffer } = loadSource("records/panes/closeTab") as typeof import("./closeTab");
  const closeRecordTab = t.mock.fn();
  const state = { ...workspace([order, copy]), closeRecordTab };
  t.mock.method(useWorkspace, "getState", () => state);
  const discard = t.mock.method(unsaved, "discardRecordBuffer", () => {});
  assert.equal(state.tabs.length, 1);
  await requestCloseFocusedBuffer();
  assert.deepEqual(discard.mock.calls.map(call => call.arguments), [["2"]]);
  assert.deepEqual(closeRecordTab.mock.calls.map(call => call.arguments), [[["2"], "focusedBuffer"]]);
});

test("close buffer respects saving, cancelled discard and a focus change during confirmation", async t => {
  const { useWorkspace } = loadSource("workspace/store") as typeof import("../../workspace/store");
  const unsaved = loadSource("shared/utils/unsaved") as typeof import("../../shared/utils/unsaved");
  const { requestCloseFocusedBuffer } = loadSource("records/panes/closeTab") as typeof import("./closeTab");
  const closeRecordTab = t.mock.fn();
  const draft = { ...copy, dirty: true, saving: true };
  const state = { ...workspace([order, draft]), closeRecordTab };
  t.mock.method(useWorkspace, "getState", () => state);
  const discard = t.mock.method(unsaved, "discardRecordBuffer", () => {});
  let allow = false;
  const confirm = t.mock.method(unsaved, "confirmUnsavedChanges", async () => allow);
  await requestCloseFocusedBuffer();
  assert.equal(confirm.mock.callCount(), 0);
  draft.saving = false;
  await requestCloseFocusedBuffer();
  assert.equal(confirm.mock.callCount(), 1);
  allow = true;
  const closing = requestCloseFocusedBuffer();
  state.activeRecordBufferKey = order.key;
  await closing;
  assert.equal(confirm.mock.callCount(), 2);
  assert.equal(discard.mock.callCount(), 0);
  assert.equal(closeRecordTab.mock.callCount(), 0);
});

test("a pane switch queued during confirmation settles before discarding the buffer", async t => {
  const store = loadSource("workspace/store") as typeof import("../../workspace/store");
  const unsaved = loadSource("shared/utils/unsaved") as typeof import("../../shared/utils/unsaved");
  const { requestCloseFocusedBuffer } = loadSource("records/panes/closeTab") as typeof import("./closeTab");
  const state = { ...workspace([order, { ...copy, dirty: true }]), buffersPending: 0, closeRecordTab: t.mock.fn() };
  t.mock.method(store.useWorkspace, "getState", () => state);
  t.mock.method(unsaved, "confirmUnsavedChanges", async () => {
    state.buffersPending = 1;
    return true;
  });
  t.mock.method(store, "recordBuffersSettled", async () => {
    state.activeRecordBufferKey = order.key;
    state.buffersPending = 0;
  });
  const discard = t.mock.method(unsaved, "discardRecordBuffer", () => {});
  await requestCloseFocusedBuffer();
  assert.equal(state.activeRecordBufferKey, order.key);
  assert.equal(discard.mock.callCount(), 0);
  assert.equal(state.closeRecordTab.mock.callCount(), 0);
});
