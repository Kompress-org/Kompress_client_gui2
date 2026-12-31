import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { RecordBuffer } from "../store";

const { fromRecord, pageSteps, recordSteps } = loadSource("workspace/way/way") as typeof import("./way");
const { patchRecordBuffer } = loadSource("records/lib/recordBufferUpdate") as typeof import("../../records/lib/recordBufferUpdate");
const { useWorkspace, recordBuffersSettled } = loadSource("workspace/store") as typeof import("../store");
const { buffersApi } = loadSource("records/buffers") as typeof import("../../records/buffers");

const invoice = [{ label: "Received", to: "/einvoicing" }, { label: "E-554", to: "/einvoicing/received?channel=a&id=7" }];
const record: RecordBuffer = {
  key: "1", profile: "rok_2026", table: "Prijata_faktura", id: "901", label: "Bill",
  newRecord: false, saving: false, saveError: "", kept: [], dirty: false, way: { id: "901", steps: invoice },
};
const trail = (recordBuffers: RecordBuffer[], activeRecordBufferKey = "1") =>
  recordSteps({ recordBuffers, selectedProfile: record.profile, activeRecordBufferKey }, "New")!;
const labels = ({ steps, phoneBack }: ReturnType<typeof trail>, phone = false) =>
  steps.filter((_, index) => !phone || index === phoneBack || index === steps.length - 1).map(step => step.label);

test("the way from an invoice stays in its tab through editing, saving and another tab", () => {
  const other = { ...record, key: "2", table: "Orders", way: undefined };
  let state = { recordBuffers: [record, other] };
  assert.deepEqual(labels(trail(state.recordBuffers)), ["Received", "E-554", "Prijata_faktura", "#901 · Bill"]);
  state = patchRecordBuffer(state, "1", { dirty: true, saving: true, label: "Changed" });
  assert.deepEqual(labels(trail(state.recordBuffers, "2")), ["rok_2026", "Orders", "#901 · Bill"]);
  state = patchRecordBuffer(state, "1", { dirty: false, saving: false });
  assert.deepEqual(labels(trail(state.recordBuffers)), ["Received", "E-554", "Prijata_faktura", "#901 · Changed"]);
  assert.equal(trail(state.recordBuffers).steps[1].to, invoice[1].to);
});

test("a phone keeps the invoice instead of the table until the tab moves to another record", () => {
  assert.deepEqual(labels(trail([record]), true), ["E-554", "#901 · Bill"]);
  const moved = patchRecordBuffer({ recordBuffers: [record] }, "1", { id: "902", label: undefined });
  assert.deepEqual(labels(trail(moved.recordBuffers), true), ["Prijata_faktura", "#902"]);
  assert.deepEqual(labels(trail([{ ...record, id: "902" }])), ["rok_2026", "Prijata_faktura", "#902 · Bill"]);
  assert.equal(moved.recordBuffers[0].way, undefined);
});

test("a new entry keeps the invoice when it gets its own id", () => {
  const entry = { ...record, newRecord: true, id: undefined, saving: true, way: { steps: invoice } };
  assert.deepEqual(labels(trail([entry]), true), ["E-554", "New"]);
  const saved = patchRecordBuffer({ recordBuffers: [entry] }, "1", { id: "901", newRecord: false });
  assert.deepEqual(labels(trail(saved.recordBuffers), true), ["E-554", "#901 · Bill"]);
});

test("revisiting a new entry keeps the form and its prefilled values in place", async t => {
  const { profile, table } = record;
  const snapshot = { buffers: [{ key: 1, profile, table, kept: [] }], tabs: [], active: 1 };
  t.mock.method(buffersApi, "openTable", async () => snapshot);
  t.after(() => useWorkspace.setState(useWorkspace.getInitialState(), true));
  useWorkspace.setState({ selectedProfile: profile, recordBuffers: [{ ...record, id: undefined, newRecord: true, way: undefined }] });
  useWorkspace.getState().openRecordBuffer(profile, table, true, undefined, undefined, invoice);
  await recordBuffersSettled();
  const { recordBuffers } = useWorkspace.getState();
  assert.equal(recordBuffers[0].request, undefined);
  assert.deepEqual(labels(trail(recordBuffers), true), ["E-554", "New"]);
});

test("opening the same record or table from somewhere else removes its way", async t => {
  const { profile, table, id } = record;
  const snapshot = { buffers: [{ key: 1, profile, table, kept: [] }], tabs: [], active: 1 };
  t.mock.method(buffersApi, "activate", async () => snapshot);
  t.mock.method(buffersApi, "openTable", async () => snapshot);
  t.after(() => useWorkspace.setState(useWorkspace.getInitialState(), true));
  const ws = useWorkspace.getState();
  for (const open of [() => ws.openExactRecord(profile, table, id), () => ws.openRecordBuffer(profile, table)]) {
    useWorkspace.setState({ selectedProfile: profile, recordBuffers: [record] });
    open();
    await recordBuffersSettled();
    assert.equal(useWorkspace.getState().recordBuffers[0].way, undefined);
  }
});

test("an invoice shows only the record it came from and a phone keeps its exact target", () => {
  assert.deepEqual(labels(pageSteps(invoice.slice(0, 1))), ["Received"]);
  assert.deepEqual(labels(pageSteps(invoice)), ["Received", "E-554"]);
  const page = pageSteps(invoice, fromRecord(record, "New"));
  assert.deepEqual(labels(page), ["rok_2026", "Prijata_faktura", "#901", "E-554"]);
  assert.deepEqual(labels(page, true), ["#901", "E-554"]);
  assert.deepEqual(page.steps[page.phoneBack].to, { profile: record.profile, table: record.table, id: "901" });
});
