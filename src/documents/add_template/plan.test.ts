import assert from "node:assert/strict";
import test from "node:test";
import type { TextSourceTable } from "../lib/invoiceHydration.ts";
import type { InvoiceTemplateSummary } from "../lib/invoiceTemplates.ts";
import { templatePlan } from "./plan.ts";

const column = (name: string, linkTarget?: string) => ({ name, fieldType: linkTarget ? `link(${linkTarget})` : "text", linkTarget });
const shared = (name: string, issued: "main" | "list" | undefined, ...columns: ReturnType<typeof column>[]): TextSourceTable =>
  ({ profileName: "global", name, issued, columns: [column("Number"), column("Item"), ...columns] });
const own = (name: string, ...columns: ReturnType<typeof column>[]): TextSourceTable => ({ profileName: "rok_2026", name, columns });
const tables = [
  shared("einvoices", "main", column("Seller", "contacts")),
  shared("einvoice_lines", "list", column("Invoice", "einvoices")),
  shared("einvoice_references", "list", column("Invoice", "einvoices"), column("Original", "einvoices")),
  shared("contacts", undefined, column("Country", "countries")), shared("countries", undefined),
  own("Orders", column("Number"), column("Note"), column("Buyer", "contacts")), own("Sales", column("Number")),
  own("Goods", column("Order", "Orders"), column("Name")), own("Rates", column("Order", "Orders"), column("Name")),
];
const fields = ["einvoices.Number", "einvoice_lines[].einvoice_lines.Item"];
const lines = { collection_path: "einvoice_lines[]", table_name: "einvoice_lines", parent_link: "Invoice" };
const invoice = { root_table: "einvoices", lists: [lines] };
type Options = Partial<Parameters<typeof templatePlan>[0]>;
const plan = (options: Options) => templatePlan({ fields, profile: "rok_2026", tables, ...options });
const active = (values: Partial<InvoiceTemplateSummary>) => ({ inputTableName: "einvoices", boundFields: fields, fieldPaths: fields, existingTables: invoice, ...values }) as InvoiceTemplateSummary;
/** Picks an option the way the person does, by the texts on screen. */
function pick(options: Options, label: string, option: string) {
  const connection = plan(options).connections.find(item => item.label === label)!;
  const choices = { ...options.choices, [connection.key]: connection.options.find(item => item.label === option)!.value };
  return { ...options, choices };
}
const columns = (options: Options) => plan(options).reads?.fieldBindings.map(item => [item.field_path, item.column_name, item.source_column_name]);

test("a file for the shared invoices is ready to save in a year without any question", () => {
  const ready = plan({});
  assert.deepEqual([ready.root, ready.step, ready.open, ready.problem], ["einvoices", "attach", false, undefined]);
  assert.deepEqual(ready.reads, { existingTables: invoice, fieldBindings: [] });
  // Advanced shows where every name leads, and nothing is missing in it.
  assert.deepEqual(ready.connections.map(item => item.options.find(option => option.value === item.value)?.label),
    ["einvoices", "Number", "einvoice_lines", "Invoice", "Item"]);
});

test("only a list with several links to its parent asks for one, and the names still say the rest", () => {
  const options = { fields: [...fields, "refs[].einvoice_references.Number"] };
  const question = plan(options);
  assert.deepEqual([question.step, question.open, question.problem], [undefined, true, { kind: "missing", fields: ["einvoice_references → einvoices"] }]);
  assert.deepEqual(plan(pick(options, "einvoice_references → einvoices", "Original")).reads, { fieldBindings: [], existingTables: { ...invoice,
    lists: [lines, { collection_path: "refs[]", table_name: "einvoice_references", parent_link: "Original" }] } });
});

test("a list with an owner link to its parent attaches without asking and still lets the person switch links", () => {
  const ownedTables = tables.map(table => table.name === "einvoice_references" ? { ...table, ownerLink: "Invoice" } : table);
  const options = { fields: [...fields, "refs[].einvoice_references.Number"], tables: ownedTables };
  const ready = plan(options);
  assert.deepEqual([ready.step, ready.open, ready.problem], ["attach", false, undefined]);
  assert.deepEqual(ready.reads, { fieldBindings: [], existingTables: { ...invoice,
    lists: [lines, { collection_path: "refs[]", table_name: "einvoice_references", parent_link: "Invoice" }] } });
  const switched = plan(pick(options, "einvoice_references → einvoices", "Original"));
  assert.deepEqual([switched.step, switched.open, switched.reads], ["attach", false, { fieldBindings: [], existingTables: { ...invoice,
    lists: [lines, { collection_path: "refs[]", table_name: "einvoice_references", parent_link: "Original" }] } }]);
});

test("a new revision keeps its columns, and new fields keep the saved links", () => {
  assert.equal(plan({ active: active({}) }).step, "keep");
  // Nothing about its tables changes, so it does not matter that they can not be read now.
  assert.equal(plan({ active: active({}), tables: [] }).step, "keep");
  const added = plan({ fields: [...fields, "einvoices.Item"], active: active({}) });
  assert.deepEqual([added.step, added.open, added.reads], ["attach", false, { existingTables: invoice, fieldBindings: [] }]);
});

test("a picked column sends every connection, and an enabled template is attached again for it", () => {
  const orders = { fields: ["Orders.Number"] };
  const picked = pick(orders, "Orders.Number", "Note");
  assert.deepEqual([plan(picked).step, plan(picked).open], ["attach", true]);
  assert.deepEqual(columns(picked), [["Orders.Number", "Note", ""]]);
  const enabled = active({ inputTableName: "Orders", boundFields: orders.fields, existingTables: { root_table: "Orders", lists: [] } });
  assert.equal(plan({ ...orders, active: enabled }).step, "keep");
  assert.equal(plan({ ...picked, active: enabled }).step, "reattach");
  // Going back to the saved column is no change.
  assert.equal(plan({ ...pick(picked, "Orders.Number", "Number"), active: enabled }).step, "keep");
});

test("columns picked earlier stay with a new revision, also where a name would fit", () => {
  const mapped = active({ inputTableName: "Orders", boundFields: ["Orders.Number"], existingTables: { root_table: "Orders", lists: [] },
    customFields: [{ field_path: "Orders.Number", column_name: "Note", source_table_name: "", source_column_name: "" }] });
  assert.equal(plan({ fields: ["Orders.Number"], active: mapped }).step, "keep");
  const added = { fields: ["Orders.Number", "Orders.Buyer.Item"], active: mapped };
  assert.equal(plan(added).step, "attach");
  assert.deepEqual(columns(added), [["Orders.Number", "Note", ""], ["Orders.Buyer.Item", "Buyer", "Item"]]);
});

test("names of another design are guessed, shown and saved only with every column", () => {
  const options = { fields: ["invoice.number", "invoice.note", "rows[].name"], root: "Orders" };
  const guess = plan(options);
  assert.deepEqual([guess.step, guess.open, guess.problem], [undefined, true, { kind: "names", match: { kind: "unknown", path: "invoice.number" } }]);
  const first = pick(pick(options, "invoice.number", "Number"), "invoice.note", "Note");
  assert.deepEqual(plan(first).problem, { kind: "missing", fields: ["rows[]"] });
  const second = pick(pick(first, "rows[]", "Goods"), "rows[].name", "Name");
  assert.deepEqual([plan(second).step, plan(second).open], ["attach", true]);
  assert.deepEqual(plan(second).reads?.existingTables, { root_table: "Orders", lists: [{ collection_path: "rows[]", table_name: "Goods", parent_link: "Order" }] });
});

test("text that moved to another table waits for the person and then replaces the attachment", () => {
  const enabled = active({ inputTableName: "Orders", boundFields: ["Orders.Number"], existingTables: { root_table: "Orders", lists: [] } });
  const options = { fields: ["Sales.Number"], active: enabled };
  assert.deepEqual([plan(options).step, plan(options).problem?.kind], [undefined, "moved"]);
  const moved = plan(pick(options, "", "Sales"));
  assert.deepEqual([moved.step, moved.reads], ["reattach", { existingTables: { root_table: "Sales", lists: [] }, fieldBindings: [] }]);
  assert.equal(plan({ ...options, active: { ...enabled, profileLocal: true }, local: true }).problem?.kind, "moved");
});

test("a lost column is chosen again and the template is attached again", () => {
  const lost = active({ inputTableName: "Orders", boundFields: ["Orders.Note"], lostFields: ["Orders.Gone"], existingTables: { root_table: "Orders", lists: [] } });
  const options = { fields: ["Orders.Note", "Orders.Gone"], active: lost, unchanged: true };
  assert.deepEqual([plan(options).step, plan(options).open], [undefined, true]);
  const chosen = pick(options, "Orders.Gone", "Number");
  assert.equal(plan(chosen).step, "reattach");
  assert.deepEqual(columns(chosen), [["Orders.Note", "Note", ""], ["Orders.Gone", "Number", ""]]);
});

test("a name through several links connects only while every field follows its name", () => {
  const options = { fields: ["Orders.Number", "Orders.Buyer.Country.Item"] };
  assert.deepEqual(plan(options).reads?.fieldBindings, []);
  assert.equal(plan(options).open, false);
  const picked = pick(options, "Orders.Number", "Note");
  assert.deepEqual(plan(picked).problem, { kind: "far", fields: ["Orders.Buyer.Country.Item"] });
  assert.equal(plan(pick(picked, "Orders.Buyer.Country.Item", "Buyer → contacts.Item")).step, "attach");
});

test("a template of the profile offers only the links of its lists", () => {
  const options = { fields: ["Orders.Number", "rows[].Goods.Name"], local: true };
  assert.deepEqual(plan(options).connections.map(item => item.label), ["Goods → Orders"]);
  assert.equal(plan(options).step, "attach");
  assert.deepEqual(plan({ ...options, fields: ["Orders.Missing"] }).problem, { kind: "names", match: { kind: "unknown", path: "Orders.Missing" } });
  const saved = { root_table: "Orders", lists: [{ collection_path: "rows[]", table_name: "Goods", parent_link: "Order" }, { collection_path: "old[]", table_name: "Rates", parent_link: "Order" }] };
  const kept = plan({ ...options, unchanged: true, active: active({ profileLocal: true, inputTableName: "Orders", boundFields: options.fields, existingTables: saved }) });
  // Lists that the text no longer shows are not sent again.
  assert.deepEqual([kept.step, kept.reads?.existingTables], ["keep", { ...saved, lists: [saved.lists[0]] }]);
});

test("a template that created its tables connects only new fields and never moves", () => {
  const created = active({ existingTables: undefined, inputTableName: "Orders", boundFields: ["number"], generatedTables: { root_table: "Orders", lists: [] } });
  assert.equal(plan({ fields: ["number"], active: created }).step, "keep");
  const added = { fields: ["number", "note"], active: created };
  assert.deepEqual(plan(pick(added, "note", "Note")).reads, { existingTables: { root_table: "Orders", lists: [] },
    fieldBindings: [{ field_path: "note", collection_path: "", column_name: "Note", module_role: null, source_table_name: "", source_column_name: "" }] });
  assert.ok(plan(added).connections[0].fixed);
  assert.deepEqual(plan({ fields: ["number", "rows[].name"], active: created }).problem, { kind: "unsupported", fields: ["rows[].name"] });
});

test("a list without fields and a table nobody shared are named", () => {
  assert.deepEqual(plan({ collections: ["einvoice_lines[]", "empty[]"] }).problem, { kind: "names", match: { kind: "unknown", path: "empty[]" } });
  assert.deepEqual(plan({ tables: tables.map(table => ({ ...table, issued: undefined })) }).problem,
    { kind: "names", match: { kind: "shared", table: "einvoices", path: "einvoices.Number" } });
});
