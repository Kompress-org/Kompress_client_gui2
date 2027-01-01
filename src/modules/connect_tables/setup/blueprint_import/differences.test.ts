import assert from "node:assert/strict";
import test from "node:test";
import type { Pair, Value } from "../../api";
import { differences, kindOf, sameConnection, type Section } from "./differences.ts";
import { column, connection, pair, part, row, source, table } from "./fixtures.ts";

const [orders, stock, cards] = ["Orders", "Stock", "Cards"].map((name, i) => table(name, i + 1));
const [code, price] = [column(orders, "Code", 11), column(orders, "Price", 12)];
const [item, value, note] = ["Item", "Value", "Note"].map((name, i) => column(stock, name, 21 + i));
const fixed = (text: string): Value => ({ kind: { Fixed: { kind: { Text: text } } } });
const issue = (pairs: Pair[]) => connection(orders, [part("goods", [row("issue", stock, { pairs })])]);

const summary = (sections: Section[]) => sections.map(({ group, target, changes }) => [group?.key, target?.key,
  ...changes.map(change => {
    const setting = (change.after ?? change.before)!;
    return `${kindOf(change)} ${"pair" in setting ? setting.pair.column.name : setting.type}`;
  })]);

test("added, removed and changed mappings are listed by their column", () => {
  const before = issue([pair(item, source(code)), pair(value, source(price)), pair(note, fixed("a"))]);
  const after = issue([pair(column(stock, "Code", 24), source(code)), pair(note, fixed("b")), pair(value, source(price))]);
  const sections = differences(before, after);
  assert.deepEqual(summary(sections), [["goods", "issue", "added Code", "changed Note", "removed Item"]]);
  assert.deepEqual(sections[0].changes[1], {
    before: { type: "mapping", pair: pair(note, fixed("a")) }, after: { type: "mapping", pair: pair(note, fixed("b")) },
  });
});

test("defaults left out, renamed columns and the order of mappings are not differences", () => {
  const before = issue([pair(item, source(code)), pair(value, source(price))]);
  const after = issue([pair(item, { ...source({ ...code, name: "Number" }), only_when: [] }), pair(value, source(price))]);
  assert.equal(sameConnection(before, { ...after, follow: false, button: null }), true);
  after.groups[0].targets[0].pairs.reverse();
  assert.deepEqual(differences(before, after), []);
  assert.equal(sameConnection(before, after), false);
});

test("a fixed no or an empty text differs from a value that is not set", () => {
  const no: Value = { kind: { Fixed: { kind: { Boolean: false } } } };
  const unset: Value = { kind: { Fixed: { kind: null } } };
  assert.deepEqual(summary(differences(issue([pair(note, unset)]), issue([pair(note, no)]))), [["goods", "issue", "changed Note"]]);
  assert.equal(sameConnection(issue([pair(note, unset)]), issue([pair(note, fixed(""))])), false);
});

test("whole parts, rows, settings and the order of rows are compared", () => {
  const [card, out] = [row("card", cards), row("issue", stock)];
  const before = connection(orders, [part("goods", [card, out]), part("costs", [row("cost", stock)])]);
  const after = connection(orders, [part("goods", [out, card], { main: "issue", can_leave_out: true }), part("fees", [row("fee", cards)])],
    { conditions: [{ column: code, values: ["380"] }], follow: true });
  assert.deepEqual(summary(differences(before, after)), [
    [undefined, undefined, "added condition", "added follow"],
    ["goods", undefined, "added leave-out", "changed order"],
    ["fees", undefined, "added path"], ["fees", "fee", "added table", "added create"],
    ["costs", undefined, "removed path"], ["costs", "cost", "removed table", "removed create"],
  ]);
});

test("two rules for the same columns are told apart", () => {
  const rule = (text: string) => ({ pairs: [pair(item, fixed(text))], only_when: [] });
  const find = (...texts: string[]) => connection(orders, [part("goods", [row("issue", stock, { find: texts.map(rule) })])]);
  assert.deepEqual(summary(differences(find("a"), find("a", "b"))), [["goods", "issue", "added find"]]);
});
