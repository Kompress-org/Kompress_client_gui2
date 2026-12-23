import assert from "node:assert/strict";
import test from "node:test";
import { matchTable, tableGroup, tableRows, type FinderEntry, type FinderTable, type TableGroup } from "./tableGroups.ts";

const translate = (key: string) => key === "table-group-other" ? "Other" : key;

function table(
  name: string, group: FinderEntry["table"]["group"] = null, links: string[] = [], columns: string[] = [],
): FinderTable<FinderEntry> {
  const source = { name, group, depends_on: links.map((table_name) => ({ table_name, column_name: "link" })) };
  return { entry: { name, profile: "firma", table: source }, group: tableGroup(source, translate, "sk"), columns };
}

const einvoicing = { Module: { id: "einvoicing", title: "E-invoicing", translations: { sk: "eFaktúra", cs: "E-faktura" } } };
const invoice = { TemplateRootTable: "Faktura" };
const tables = [
  table("tovar"),
  table("attachments", einvoicing, ["inbox_invoices"]),
  table("inbox_invoices", einvoicing),
  table("Faktura_dph", invoice, ["Faktura"]),
  table("Faktura", invoice, ["adresar"]),
  table("adresar"),
];

function outline(rows: ReturnType<typeof tableRows>): string[] {
  return rows.map((row) => row.kind === "group" ? `${row.open ? "-" : "+"} ${row.group.label} (${row.count})` : row.table.entry.name);
}

const closed = () => false;
const open = () => true;

test("tables are listed by group with the main table first and ungrouped tables last", () => {
  assert.deepEqual(outline(tableRows(tables, "", open)), [
    "- Faktura (2)", "Faktura", "Faktura_dph",
    "- eFaktúra (2)", "inbox_invoices", "attachments",
    "- Other (2)", "adresar", "tovar",
  ]);
});

test("a closed group shows only its heading", () => {
  assert.deepEqual(outline(tableRows(tables, "", (group) => group.kind === "other")), [
    "+ Faktura (2)", "+ eFaktúra (2)", "- Other (2)", "adresar", "tovar",
  ]);
});

test("a search opens the groups it finds tables in and ignores accents and case", () => {
  assert.deepEqual(outline(tableRows(tables, "ATTÁCH", closed)), ["- eFaktúra (1)", "attachments"]);
});

test("searching for a group lists its tables after the tables with that name", () => {
  assert.deepEqual(outline(tableRows(tables, "faktura", closed)), [
    "- Faktura (2)", "Faktura", "Faktura_dph", "- eFaktúra (2)", "inbox_invoices", "attachments",
  ]);
  assert.deepEqual(outline(tableRows(tables, "faktura dph", closed)), ["- Faktura (1)", "Faktura_dph"]);
});

test("a table is found by a column, after the tables found by name", () => {
  const partners = table("partneri", null, [], ["Názov", "IČO"]);
  assert.deepEqual(matchTable(partners, "ico"), { rank: 2, column: "IČO" });
  assert.deepEqual(matchTable(partners, "partneri ico"), { rank: 2, column: "IČO" });
  assert.equal(matchTable(partners, "ic"), null);
  assert.deepEqual(outline(tableRows([partners, table("zoznam_ico")], "ico", closed)), ["zoznam_ico", "partneri"]);
});

test("the heading for ungrouped tables is not something to search for", () => {
  assert.equal(matchTable(table("tovar"), "other"), null);
});

test("a workspace without groups is a plain list without headings", () => {
  assert.deepEqual(outline(tableRows([table("tovar"), table("adresar")], "", closed)), ["adresar", "tovar"]);
});

test("pinned tables keep their order on top and stay in their own group", () => {
  const pinned: TableGroup = { kind: "pinned", key: "pinned", label: "Pinned" };
  const rows = tableRows([{ ...tables[0], group: pinned }, { ...tables[4], group: pinned }, ...tables], "", (group) => group.kind === "pinned");
  assert.deepEqual(outline(rows), [
    "- Pinned (2)", "tovar", "Faktura", "+ Faktura (2)", "+ eFaktúra (2)", "+ Other (2)",
  ]);
  assert.equal(new Set(rows.map((row) => row.key)).size, rows.length);
});

test("a module's group has the title the server sent for the language", () => {
  const label = (language: string) => tableGroup({ group: einvoicing }, translate, language).label;
  assert.equal(label("cs"), "E-faktura");
  assert.equal(label("en"), "E-invoicing");
});
