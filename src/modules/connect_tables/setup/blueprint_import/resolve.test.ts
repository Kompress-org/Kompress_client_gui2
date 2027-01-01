import assert from "node:assert/strict";
import test from "node:test";
import type { Column } from "../../api";
import { column, connection, pair, part, row, source, table } from "./fixtures.ts";
import { IncompleteConnection } from "./references.ts";
import { missingReferences, resolveConnection, usedTables, type KnownTable } from "./resolve.ts";

const orders = table("Orders", 1);
const stock = table("Stock", 2);
const known: KnownTable[] = [
  { ref: orders, columns: [column(orders, "Code", 11), column(orders, "Price", 12)] },
  { ref: stock, columns: [column(stock, "Item", 21), column(stock, "Order", 22)] },
];
// A file leaves the table out where the place of the column implies it.
const bare = (name: string) => ({ id: 0, name }) as Column;

test("names of the file point at the tables and columns of this profile", () => {
  const file = connection(table("orders", 77), [
    part("goods", [row("issue", table("Stock"), { pairs: [pair(bare("ITEM"), source(column(table("Orders"), "code", 99)))] })], { link_back: bare("Order") }),
  ], { conditions: [{ column: bare("Price"), values: ["1"] }] });
  const before = structuredClone(file);
  const { connection: found, leftOut } = resolveConnection(file, known);
  assert.deepEqual(found.source, orders);
  assert.deepEqual(found.conditions[0].column, column(orders, "Price", 12));
  assert.deepEqual(found.groups[0].targets[0].pairs[0], pair(column(stock, "Item", 21), source(column(orders, "Code", 11))));
  assert.deepEqual(found.groups[0].link_back, column(stock, "Order", 22));
  assert.deepEqual([leftOut, missingReferences(found)], [[], []]);
  assert.deepEqual(file, before);
});

test("missing tables and columns keep their names and are listed once", () => {
  const cards = table("Cards");
  const file = connection(table("Orders"), [part("goods", [
    row("card", cards, { pairs: [pair(column(cards, "Name"), source(column(table("Orders"), "Discount")))] }),
    row("issue", table("Stock"), { pairs: [pair(bare("Item"), source(column(table("Orders"), "Discount")))] }),
  ])]);
  const { connection: found } = resolveConnection(file, known);
  assert.deepEqual(found.groups[0].targets[0].table, cards);
  assert.deepEqual(found.groups[0].targets[1].pairs[0].value, source(column(orders, "Discount")));
  assert.deepEqual(missingReferences(found), ["Cards", "Orders · Discount"]);
  assert.deepEqual(usedTables(file).map(item => item.name), ["Orders", "Cards", "Stock"]);
});

test("a table shared by all profiles is not taken for an own table of the same name", () => {
  const file = connection({ ...table("Orders"), global: true }, [part("goods", [row("issue", table("Stock"))])]);
  assert.deepEqual(missingReferences(resolveConnection(file, known).connection), ["Orders"]);
});

test("what saving would create is left out and named", () => {
  const memory = table("Choices");
  const file = connection(table("Orders"), [part("goods", [row("issue", table("Stock"), {
    remember: { table: memory, keys: [pair(bare("Code"), source(column(table("Orders"), "Code")))], row: bare("Item"), inputs: [] },
  })], { link_back: bare("Taken from") })]);
  const { connection: found, leftOut } = resolveConnection(file, known);
  assert.equal(found.groups[0].link_back, null);
  assert.equal(found.groups[0].targets[0].remember, null);
  assert.deepEqual(leftOut, ["Stock · Taken from", "Choices"]);
  assert.deepEqual(missingReferences(found), []);
});

test("a connection without a table, a main row or distinct keys is refused", () => {
  const issue = row("issue", table("Stock"));
  for (const groups of [
    [part("goods", [issue], { main: "other" })],
    [part("goods", [issue]), part("goods", [row("card", table("Stock"))])],
    [part("goods", [issue]), part("costs", [issue])],
    [part("goods", [{ ...issue, table: null! }])],
    [part("goods", [row("issue", table("Stock"), { pairs: [{ column: bare("Item"), value: null! }] })])],
    [part("goods", [row("issue", table("Stock"), { pairs: [pair(bare("Item"), source(bare("Code")))] })])],
  ]) assert.throws(() => resolveConnection(connection(table("Orders"), groups), known), IncompleteConnection);
});
