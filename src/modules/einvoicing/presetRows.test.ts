import assert from "node:assert/strict";
import test from "node:test";
import * as presets from "./presets.ts";
import { presetBlueprint, parentLinks, selectedRows, suggestRows, type PresetTable } from "./presets.ts";

const parent: PresetTable = { name: "Zákazky", columns: [
  { name: "IČO", field_type: "text", linked_value: { link_column: "Klient" } },
  { name: "Číslo objednávky", field_type: "text" },
] };
const rows: PresetTable = { name: "Tovar", columns: [
  { name: "Zákazka", field_type: "link(Zákazky)", link_target: parent.name },
  ...["Názov", "MJ", "Kategória DPH"].map(name => ({ name, field_type: "text" })),
  { name: "Číslo", field_type: "int" },
  ...["PMJ", "DPH %"].map(name => ({ name, field_type: "numeric" })),
  ...["JPC", "PC"].map(name => ({ name, field_type: "money", currency: "EUR" })),
] };

test("suggestions use the actual table and aliases, preserve lookup fields and omit optional roles", () => {
  const selection = selectedRows(suggestRows(rows, [parent, rows]));
  assert.equal(selection?.parent_link, "Zákazka");
  assert.deepEqual(selection?.lines.map(c => c.column), ["Číslo", "Názov", "PMJ", "MJ", "JPC", "PC", "DPH %", "Kategória DPH"]);
  assert.deepEqual(selection?.buyer, [{ role: 6, link_column: "", column: "IČO" }, { role: 10, link_column: "", column: "Číslo objednávky" }]);
});

test("incompatible currency, ambiguous names and missing required roles need a choice", () => {
  for (const columns of [
    rows.columns.map(c => c.name === "PC" ? { ...c, currency: "USD" } : c),
    [...rows.columns, { name: "Item", field_type: "text" }],
    rows.columns.filter(c => c.name !== "DPH %"),
  ]) {
    assert.equal(selectedRows(suggestRows({ ...rows, columns }, [parent])), undefined);
  }
});

test("a table without a line number, unit code and VAT category can be used", () => {
  const columns = rows.columns.filter(c => !["Číslo", "Kategória DPH"].includes(c.name));
  const selection = selectedRows(suggestRows({ ...rows, columns }, [parent]));
  assert.deepEqual(selection?.lines.map(c => c.column), ["Názov", "PMJ", "MJ", "JPC", "PC", "DPH %"]);
});

test("changing the parent link replaces buyer suggestions and ignores projected links", () => {
  const other = { name: "Orders", columns: [{ name: "City", field_type: "text" }] };
  const link = { name: "Order", link_target: other.name, field_type: "link(Orders)" };
  const table = { ...rows, columns: [...rows.columns, link, { ...link, name: "Lookup", linked_value: {} }] };
  const tables = [parent, other, table];
  assert.equal(parentLinks(table, tables).length, 2);
  assert.equal(selectedRows(suggestRows(table, tables)), undefined);
  assert.deepEqual(selectedRows(suggestRows(table, tables, "Order"))?.buyer, [{ role: 3, link_column: "", column: "City" }]);
});


test("the compiler version is pinned on both designs and the mapping remains unchanged", async () => {
  const designs = [{ name: "invoice" }, { name: "credit note" }];
  const profile = { documents_typst: { templates: designs }, xml_mappings: [{ table: "Tovar" }] };
  const preset = { name: "sk-efaktura-peppol-bis3", description: "", blueprint_json: JSON.stringify({ profile }) };
  const prepared = await presetBlueprint(preset, async () => "typst-test");
  assert.deepEqual(JSON.parse(prepared).profile, {
    ...profile, documents_typst: { templates: designs.map(d => ({ ...d, renderer_version: "typst-test" })) },
  });
});

test("parent columns win, then the best matching linked table, with all sources available", () => {
  const people = { name: "People", columns: [{ name: "Mesto", field_type: "text" }] };
  const clients = { name: "Clients", columns: ["Firma", "Mesto", "IČO", "DIČ"].map(name => ({ name, field_type: "text" })) };
  const order = { ...parent, columns: [...parent.columns,
    { name: "Kontakt", field_type: "link(People)", link_target: "People" },
    { name: "Klient", field_type: "link(Clients)", link_target: "Clients" },
  ] };
  const tables = [order, people, clients, rows];
  assert.deepEqual(selectedRows(suggestRows(rows, tables))?.buyer, [
    { role: 1, column: "Firma", link_column: "Klient" },
    { role: 3, column: "Mesto", link_column: "Klient" },
    { role: 6, column: "IČO", link_column: "" },
    { role: 7, column: "DIČ", link_column: "Klient" },
    { role: 10, column: "Číslo objednávky", link_column: "" },
  ]);
  const labels = presets.buyerChoices(order, tables).map(c => c.name);
  assert.ok(labels.includes("Klient → IČO") && labels.includes("Kontakt → Mesto"));
});

test("category creation skips occupied names regardless of type or case", () => {
  const columns = ["Kategória DPH", "KATEGÓRIA DPH 2"].map(name => ({ name, field_type: "numeric" }));
  assert.equal(presets.categoryName(columns, "Kategória DPH"), "Kategória DPH 3");
});

test("missing fields include the table, parent link and required roles only", () => {
  assert.deepEqual(presets.missingFields(undefined), ["einvoicing-preset-table"]);
  const table = { ...rows, columns: rows.columns.filter(c => !["JPC", "PC", "Kategória DPH"].includes(c.name)) };
  assert.deepEqual(presets.missingFields(suggestRows(table, [])), [
    "einvoicing-preset-link", "inbox-unit-price", "einvoicing-preset-amount",
  ]);
  assert.equal(presets.lineChoices(table, presets.LineRole.Amount).length, 0);
});

test("only incompatible document modules prevent setup", () => {
  const typst = "sk-efaktura-peppol-bis3";
  assert.equal(presets.conflictingRenderer(typst, ["documents_text"]), "Text (TXT)");
  assert.equal(presets.conflictingRenderer(typst + "-text", ["documents_typst"]), "Typst (PDF)");
  assert.equal(presets.conflictingRenderer(typst, ["documents_typst"]), undefined);
  assert.equal(presets.conflictingRenderer(typst, []), undefined);
});

test("blocked setup explains just the conflicts with readable table names", () => {
  assert.equal(presets.presetConflicts([
    { action: "enable", resource: "profile/A/module/xml", detail: "enable" },
    { action: "conflict", resource: "profile/A/Orders", detail: "Column missing" },
    { action: "conflict", resource: "Design", detail: "Already installed" },
  ], { tables: [{ name: "Orders" }] }, "A"), "Orders · Column missing\nDesign · Already installed");
});
