import assert from "node:assert/strict";
import test from "node:test";
import type { Connection, Group, Pair, Table, Target, Value } from "../api";
import {
  asSource, changeSource, configuredMatch, connectionForSave, directFollow, earlierRows, emptyPair, fixedPair, hasRemaining, mapQuestions, matchByName, memoryTable, named, pickSource, questions, sameSource, sourceSections,
  changeRemaining, usageColumns, usageLinks,
} from "./editing.ts";

const record: Table = { name: "Original", global: true, id: 1 };
const lines: Table = { name: "Lines", global: true, id: 2 };
const own: Table = { name: "List", global: false, id: 3 };
const via = named(lines, "Original");
test("removing a match rule protects configured pairs and conditions but skips blank rows", () => {
  const blank = [emptyPair(own), fixedPair(own)];
  assert.equal(configuredMatch({ pairs: blank, only_when: [] }), false);
  assert.equal(configuredMatch({ pairs: blank, only_when: [{ column: via, values: ["x"] }] }), true);
  assert.equal(configuredMatch({ pairs: [{ ...blank[0], column: via }], only_when: [] }), true);
});
const pair = (value: Value, name = ""): Pair => ({ value, column: named(own, name) });
const row = (key: string): Target => ({ key, label: key, table: own, pairs: [], find: [], can_create: true });
const group = (key: string, targets: Target[]): Group => ({
  key, label: key, targets, main: targets[targets.length - 1].key, can_leave_out: false,
});

test("matching keeps manual choices, prefers exact names, and leaves competing guesses blank", () => {
  const sources = ["Seller Name", "Seller DIČ", "Seller address", "Buyer address", "Name", "Code"];
  const pairs = sources.map(name => pair(pickSource({ column: named(record, name) })));
  pairs.push(pair({ kind: { Fixed: { kind: { Text: "manual" } } } }, "Code"));
  const matched = matchByName(pairs, ["Name", "DIC", "Address", "Code"].map(name => named(own, name)));
  assert.deepEqual(matched.map(item => item.column.name), ["", "DIC", "", "", "Name", "", "Code"]);
  assert.equal(pairs[1].column.name, "");
});

test("child columns retain the link they came through and can be matched by name", () => {
  const column = named(lines, "Seller account");
  const child = pickSource({ column, via });
  assert.equal(sameSource(asSource(child)!, { column, via: named(lines, "Other") }), false);
  assert.equal(sameSource(asSource(child)!, { column }), false);
  const [matched] = matchByName([pair(child)], [named(own, "Account")]);
  assert.equal(matched.column.name, "Account");
  assert.deepEqual(matched.value, { kind: { Child: { column, via, find: [] } } });
});

test("nested sources offer each actual parent in order and keep unrelated child lookups separate", () => {
  const parts = { name: "Parts", global: true, id: 4 };
  const properties = { name: "Properties", global: true, id: 5 };
  const discounts = { name: "Discounts", global: true, id: 6 };
  const path = { each: named(properties, "Part"), through: [named(parts, "Line"), via] };
  const colour = named(properties, "Colour");
  const part = named(parts, "Name");
  const product = named(lines, "Product");
  const currency = named(lines, "Currency code");
  const number = named(record, "Number");
  const discount = named(discounts, "Amount");
  const invoice = named(discounts, "Original");
  const sections = sourceSections(record, path, [colour, part, product, currency, number].map(column => ({ column })), [
    { ref: lines, fields: [{ column: via, link: record.name }, { column: product }] },
    { ref: discounts, fields: [{ column: invoice, link: record.name }, { column: discount }] },
  ]);
  assert.deepEqual(sections.map(s => s.label), ["Properties", "Parts", "Lines", "Original", "Discounts"]);
  assert.deepEqual(sections.flatMap(s => s.options.map(pickSource)), [
    ...[colour, part, product, currency, number].map(Source => ({ kind: { Source } })),
    { kind: { Child: { column: discount, via: invoice, find: [] } } },
  ]);
});

test("a row can use earlier rows of the record and of its own line, never a different line", () => {
  const first = group("first", [row("owner")]);
  const previous = { ...group("previous", [row("other")]), each: via };
  const current = { ...group("current", [row("item"), row("card"), row("receipt")]), each: via };
  const connection: Connection = { name: "", revision: 0, profile: "", source: record, conditions: [], year_dates: [],
    groups: [first, previous, current, group("last", [row("later")])] };
  assert.deepEqual(earlierRows(connection, current, current.targets[1]).map(item => item.key), ["owner", "item"]);
});

test("year dates keep their order until the source table changes", () => {
  const year_dates = [named(record, "Delivery"), named(record, "Issue")];
  const connection: Connection = { name: "Goods", revision: 3, profile: "2027", source: record, year_dates, follow: true,
    conditions: [{ column: named(record, "Type"), values: ["380"] }], groups: [group("goods", [row("item")])] };
  const original = structuredClone(connection);
  assert.deepEqual(changeSource(connection, { ...record }), original);
  assert.deepEqual(changeSource(connection, lines), { ...original, source: lines, year_dates: [], conditions: [], groups: [] });
  assert.deepEqual(connection, original);
});

test("only a single automatic target can fill a source link and keep it live after sealing", () => {
  const source_link = { column: named(own, "Balance"), live_after_seal: true };
  const entry = { ...row("balance"), table: record, source_link };
  const draft: Connection = { name: "Invoice", revision: 1, profile: "Year", source: own, conditions: [],
    year_dates: [], follow: true, seal_source: true, groups: [group("document", [entry])] };
  const savedLink = (changes: Partial<Connection>) => connectionForSave({ ...draft, ...changes }).groups[0].targets[0].source_link;
  assert.deepEqual(savedLink({}), source_link);
  assert.deepEqual(savedLink({ seal_source: false }), { ...source_link, live_after_seal: false });
  assert.equal(savedLink({ follow: false }), null);
  assert.equal(savedLink({ groups: [{ ...draft.groups[0], each: via }] }), null);
  assert.equal(savedLink({ groups: [group("document", [{ ...entry, can_create: false }])] }), null);
  assert.equal(source_link.live_after_seal, true);
});

test("switching to manual review omits seal writes without losing edits before save", () => {
  const item = row("item");
  const sealed = { ...item, seal_date: named(own, "Closed"), on_seal: [pair({ kind: { Fixed: { kind: { Text: "done" } } } }, "State")] };
  const draft: Connection = { name: "Goods", revision: 3, profile: "2027", source: record, year_dates: [], follow: false,
    conditions: [], groups: [group("goods", [sealed])] };
  const original = structuredClone(draft);
  assert.equal(connectionForSave({ ...draft, seal_source: true }).seal_source, false);
  assert.equal(connectionForSave({ ...draft, follow: true, seal_source: true }).seal_source, true);
  assert.deepEqual(connectionForSave(draft).groups[0].targets, [{ ...item, on_seal: [], seal_date: null }]);
  assert.deepEqual(draft, original);
  assert.deepEqual(connectionForSave({ ...draft, follow: true }).groups, original.groups);
});

test("enum posting found by this record keeps its seal fields and selected letters when saved", () => {
  const found: Target = {
    ...row("decision"), can_create: false,
    find: [{ pairs: [pair({ kind: { ThisRecord: {} } }, "Original")], only_when: [] }],
    on_seal: [pair({ kind: { Fixed: { kind: { Text: "fs" } } } }, "Letter")],
    seal_date: named(own, "Day"),
  };
  const draft: Connection = {
    name: "Documents", profile: "Year", source: record, revision: 1, follow: true, year_dates: [],
    conditions: [{ column: named(record, "State"), values: ["k", "os"] }],
    groups: [group("document", [found, row("main")])],
  };
  const saved = connectionForSave({ ...draft, groups: draft.groups.map(part => mapQuestions(part, ask => ask)) });
  assert.deepEqual(saved.conditions, draft.conditions);
  assert.deepEqual(saved.groups[0].targets[0].find, found.find);
  assert.deepEqual(saved.groups[0].targets[0].on_seal, found.on_seal);
  assert.deepEqual(saved.groups[0].targets[0].seal_date, found.seal_date);
});

test("editing a reused question updates nested occurrences without dropping filters", () => {
  const question = { key: "pieces", label: "Pieces", suggest_next: false };
  const ask: Value = { kind: { Ask: question } };
  const only_when = [{ column: named(record, "Scheme"), values: ["0245"] }];
  const filter = { pairs: [pair(ask, "Value")], only_when };
  const target = row("picked");
  target.pairs = [pair({ kind: { Divide: { left: ask, right: { kind: { Multiply: { left: ask, right: ask } } } } } })];
  target.find = [{ pairs: [pair({ kind: { Child: { via, column: named(lines, "Value"), find: [filter] } } })], only_when }];
  const original = group("line", [target]);
  const next = mapQuestions(original, item => ({ ...item, label: "Units" }));
  const labels: string[] = [];
  mapQuestions(next, item => { labels.push(item.label); return item; });
  assert.deepEqual(labels, ["Units", "Units", "Units", "Units"]);
  assert.deepEqual(questions(original), [question]);
  assert.deepEqual(questions(next), [{ ...question, label: "Units" }]);
  assert.deepEqual(next.targets[0].find[0].only_when, only_when);
  const child = next.targets[0].find[0].pairs[0].value.kind;
  assert.ok(child && "Child" in child);
  assert.deepEqual(child.Child.find[0].only_when, only_when);
});

test("editing a question keeps its conditional starting value and the conditions around it", () => {
  const only_when = [{ column: named(lines, "Category"), values: ["S"] }];
  const initial: Value = { kind: { Source: named(lines, "Rate") }, only_when };
  const target = row("card");
  target.pairs = [pair({ kind: { First: { values: [
    { kind: { Ask: { key: "rate", label: "Rate", suggest_next: false, initial } }, only_when },
  ] } }, only_when })];
  const next = mapQuestions(group("line", [target]), item => ({ ...item, label: "Selling rate" }));
  const value = next.targets[0].pairs[0].value;
  assert.deepEqual(value.only_when, only_when);
  assert.ok(value.kind && "First" in value.kind);
  assert.deepEqual(value.kind.First.values[0], {
    kind: { Ask: { key: "rate", label: "Selling rate", suggest_next: false, initial } }, only_when,
  });
});

test("editing a question keeps the discount spread over the lines", () => {
  const discount = { amount: named(lines, "Amount"), via, column: named(lines, "Discount"), label: "Discount",
    find: [{ pairs: [pair({ kind: { Source: named(lines, "Rate") } }, "Rate")], only_when: [] }] };
  const pieces: Value = { kind: { Ask: { key: "pieces", label: "Pieces", suggest_next: false } } };
  const target = row("receipt");
  target.pairs = [pair({ kind: { Divide: { left: { kind: { Reduced: discount } }, right: pieces } } })];
  const { kind } = mapQuestions(group("line", [target]), item => ({ ...item, label: "Units" })).targets[0].pairs[0].value;
  assert.ok(kind && "Divide" in kind);
  assert.deepEqual(kind.Divide.left, { kind: { Reduced: discount } });
});

test("renaming a table to be created updates every remembered column together", () => {
  const target = row("item");
  target.remember = { table: own, row: named(own, "Item"), keys: [pair({ kind: { Row: "company" } }, "Company")],
    inputs: [{ ask: "pieces", column: named(own, "Pieces") }] };
  const next = { ...own, name: "Choices", id: 0 };
  const result = memoryTable(target, next, true);
  assert.deepEqual(result.row, named(next, "Item"));
  assert.deepEqual(result.inputs, [{ ask: "pieces", column: named(next, "Pieces") }]);
  assert.deepEqual(result.keys, [{ column: named(next, "Company"), value: { kind: { Row: "company" } } }]);
});

test("editing another question preserves every value kind, conditions and remembered unit", () => {
  const only_when = [{ column: named(lines, "Category"), values: ["S"] }];
  const quantity = pickSource({ column: named(lines, "Quantity") });
  const unit = pickSource({ column: named(lines, "Unit") });
  const child = pickSource({ column: named(lines, "Code"), via });
  const fixed: Value = { kind: { Fixed: { kind: { Decimal: "1" } } } };
  const lookup: Value = { kind: { Lookup: { table: own, find: [{ pairs: [pair(child, "Code")], only_when }] } } };
  const discounted: Value = { kind: { Reduced: {
    amount: named(lines, "Total"), via, column: named(lines, "Reduction"), label: "Discount",
    find: [{ pairs: [pair(unit, "Unit")], only_when }],
  } }, only_when };
  const price: Value = { kind: { Divide: { left: discounted, right: { kind: { Multiply: { left: quantity, right: fixed } } } } } };
  const initial: Value = { kind: { First: { values: [price, fixed] } }, only_when };
  const target = row("target");
  target.suggest_last = true;
  target.on_seal = [pair(fixed, "Status")];
  target.seal_date = named(own, "Closed");
  const number = { key: "number", label: "Number", suggest_next: true, suggest_from: "company", suggest_column: named(own, "Company") };
  target.pairs = [pair(lookup, "Supplier"), pair(price, "Price"),
    pair({ kind: { Ask: { key: "price", label: "Price", initial, suggest_next: false } }, only_when }, "Suggested"),
    pair({ kind: { Ask: number } }, "Number"), pair({ kind: { Today: {} } }, "Date")];
  target.remember = { table: own, keys: [pair({ kind: { Row: "company" } }, "Company"), pair(unit, "Unit")],
    row: named(own, "Goods"), inputs: [] };
  const original = group("lines", [target]);
  const expected = structuredClone(original);
  expected.targets[0].pairs[3] = pair({ kind: { Ask: { ...number, label: "Card" } } }, "Number");
  const next = mapQuestions(original, ask => ask.key === "number" ? { ...ask, label: "Card" } : ask);
  assert.deepEqual(next, expected);
  assert.equal(questions(original).find(q => q.key === "number")?.label, "Number");
});

test("only a followed mapping keeps the empty source lock", () => {
  const source = pair({ kind: { Source: named(record, "Date") } }, "Date");
  const target = { ...row("entry"), pairs: [{ ...source, lock_empty: true }] };
  const draft: Connection = { name: "Dates", revision: 1, profile: "Year", source: record,
    year_dates: [], follow: true, conditions: [], groups: [group("dates", [target])] };
  assert.deepEqual(connectionForSave({ ...draft, follow: false }).groups[0].targets[0].pairs, [source]);
  assert.deepEqual(connectionForSave(draft).groups[0].targets[0].pairs, target.pairs);
});

test("remaining quantity is offered only for the single created main row of a direct follow", () => {
  const target = row("entry");
  const source = { ...record, global: false };
  const main = group("balance", [target]);
  const draft: Connection = { name: "Balance", revision: 1, profile: "Year", source,
    year_dates: [], follow: true, conditions: [], groups: [main] };
  assert.equal(directFollow(draft, main, target), true);
  assert.equal(hasRemaining(main), false);
  assert.equal(directFollow({ ...draft, source: record }, main, target), false);
  assert.equal(directFollow(draft, main, { ...target, table: lines }), false);
  assert.equal(directFollow({ ...draft, follow: false }, main, target), false);
  assert.equal(directFollow({ ...draft, groups: [main, main] }, main, target), false);
  assert.equal(directFollow(draft, { ...main, each: via }, target), false);
  assert.equal(directFollow(draft, { ...main, main: "other" }, target), false);
  assert.equal(directFollow(draft, { ...main, targets: [target, row("other")] }, target), false);
  assert.equal(directFollow(draft, main, { ...target, can_create: false }), false);
});

test("usage links require both matching references in another table", () => {
  const entry = (ref: Table, link: string) => ({ ref, fields: [
    { column: named(ref, "Parent"), link: "Parents" }, { column: named(ref, "Product"), link },
  ] });
  const source = { ...record, global: false }, usage = { ...lines, global: false };
  const entries = [entry(source, "Products"), entry(own, "Products"), entry(usage, "Products"),
    entry({ ...usage, id: 5, global: true }, "Products"),
    entry({ ...usage, id: 4, name: "Other" }, "Other products")];
  assert.deepEqual(usageLinks(source, own, "Parents", "Products", entries), [named(usage, "Parent")]);
  assert.deepEqual(usageLinks(source, own, "Parents", "Parents", entries), []);
  assert.deepEqual(usageLinks(source, own, undefined, "Products", entries), []);
});

test("editing and saving a remaining quantity preserves all six columns and resets usage on a table change", () => {
  const column = (table: Table, id: number, name: string) => ({ table, id, name });
  const source = { ...record, global: false }, usage = { ...lines, global: false };
  const remaining = {
    amount: column(source, 1, "Requested"), owner: column(source, 2, "Parent"), item: column(source, 3, "Product"),
    via: column(usage, 4, "Document"), used_item: column(usage, 5, "Part"), used_amount: column(usage, 6, "Used"),
  };
  const target = { ...row("entry"), pairs: [pair({ kind: { Remaining: remaining } }, "Balance")] };
  const expected = structuredClone(target.pairs[0].value);
  const draft: Connection = { name: "Balance", revision: 1, profile: "Year", source,
    year_dates: [], follow: true, conditions: [], groups: [group("balance", [target])] };
  const saved = connectionForSave({ ...draft, groups: draft.groups.map(part => mapQuestions(part, ask => ask)) });
  assert.deepEqual(saved.groups[0].targets[0].pairs[0].value, expected);
  assert.equal(hasRemaining(saved.groups[0]), true);
  const other = { ...usage, id: 4, name: "Other" };
  const next = column(other, 7, "Document");
  const linked = ({ name }: { name: string }) => name;
  assert.deepEqual(changeRemaining(remaining, "via", next, linked), {
    ...remaining, via: next, used_item: named(other), used_amount: named(other),
  });
  const parent = column(source, 8, "Parent");
  assert.deepEqual(changeRemaining(remaining, "owner", parent, linked), { ...remaining, owner: parent });
  const item = column(source, 9, "Other product");
  assert.deepEqual(changeRemaining(remaining, "item", item, linked), { ...remaining, item, ...usageColumns() });
});
