import assert from "node:assert/strict";
import test from "node:test";
import type { TextPdfLayout, TextTemplateOutline, TextTemplateTag } from "../api";
import type { TextSourceTable } from "../lib/invoiceHydration";
import { fieldChoices, fieldInsertion, listName, scopeAt, sourcesAt } from "./fields.ts";
import { readRecordPreview, recordPreviewReader, type TemplateReads } from "./recordPreview.ts";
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
const context = { tables, profile: "year", fields: outline.fields, format: "text" as const, signal: new AbortController().signal };
const reads: TemplateReads = { fieldBindings: [], existingTables: { root_table: "Invoices", lists: [
  { collection_path: "rows[]", table_name: "Lines", parent_link: "Invoice" },
  { collection_path: "rows[].details.props[]", table_name: "Properties", parent_link: "Line" },
] } };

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
  const { data, label } = await readRecordPreview(reader(), context, reads, id);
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
    context, reads, id), { i18n_key: "text-workspace-record-incomplete" });
  await assert.rejects(readRecordPreview({ ...api, getRecord: async (profile, table, rowId) =>
    table === "Lines" ? { data: { id: rowId, Invoice: "2", Name: "Unrelated" } } : api.getRecord(profile, table, rowId) },
    context, reads, id), fail);
  // Text that does not fit the tables has nothing to read a record by.
  await assert.rejects(readRecordPreview(api, context, undefined, id), { i18n_key: "text-workspace-record-bindings" });
  await assert.rejects(readRecordPreview(api, { ...context, fields: [...context.fields, "Orders.Total"] }, reads, id), fail);
  await assert.rejects(readRecordPreview({ ...api, getRecord: async (profile, table, rowId) =>
    table === "Customers" ? undefined : api.getRecord(profile, table, rowId) }, context, reads, id), fail);
});

test("record preview reads the picked column instead of the name, and Typst gets money with its currency", async () => {
  const money = (name: string, currency?: { code: string } | { column: string }, linkedValue?: { link_column: string; source_column: string }) =>
    ({ name, fieldType: "money", currency, linkedValue });
  const priced: TextSourceTable[] = [
    { name: "Orders", profileName: "year", columns: [column("Client", "Clients"), column("Note"), money("Total", { code: "EUR" }),
      money("Foreign", { column: "currency" }), money("Limit", undefined, { link_column: "Client", source_column: "Limit" })] },
    { name: "Clients", profileName: "year", columns: [column("Name"), money("Limit", { code: "CZK" })] },
  ];
  const rows: Record<string, Record<string, string>> = {
    "Orders/1": { id: "1", Client: "2", Note: "Thanks", Total: "10.50", Foreign: "7.00", currency: "USD", Limit: "99.00" },
    "Orders/3": { id: "3", Client: "", Note: "", Total: "", Foreign: "1.00", currency: "", Limit: "" },
    "Clients/2": { id: "2", Name: "Ada", Limit: "99.00" },
  };
  const api = { ...reader(), getRecord: async (_: string, table: string, rowId: string | number) => ({ data: rows[table + "/" + rowId] }) };
  const bind = (field_path: string, column_name: string, source_table_name = "", source_column_name = "") =>
    ({ field_path, collection_path: "", module_role: null, column_name, source_table_name, source_column_name });
  const preview = async (fields: string[], format: "text" | "typst", rowId: string, fieldBindings: TemplateReads["fieldBindings"] = []) =>
    JSON.parse(JSON.stringify((await readRecordPreview(api, { tables: priced, profile: "year", fields, format, signal: context.signal },
      { existingTables: { root_table: "Orders", lists: [] }, fieldBindings }, rowId)).data));
  assert.deepEqual(await preview(["invoice.note", "buyer"], "text", "1", [bind("invoice.note", "Note"), bind("buyer", "Client", "Clients", "Name")]),
    { invoice: { note: "Thanks" }, buyer: "Ada" });
  const amounts = ["Orders.Total", "Orders.Foreign", "Orders.Limit", "Orders.Client.Limit"];
  assert.deepEqual(await preview(amounts.slice(0, 1), "text", "1"), { Orders: { Total: "10.50" } });
  assert.deepEqual(await preview(amounts, "typst", "1"), { Orders: {
    Total: { amount: "10.50", currency: "EUR" }, Foreign: { amount: "7.00", currency: "USD" }, Limit: { amount: "99.00", currency: "CZK" },
    Client: { Limit: { amount: "99.00", currency: "CZK" } },
  } });
  // An empty amount and an empty link print nothing. An amount without its currency is not guessed.
  assert.deepEqual(await preview(["Orders.Total", "Orders.Client.Name"], "typst", "3"), { Orders: { Total: null, Client: { Name: null } } });
  await assert.rejects(preview(["Orders.Foreign"], "typst", "3"), { i18n_key: "text-workspace-record-unavailable" });
});

test("cancelling a record preview stops reads after the in-flight response", async () => {
  const controller = new AbortController();
  const api = reader();
  let calls = 0;
  await assert.rejects(readRecordPreview({ ...api, getRecord: async (profile, table, rowId) => {
    calls++;
    controller.abort();
    return api.getRecord(profile, table, rowId);
  } }, { ...context, signal: controller.signal }, reads, id), { name: "AbortError" });
  assert.equal(calls, 1);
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
  const first = await load(context, reads, id);
  assert.equal(await load({ ...context, fields: [...context.fields] }, reads, id), first);
  const updated = await load({ ...context, tables: [...tables] }, reads, id);
  assert.notEqual(updated, first);
  const changed = await load({ ...context, fields: [buyer] }, { ...reads, existingTables: { root_table: "Invoices", lists: [] } }, id);
  assert.notEqual(changed, updated);
  await assert.rejects(load(context, reads, "42"), { i18n_key: "text-workspace-record-unavailable" });
  await assert.rejects(load({ ...context, signal: AbortSignal.abort() }, reads, id), { name: "AbortError" });
});
