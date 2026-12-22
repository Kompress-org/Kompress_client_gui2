import assert from "node:assert/strict";
import test from "node:test";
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
  assert.deepEqual(selection?.buyer, [{ role: 6, column: "IČO" }, { role: 10, column: "Číslo objednávky" }]);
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
  assert.deepEqual(selectedRows(suggestRows(table, tables, "Order"))?.buyer, [{ role: 3, column: "City" }]);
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
