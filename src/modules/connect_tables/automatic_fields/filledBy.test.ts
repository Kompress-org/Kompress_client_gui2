import assert from "node:assert/strict";
import test from "node:test";
import type { Connection, Target } from "../api";
import { filledBy } from "./filledBy.ts";

const table = (id: string, name: string) => ({ id, name, global: false });
const orders = table("1", "Zakazka"), goods = table("2", "Tovar"), issues = table("3", "Vydaj"), entries = table("4", "Fakturacia");
const target = (to: typeof orders, links: string[], can_create = true): Target => ({ key: to.name, label: "", table: to, find: [], can_create,
  pairs: links.map((name, id) => ({ column: { table: to, id: String(id), name }, value: { kind: { ThisRecord: {} } } })) });
const connection = (name: string, source: typeof orders, targets: Target[], follow = true): Connection => ({ profile: "Year", name, revision: "1", source,
  conditions: [], year_dates: [], follow, groups: [{ key: "main", label: "", main: "main", can_leave_out: false, targets }] });
const state = connection("State from dates", orders, [target(entries, ["Zakazka", "Datum"])]);
const issue = connection("Goods issue", goods, [target(issues, ["Zakazka", "Karta"])]);

test("a counter is automatic when a following connection makes its rows, also from another table", () => {
  assert.deepEqual(filledBy([state, issue], { table: "Fakturacia", column: "Zakazka" }), ["State from dates"]);
  assert.deepEqual(filledBy([state, issue], { table: "Vydaj", column: "Zakazka" }), ["Goods issue"]);
  assert.deepEqual(filledBy([issue, issue], { table: "Vydaj", column: "Zakazka" }), ["Goods issue"]);
});

test("rows a person adds are not automatic", () => {
  assert.deepEqual(filledBy([state, issue], { table: "Tovar", column: "C.Zakazky" }), []);
  // The rows are made, but nothing fills in this link.
  assert.deepEqual(filledBy([issue], { table: "Vydaj", column: "Prijem" }), []);
  // Only changed when it exists already.
  assert.deepEqual(filledBy([connection("Invoice", orders, [target(entries, ["Zakazka"], false)])], { table: "Fakturacia", column: "Zakazka" }), []);
  // A person approves every row of this one.
  assert.deepEqual(filledBy([connection("Receipt", orders, [target(issues, ["Zakazka"])], false)], { table: "Vydaj", column: "Zakazka" }), []);
  assert.deepEqual(filledBy([], { table: "Vydaj", column: "Zakazka" }), []);
});
