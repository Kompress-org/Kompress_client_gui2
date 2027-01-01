import assert from "node:assert/strict";
import test from "node:test";
import { column, connection, pair, part, row, table } from "./fixtures.ts";
import { keepKeys } from "./keys.ts";

const [orders, lines, stock, cards, costs] = ["Orders", "Lines", "Stock", "Cards", "Costs"].map((name, i) => table(name, i + 1));
const each = column(lines, "Order", 21);

test("parts and rows that write the same table keep the saved keys, and links follow them", () => {
  const saved = connection(orders, [part("part1", [row("row1", cards), row("row2", stock)], { each })]);
  const link = pair(column(stock, "Card", 31), { kind: { Row: "card" } });
  const next = connection(orders, [part("goods", [row("card", cards), row("issue", stock, { pairs: [link] })], { each })]);
  const [group] = keepKeys(saved, next).groups;
  assert.deepEqual([group.key, group.main, group.targets.map(target => target.key)], ["part1", "row2", ["row1", "row2"]]);
  assert.deepEqual(group.targets[1].pairs[0].value, { kind: { Row: "row1" } });
  assert.deepEqual(next.groups[0].targets[1].pairs[0].value, { kind: { Row: "card" } });
});

test("a new part never takes over the key of a saved one", () => {
  const saved = connection(orders, [part("part1", [row("row1", stock)], { each })]);
  const next = connection(orders, [part("part1", [row("row1", costs)]), part("part2", [row("row2", stock)], { each })]);
  const { groups } = keepKeys(saved, next);
  assert.deepEqual(groups.map(group => [group.key, group.main, group.targets[0].table.name]),
    [["part3", "row3", "Costs"], ["part1", "row1", "Stock"]]);
});
