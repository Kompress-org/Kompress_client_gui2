import assert from "node:assert/strict";
import test from "node:test";
import type { TextPdfLayout, TextTemplateOutline, TextTemplateTag } from "../api";
import type { TextSourceTable } from "../lib/invoiceHydration";
import { fieldChoices, fieldInsertion, listName, scopeAt, sourcesAt } from "./fields.ts";
import { editExampleValues, readRecordPreview, recordPreviewReader } from "./recordPreview.ts";
import { equalizeMargins, pageFit, validLayout } from "./pageFit.ts";

const column = (name: string, linkTarget?: string) => ({ name, linkTarget, fieldType: linkTarget ? "link" : "text" });
const invoice: TextSourceTable = { profileName: "global", name: "Invoices", issued: "main", rowDisplay: ["Number"], columns: [
  column("Number"), column("Buyer.ID", "Customers"),
] };
const lines: TextSourceTable = { profileName: "global", name: "Lines", issued: "list", columns: [
  column("Invoice", "Invoices"), column("Name"),
] };
const properties: TextSourceTable = { profileName: "global", name: "Properties", issued: "list", columns: [
  column("Line", "Lines"), column("Value"),
] };
const tables: TextSourceTable[] = [
  invoice, lines, properties,
  { name: "Customers", profileName: "global", columns: [column("C.Name"), column("Address", "Addresses")] },
  { name: "Addresses", profileName: "global", linkOnly: true, columns: [column("Door: No.")] },
  { name: "Orders", profileName: "year", columns: [column("Total")] },
];

const tag = (kind: TextTemplateTag["kind"], from: number, path: string, relative: string, table?: string, column?: string): TextTemplateTag =>
  ({ kind, from, to: from + 10, path, relative, link: table && column ? { table, column } : null });
const buyer = 'Invoices."Buyer.ID"."C.Name"';
const tags = [
  tag("field", 0, buyer, buyer, "Invoices", "C.Name"),
  tag("open", 10, "rows[]", "rows"),
  tag("field", 20, "rows[].Lines.Name", "Lines.Name", "Lines", "Name"),
  tag("open", 30, "rows[].details.props[]", "details.props"),
  tag("field", 40, "rows[].details.props[].Properties.Value", "Properties.Value", "Properties", "Value"),
  tag("close", 50, "rows[].details.props[]", "details.props"),
  tag("close", 60, "rows[]", "rows"),
];
const outline: TextTemplateOutline = { tags, fields: tags.filter(tag => tag.kind === "field").map(tag => tag.path), problem: null };

test("the picker follows the cursor through shared invoice lists and nested object prefixes", () => {
  const sources = { tables, profile: "year", rootTable: "Invoices" };
  assert.deepEqual(sourcesAt({ tables, profile: "year" }, [], "").start.map(table => table.name), ["Invoices", "Orders"]);
  assert.deepEqual(sourcesAt(sources, tags, ""), { start: [invoice], lists: [lines] });
  assert.equal(scopeAt(tags, 19), "");
  assert.equal(scopeAt(tags, 20), "rows[]");
  assert.deepEqual(sourcesAt(sources, tags, scopeAt(tags, 30)), { start: [lines], lists: [properties] });
  assert.deepEqual(sourcesAt(sources, tags, scopeAt(tags, 50)), { start: [properties], lists: [] });
  assert.equal(scopeAt(tags, 60), "rows[]");
  assert.equal(scopeAt(tags, 70), "");
  assert.equal(listName(tags, "rows[]", "Properties"), "details.props");
});

test("insertion quotes linked columns and leaves the cursor inside a repeating block without changing surrounding blank lines", () => {
  const choices = fieldChoices(tables, [invoice]);
  assert.ok(choices.some(choice => choice.path === buyer));
  assert.ok(!choices.some(choice => choice.path === 'Invoices."Buyer.ID"'));
  const [door] = fieldChoices(tables, [invoice], 'Invoices."Buyer.ID".Address.');
  assert.equal(door.path, 'Invoices."Buyer.ID".Address."Door: No."');
  assert.equal(fieldInsertion(door.path).insert, '{{ Invoices."Buyer.ID".Address."Door: No." }}');
  const source = "\n\n😀replace\n\n\n";
  const { insert, cursor } = fieldInsertion("Lines.Name", "rows");
  const prefix = source.slice(0, 4);
  const changed = prefix + insert + source.slice(11);
  assert.equal(changed, "\n\n😀{{ #rows }}\n{{ Lines.Name }}\n\n{{ /rows }}\n\n\n");
  assert.equal(changed.slice(prefix.length + cursor), "\n\n{{ /rows }}\n\n\n");
});

const id = "9007199254740993";
const context = { tables, profile: "year", outline, signal: new AbortController().signal };

function reader() {
  const data = new Map([
    ["Invoices/" + id, { id, "Buyer.ID": "4", Number: "INV-001" }],
    ["Customers/4", { id: "4", "C.Name": "Ada" }],
    ["Lines/7", { id: "7", Invoice: id, Name: "A" }],
    ["Lines/9", { id: "9", Invoice: id, Name: "B" }],
    ["Properties/8", { id: "8", Line: "7", Value: "Red" }],
  ] as Array<[string, Record<string, string>]>);
  return {
    async getRecord(profile: string, table: string, recordId: string | number) {
      assert.equal(profile, "global");
      return { data: data.get(table + "/" + recordId) };
    },
    async searchTableByColumn(profile: string, table: string, column: string, parent: string) {
      assert.equal(profile, "global");
      const hits = [...data].filter(([key, row]) => key.startsWith(table + "/") && row[column] === parent)
        .map(([, row]) => ({ id: row.id }));
      return { hits, total_count: hits.length };
    },
  };
}

test("record preview reads the exact selected invoice, its buyer and only each line's own children", async () => {
  const { data, label } = await readRecordPreview(reader(), context, "Invoices", id);
  assert.equal(label, "INV-001");
  assert.deepEqual(JSON.parse(JSON.stringify(data)), {
    Invoices: { "Buyer.ID": { "C.Name": "Ada" } },
    rows: [
      { Lines: { Name: "A" }, details: { props: [{ Properties: { Value: "Red" } }] } },
      { Lines: { Name: "B" }, details: { props: [] } },
    ],
  });
});

test("record preview rejects incomplete lists, wrong parents, mixed roots and inaccessible links", async () => {
  const api = reader();
  const fail = { i18n_key: "text-workspace-record-unavailable" };
  await assert.rejects(readRecordPreview({ ...api, searchTableByColumn: async () => ({ hits: [], total_count: 2 }) },
    context, "Invoices", id), { i18n_key: "text-workspace-record-incomplete" });
  await assert.rejects(readRecordPreview({ ...api, getRecord: async (profile, table, rowId) =>
    table === "Lines" ? { data: { id: rowId, Invoice: "2", Name: "Unrelated" } } : api.getRecord(profile, table, rowId) },
    context, "Invoices", id), fail);
  await assert.rejects(readRecordPreview(api, { ...context, outline: { ...outline, fields: [...outline.fields, "Orders.Total"] } },
    "Invoices", id), { i18n_key: "text-workspace-record-bindings" });
  await assert.rejects(readRecordPreview({ ...api, getRecord: async (profile, table, rowId) =>
    table === "Customers" ? undefined : api.getRecord(profile, table, rowId) }, context, "Invoices", id), fail);
});

test("cancelling a record preview stops reads after the in-flight response", async () => {
  const controller = new AbortController();
  const api = reader();
  let reads = 0;
  await assert.rejects(readRecordPreview({ ...api, getRecord: async (profile, table, rowId) => {
    reads++;
    controller.abort();
    return api.getRecord(profile, table, rowId);
  } }, { ...context, signal: controller.signal }, "Invoices", id), { name: "AbortError" });
  assert.equal(reads, 1);
});

test("example edits preserve linked values and respect escaped field names", () => {
  const sample = { rows: [{ Lines: { Name: "A" }, "free/value": "old" }] };
  editExampleValues(sample, tags, { "rows/0/Lines/Name": "B", "rows/0/free~1value": "new" });
  assert.deepEqual(sample.rows[0], { Lines: { Name: "A" }, "free/value": "new" });
});

const layout: TextPdfLayout = {
  font_size_pt: 10, paper: "a4", orientation: "portrait",
  margin_top_mm: 25, margin_right_mm: 15, margin_bottom_mm: 20, margin_left_mm: 25,
};

test("page fit measures rendered lines including blanks, padding and repeated values and locates their source", () => {
  const source = "\n\n\n{{ buyer:80 }}";
  const field = { from: 3, to: source.length, path: "buyer", missing: false };
  const padded = "Ada".padEnd(80);
  const long = "Č".repeat(81);
  const text = "\n\n" + padded + "\n" + long;
  const fit = pageFit(layout, text, [{ text: "\n\n", field: null }, { text: padded, field },
    { text: "\n", field: null }, { text: long, field }], source);
  assert.equal(fit.capacity, 80);
  assert.equal(fit.widest, 81);
  assert.deepEqual(fit.lines, [{ number: 4, length: 81, text: long, fields: [field] }]);
  assert.equal(pageFit({ ...layout, orientation: "landscape" }, text).lines.length, 0);
});

test("equal and estimated center margins keep top, bottom and font and never silently shrink oversized text", () => {
  assert.deepEqual(equalizeMargins(layout), { ...layout, margin_left_mm: 20, margin_right_mm: 20 });
  const margin = pageFit(layout, "X".repeat(70)).centered;
  assert.equal(margin, 30);
  assert.deepEqual(equalizeMargins(layout, margin!), { ...layout, margin_left_mm: 30, margin_right_mm: 30 });
  assert.equal(pageFit(layout, "X").centered, 60);
  assert.equal(pageFit(layout, "X".repeat(110)).centered, null);
  assert.equal(validLayout({ ...layout, font_size_pt: 25 }), false);
  assert.equal(validLayout({ ...layout, margin_left_mm: 1.5 }), false);
});

test("record preview reuses verified data only for unchanged bindings and table metadata", async () => {
  const api = reader();
  const load = recordPreviewReader(api);
  const first = await load(context, "Invoices", id);
  const moved = { ...outline, tags: tags.map(tag => ({ ...tag, from: tag.from + 3, to: tag.to + 3 })) };
  assert.equal(await load({ ...context, outline: moved }, "Invoices", id), first);
  const updated = await load({ ...context, tables: [...tables] }, "Invoices", id);
  assert.notEqual(updated, first);
  const changed = await load(context, "Invoices", id, { root_table: "Invoices", lists: [] });
  assert.notEqual(changed, updated);
  await assert.rejects(load(context, "Invoices", "42"), { i18n_key: "text-workspace-record-unavailable" });
  await assert.rejects(load({ ...context, signal: AbortSignal.abort() }, "Invoices", id), { name: "AbortError" });
});
