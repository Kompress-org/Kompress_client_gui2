import assert from "node:assert/strict";
import test from "node:test";
import type { Column, Connection, Group, Pair, Table, Target, Value } from "../../api";
import { differences, type Section } from "./differences.ts";
import { keepKeys, resolveConnection } from "./resolve.ts";

const table = (name: string, id = "0"): Table => ({ id, name, global: false });
const column = (owner: Table, name: string, id = "0"): Column => ({ table: owner, id, name });
// A file leaves the table out where the place of the column implies it.
const bare = (name: string) => ({ id: "0", name }) as Column;
const source = (from: Column): Value => ({ kind: { Source: from } });
const fixed = (text: string): Value => ({ kind: { Fixed: { kind: { Text: text } } } });
const pair = (to: Column, value: Value): Pair => ({ column: to, value });
const row = (key: string, own: Table, patch: Partial<Target> = {}): Target => (
  { key, label: "", table: own, find: [], pairs: [], can_create: true, ...patch });
const part = (key: string, targets: Target[], patch: Partial<Group> = {}): Group => (
  { key, label: "", targets, main: targets[targets.length - 1].key, can_leave_out: false, ...patch });
const connection = (from: Table, groups: Group[], patch: Partial<Connection> = {}): Connection => (
  { profile: "year", name: "Issue", revision: "4", source: from, conditions: [], groups, year_dates: [], ...patch });

const [orders, lines, stock, cards, costs] = ["Orders", "Lines", "Stock", "Cards", "Costs"].map((name, i) => table(name, String(i + 1)));
const [code, price] = [column(orders, "Code", "11"), column(orders, "Price", "12")];
const [item, value, note] = ["Item", "Value", "Note"].map((name, i) => column(stock, name, String(31 + i)));
const each = column(lines, "Order", "21");
const known = [[orders, code, price], [stock, item, value, note]]
  .map(([ref, ...columns]) => ({ ref: ref as Table, fields: (columns as Column[]).map(column => ({ column })) }));

test("names of the file point at the tables and columns of this profile", () => {
  const file = connection(table("orders", "77"), [
    part("goods", [row("issue", table("Stock"), { pairs: [pair(bare("ITEM"), source(column(table("Orders"), "code", "99")))] })], { link_back: bare("Note") }),
  ], { conditions: [{ column: bare("Price"), values: ["1"] }] });
  const before = structuredClone(file);
  const { connection: found, missing } = resolveConnection(file, known);
  assert.deepEqual([found.source, found.conditions[0].column, found.groups[0].link_back], [orders, price, note]);
  assert.deepEqual(found.groups[0].targets[0].pairs, [pair(item, source(code))]);
  assert.deepEqual(missing, []);
  assert.deepEqual(file, before);
});

test("missing names are listed once, and what saving would create is left out", () => {
  const discount = source(column(table("Orders"), "Discount"));
  const file = connection(table("Orders"), [part("goods", [
    row("card", table("Cards"), { pairs: [pair(bare("Name"), discount)] }),
    row("issue", table("Stock"), { pairs: [pair(bare("Item"), discount)], remember: {
      table: table("Choices"), keys: [pair(bare("Code"), source(column(table("Orders"), "Code")))], row: bare("Item"), inputs: [],
    } }),
  ], { link_back: bare("Taken from") })]);
  const { connection: found, missing } = resolveConnection(file, known);
  const [card, issue] = found.groups[0].targets;
  assert.deepEqual(missing, ["Cards", "Orders · Discount", "Choices", "Stock · Taken from"]);
  assert.deepEqual(card.table, table("Cards"));
  assert.deepEqual(issue.pairs, [pair(item, source(column(orders, "Discount")))]);
  assert.deepEqual([issue.remember, found.groups[0].link_back], [null, null]);
});

test("a table shared by all profiles is not taken for an own table of the same name", () => {
  const file = connection({ ...table("Orders"), global: true }, [part("goods", [row("issue", table("Stock"))])]);
  assert.deepEqual(resolveConnection(file, known).missing, ["Orders"]);
});

test("a connection without a main row, a table or a value is refused", () => {
  const issue = row("issue", table("Stock"));
  for (const group of [
    part("goods", [issue], { main: "other" }),
    part("goods", [{ ...issue, table: null! }]),
    part("goods", [{ ...issue, pairs: [{ column: bare("Item"), value: null! }] }]),
    part("goods", [{ ...issue, pairs: [pair(bare("Item"), source(bare("Code")))] }]),
  ]) assert.throws(() => resolveConnection(connection(table("Orders"), [group]), known));
});

test("parts and rows that write the same table keep the saved keys, and links follow them", () => {
  const saved = connection(orders, [part("part1", [row("row1", cards), row("row2", stock)], { each })]);
  const link = pair(item, { kind: { Row: "card" } });
  const next = connection(orders, [part("goods", [row("card", cards), row("issue", stock, { pairs: [link] })], { each })]);
  const [group] = keepKeys(saved, next).groups;
  assert.deepEqual([group.key, group.main, group.targets.map(target => target.key)], ["part1", "row2", ["row1", "row2"]]);
  assert.deepEqual(group.targets[1].pairs[0].value, { kind: { Row: "row1" } });
});

test("a saved key that the import uses itself is not given to another part", () => {
  const saved = connection(orders, [part("part1", [row("row1", stock)], { each })]);
  const next = connection(orders, [part("part1", [row("row1", costs)]), part("part2", [row("row2", stock)], { each })]);
  assert.deepEqual(keepKeys(saved, next), next);
});

const issue = (pairs: Pair[]) => connection(orders, [part("goods", [row("issue", stock, { pairs })])]);
const summary = (sections: Section[]) => sections.map(({ group, target, changes }) => [group?.key, target?.key,
  ...changes.map(({ field, before, after }) => `${!before ? "added" : !after ? "removed" : "changed"} ${
    field === "pairs" ? (after ?? before).column.name : field}`)]);

test("added, removed and changed mappings are listed by their column", () => {
  const before = issue([pair(item, source(code)), pair(value, source(price)), pair(note, fixed("a"))]);
  const after = issue([pair(column(stock, "Code", "34"), source(code)), pair(note, fixed("b")), pair(value, source(price))]);
  const sections = differences(before, after);
  assert.deepEqual(summary(sections), [["goods", "issue", "added Code", "changed Note", "removed Item"]]);
  assert.deepEqual(sections[0].changes[1], { field: "pairs", before: pair(note, fixed("a")), after: pair(note, fixed("b")) });
});

test("defaults left out, renamed columns and the order of mappings are not differences", () => {
  const before = issue([pair(item, source(code)), pair(value, source(price))]);
  const after = issue([pair(value, source(price)), pair(item, { ...source({ ...code, name: "Number" }), only_when: [] })]);
  assert.deepEqual(differences(before, { ...after, follow: false, button: null }), []);
});

test("neighbouring columns past 2^53 are two columns, and a text with the digits of an ID is none", () => {
  const [a, b] = ["9007199254740992", "9007199254740993"].map(id => column(stock, "Item", id));
  assert.deepEqual(summary(differences(issue([pair(a, source(code))]), issue([pair(b, source(code))]))), [["goods", "issue", "added Item", "removed Item"]]);
  const digits = (text: string) => issue([pair(item, { kind: { Source: column(orders, "Code", text) } })]);
  assert.deepEqual(summary(differences(digits("9007199254740992"), digits("9007199254740993"))), [["goods", "issue", "changed Item"]]);
});

test("names that are not in this profile are compared by name, never as the same missing ID", () => {
  const before = issue([pair(column(stock, "Shelf"), source(code))]);
  assert.deepEqual(summary(differences(before, issue([pair(column(stock, "Place"), source(code))]))), [["goods", "issue", "added Place", "removed Shelf"]]);
  assert.deepEqual(differences(before, structuredClone(before)), []);
});

test("a fixed no or an empty text differs from a value that is not set", () => {
  const unset = issue([pair(note, { kind: { Fixed: { kind: null } } })]);
  for (const set of [fixed(""), { kind: { Fixed: { kind: { Boolean: false } } } }]) {
    assert.deepEqual(summary(differences(unset, issue([pair(note, set)]))), [["goods", "issue", "changed Note"]]);
  }
});

test("whole parts, rows, settings and the order of rows are compared", () => {
  const [card, out] = [row("card", cards), row("issue", stock)];
  const before = connection(orders, [part("goods", [card, out]), part("costs", [row("cost", stock)])]);
  const after = connection(orders, [part("goods", [out, card], { main: "issue", can_leave_out: true }), part("fees", [row("fee", cards)])],
    { conditions: [{ column: code, values: ["380"] }], follow: true });
  assert.deepEqual(summary(differences(before, after)), [
    [undefined, undefined, "added conditions", "added follow"],
    ["goods", undefined, "added can_leave_out", "changed order"],
    ["fees", undefined, "added main"], ["fees", "fee", "added table", "added can_create"],
    ["costs", undefined, "removed main"], ["costs", "cost", "removed table", "removed can_create"],
  ]);
});

test("two rules for the same columns are told apart", () => {
  const find = (...texts: string[]) => connection(orders, [part("goods", [row("issue", stock, {
    find: texts.map(text => ({ pairs: [pair(item, fixed(text))], only_when: [] })) })])]);
  assert.deepEqual(summary(differences(find("a"), find("a", "b"))), [["goods", "issue", "added find"]]);
});
