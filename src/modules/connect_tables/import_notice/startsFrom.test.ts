import assert from "node:assert/strict";
import test from "node:test";
import type { Connection, Group } from "../api";
import { skipped, startsFrom } from "./startsFrom.ts";

const table = (id: string, name: string, global = false) => ({ id, name, global });
const orders = table("1", "Orders"), goods = table("2", "Goods"), parts = table("3", "Parts"), rates = table("4", "Rates"), decisions = table("5", "Decisions");
const link = (from: typeof orders) => ({ table: from, id: from.id, name: "Link" });
const group: Group = { key: "main", label: "", main: "main", can_leave_out: false,
  targets: [{ key: "main", label: "", table: decisions, find: [], can_create: true, pairs: [] }] };
const connection: Connection = { profile: "Year", name: "State from dates", revision: "1", source: orders, conditions: [], year_dates: [],
  follow: true, groups: [group, { ...group, each: link(parts), through: [link(goods)] }, { ...group, each: link(rates), each_of: link(orders) }] };

test("an import skips a connection for its source and the rows below it, never for the tables it writes", () => {
  for (const { name } of [orders, goods, parts]) assert.equal(startsFrom(connection, name, false), true, name);
  for (const { name } of [decisions, rates]) assert.equal(startsFrom(connection, name, false), false, name);
  assert.equal(startsFrom(connection, orders.name, true), false);
  assert.equal(startsFrom({ ...connection, source: table("1", "Orders", true) }, orders.name, true), true);
  assert.equal(startsFrom({ ...connection, follow: false }, orders.name, false), false);
});

test("remaining quantities follow either input table and imports skip neither side", () => {
  const target = { ...group.targets[0], pairs: [{ column: link(decisions), value: { kind: { Remaining: {
    amount: link(goods), owner: link(goods), item: link(goods), via: link(parts), used_item: link(parts), used_amount: link(parts),
  } } } }] };
  const rule = { ...connection, source: goods, name: "Balance", groups: [{ ...group, targets: [target] }] };
  for (const { name } of [goods, parts]) {
    assert.equal(startsFrom(rule, name, false), true);
    assert.equal(startsFrom(rule, name, true), false);
    assert.deepEqual(skipped([{ connections: [rule, connection] }], name, false), { names: connection.name, hidden: false });
  }
  assert.equal(startsFrom(rule, decisions.name, false), false);
});

test("steps the person may not see are reported without a name, and only for the table they start from", () => {
  const lists = [{ connections: [connection, connection], hidden_starts: [goods] }, { connections: [], hidden_starts: [] }];
  assert.deepEqual(skipped(lists, orders.name, false), { names: "State from dates", hidden: false });
  assert.deepEqual(skipped(lists, goods.name, false), { names: "State from dates", hidden: true });
  assert.deepEqual(skipped([{ connections: [], hidden_starts: [goods] }], goods.name, false), { names: "", hidden: true });
  assert.equal(skipped(lists, goods.name, true).hidden, false);
  assert.deepEqual(skipped([{ connections: [] }], goods.name, false), { names: "", hidden: false });
});
