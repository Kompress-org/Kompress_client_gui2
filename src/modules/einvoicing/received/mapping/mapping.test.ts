import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../../shared/test/loadSource.ts";
import type { MappedTable } from "./api";
import { assign, changes, destinations, move, removedCalculation, rowsOf } from "./state.ts";

const { MappingEditor } = loadSource("modules/einvoicing/received/mapping/MappingEditor") as typeof import("./MappingEditor");
const target = { profile_name: "global", channel: "One", document: "7", year: "2026" };
const id = { table: "Orders", link_column: "Bill", revision: "9007199254740993" };
const table: MappedTable = {
  ...id, kind: 1, connection: "Incoming", form_only: false,
  columns: [
    { column: "Price", value: "total", required: false, fitting: ["total", "tax"] },
    { column: "Date", value: "issued", required: true, fitting: ["issued"] },
    { column: "Cost", value: "", required: false, fitting: ["total"] },
    { column: "Day", value: "", required: false, fitting: ["issued"] },
  ],
  values: [
    { key: "total", label: "Total", kind: 1, calculated: true, example: { kind: { Money: { amount: "12.50", currency: "EUR" } } }, example_display: "" },
    { key: "tax", label: "Tax", kind: 1, calculated: false, example: null, example_display: "" },
    { key: "issued", label: "Issued", kind: 1, calculated: false, example: { kind: { Temporal: "2026-03-26" } }, example_display: "" },
  ],
};
const rows = rowsOf(table);
const [price, date, cost, day] = table.columns;

test("moving a value sends only the old and new columns with their revision", () => {
  assert.deepEqual(destinations(table, rows, price), [price, cost]);
  const moved = move(rows, price, cost);
  assert.deepEqual(changes([table], [moved]), [{ ...id, column: "Price", value: "" }, { ...id, column: "Cost", value: "total" }]);
  assert.equal(removedCalculation(table, rows, moved), undefined);
  assert.deepEqual(changes([table], [move(moved, moved[0], price)]), []);
});

test("removing a value clears its column and warns only about the last use of a calculation", () => {
  const cleared = assign(rows, price, "");
  assert.deepEqual(changes([table], [cleared]), [{ ...id, column: "Price", value: "" }]);
  assert.equal(removedCalculation(table, rows, cleared)?.key, "total");
  const twice = assign(rows, cost, "total");
  assert.equal(removedCalculation(table, twice, assign(twice, price, "")), undefined);
});

test("replacing a value changes only its own link to the invoice", () => {
  const other = { ...table, link_column: "Other", revision: "8" };
  const replaced = assign(rows, price, "tax");
  assert.deepEqual(changes([other, table], [rowsOf(other), replaced]), [{ ...id, column: "Price", value: "tax" }]);
  assert.equal(removedCalculation(table, rows, replaced)?.key, "total");
});

test("a required column cannot be emptied by removing or moving its value", () => {
  assert.deepEqual(destinations(table, rows, date), [date]);
  assert.deepEqual(assign(rows, date, ""), rows);
  assert.deepEqual(move(rows, date, day), rows);
});

test("a read only person sees the examples without a save button", () => {
  const render = (manage: boolean, can_save: boolean) => renderToStaticMarkup(createElement(MappingEditor, {
    initial: { tables: [table], can_save, example_number: "INV-7" }, target, manage,
  }));
  for (const html of [render(false, true), render(true, false)]) {
    assert.ok(html.includes("INV-7") && html.includes("12.50 EUR") && html.includes("26-03-2026"));
    assert.doesNotMatch(html, /<button/);
  }
  assert.match(render(true, true), />Save<\/button>/);
});
