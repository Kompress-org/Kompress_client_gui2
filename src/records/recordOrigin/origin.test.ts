import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { RecordBuffer } from "../../workspace/store";
import type { FieldDefinition } from "../lib/state";

const { firstEmptyField, openNewRecord, originOf } = loadSource("records/recordOrigin/origin") as typeof import("./origin");
const { unfinishedEntry } = loadSource("records/lib/rowKey") as typeof import("../lib/rowKey");
const { applyKnownValues, beginNewRow, createEmptyFormState, hasUserEdits, markAutofilled } = loadSource("records/lib/state") as typeof import("../lib/state");
const { applyScriptUpdates, markManualValue, recordSaveInputs, overrideWriteData } = loadSource("records/lib/computedScripts") as typeof import("../lib/computedScripts");
const { useWorkspace } = loadSource("workspace/store") as typeof import("../../workspace/store");
const { OriginBar } = loadSource("records/recordOrigin/OriginBar") as typeof import("./OriginBar");

const field = (dataKey: string, dataType = "text", changes: Partial<FieldDefinition> = {}): FieldDefinition =>
  ({ dataKey, displayName: dataKey, originalDisplayName: dataKey, dataType, isLink: false, isComputed: false, ...changes }) as FieldDefinition;
const fields = () => [field("Number"), field("Date", "date"), field("Count", "numeric"), field("Card", "bigint", { isLink: true, linkTargetTable: "Cards" }), field("Total", "numeric", { isComputed: true }),
  field("Tax", "numeric", { overridableScript: true }), field("Line", "bigint", { isLink: true, linkTargetTable: "received_lines" })];
function newRow(known: Record<string, string>) {
  const form = createEmptyFormState("2026", "Receipts", fields());
  beginNewRow(form);
  applyKnownValues(form, known);
  markAutofilled(form);
  return form;
}
const valueOf = (form: ReturnType<typeof newRow>, key: string) => form.values[form.fields.findIndex(({ dataKey }) => dataKey === key)];
const path = "/einvoicing/received?id=7";
const way = [{ label: "Received", to: "/einvoicing" }, { label: "INV-4", to: path }];
const origin = { path, way, title: "Invoice INV-4 · Demo chair", column: "Line", value: "7001" };

test("known values fill the new entry and what does not fit stays empty without an error", () => {
  const form = newRow({ Date: "2026-12-28", Count: "2", Line: "7001", Total: "20", Card: "not a row", Missing: "x", Number: "" });
  assert.deepEqual(["Date", "Count", "Line", "Total", "Card", "Number"].map(key => valueOf(form, key)), ["2026-12-28", "2", "7001", "", "", ""]);
  // Nothing was typed yet, so leaving it asks nothing.
  assert.ok(form.hasUnsavedChanges && !hasUserEdits(form));
  assert.equal(form.fields[firstEmptyField(form)].dataKey, "Number");
  assert.equal(form.fields[firstEmptyField(newRow({ Number: "1", Date: "2026-12-28", Count: "2", Line: "7001" }))].dataKey, "Card");
});

test("a given amount is calculated again once the calculation says the same, any other stays as it was given", () => {
  const taxOf = (given: string, calculated: string) => {
    const form = newRow({ Tax: given, Line: "7001" });
    applyScriptUpdates(form, { Tax: calculated });
    return [valueOf(form, "Tax"), form.valueOverrides!.Tax.intent, overrideWriteData(recordSaveInputs(form, form.baselineValues, () => false), form).Tax];
  };
  assert.deepEqual(taxOf("4.60", "4.6"), ["4.6", "automatic", { mode: "automatic" }]);
  assert.deepEqual(taxOf("4.61", "4.60"), ["4.61", "manual", { mode: "manual", value: "4.61" }]);
  // What the person typed is never taken back, also when it is the same.
  const typed = newRow({ Tax: "4.61" });
  typed.values[5] = "4.60";
  markManualValue(typed, 5);
  applyScriptUpdates(typed, { Tax: "4.60" });
  assert.equal(typed.valueOverrides!.Tax.intent, "manual");
});

test("saving returns only a new entry that still links to its origin", () => {
  const form = newRow({ Line: "7001" });
  assert.equal(originOf(form, origin), origin);
  assert.equal(originOf({ ...form, id: "5" }, origin), undefined);
  assert.equal(originOf(newRow({ Line: "7002" }), origin), undefined);
  assert.equal(originOf(newRow({}), origin), undefined);
  assert.equal(originOf(form, undefined), undefined);
  assert.equal(originOf(null, origin), undefined);
});

test("the new entry explains the return after saving without another back button", () => {
  const html = renderToStaticMarkup(createElement(OriginBar, { origin }));
  assert.ok(html.includes(origin.title));
  assert.ok(html.includes("After saving you return to the invoice."));
  assert.doesNotMatch(html, /<button/);
});

const buffer = (changes: Partial<RecordBuffer> = {}): RecordBuffer => ({ key: "1", profile: "2026", table: "Receipts", dirty: false, newRecord: false, saving: false, saveError: "", kept: [], ...changes });
const kept = { row: { kind: "new" }, position: 0, draft: {} } as unknown as RecordBuffer["kept"][number];

test("only an entry somebody typed into is unfinished", () => {
  for (const [changes, unfinished] of [[{ newRecord: true, dirty: true }, true], [{ kept: [kept] }, true], [{ newRecord: true }, false], [{ dirty: true }, false],
    [{ kept: [{ ...kept, row: { kind: "record", id: "5" } }] }, false], [{ kept: [kept], profile: "2025" }, false], [{ kept: [kept], table: "Issues" }, false]] as const) {
    assert.equal(!!unfinishedEntry([buffer(changes as Partial<RecordBuffer>)], "2026", "Receipts"), unfinished, JSON.stringify(changes));
  }
});

test("an unfinished entry is never replaced, and one begun for the same line goes on", (t: TestContext) => {
  const opened: unknown[] = [];
  const open = (buffers: RecordBuffer[]) => {
    opened.length = 0;
    useWorkspace.setState({ recordBuffers: buffers, openRecordBuffer: (...args) => { opened.push([args[3], args[5]]); return true; } });
    return openNewRecord({ profile: "2026", table: "Receipts", values: { Line: "7001" }, origin });
  };
  t.after(() => useWorkspace.setState(useWorkspace.getInitialState(), true));
  assert.equal(open([]), true);
  assert.deepEqual(opened, [[{ mappings: {}, sources: {}, filter: null, known: { Line: "7001" }, origin }, way]]);
  for (const other of [undefined, { ...origin, value: "7002" }, { ...origin, path: "/einvoicing/received?id=8" }]) assert.deepEqual([open([buffer({ kept: [kept], origin: other })]), opened], [false, []]);
  assert.deepEqual([open([buffer({ kept: [kept], origin: { ...origin } })]), opened], [true, [[undefined, way]]]);
});

test("returning from the checklist resumes the editor that owns the new entry across panes", (t: TestContext) => {
  const opened: unknown[] = [];
  t.after(() => useWorkspace.setState(useWorkspace.getInitialState(), true));
  useWorkspace.setState({
    activeRecordBufferKey: "1",
    recordPanes: { direction: "vertical", keys: ["1", "2"] },
    activateRecordBuffer: key => { opened.push(key); },
    openKeptRow: (key, row) => { opened.push([key, row]); },
  });
  for (const draft of [{ dirty: true, newRecord: true }, { kept: [kept] }]) {
    useWorkspace.setState({ recordBuffers: [buffer(), buffer({ ...draft, key: "2", origin })] });
    assert.ok(openNewRecord({ profile: "2026", table: "Receipts", values: { Line: "7001" }, origin }));
  }
  assert.deepEqual(opened, ["2", ["2", { kind: "new" }]]);
});
