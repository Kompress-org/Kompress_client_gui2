import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";

const saved = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => { saved.set(key, value); },
  },
});

const {
  chooseTable, followTableKindStorage, HIDDEN_TABLE_KINDS_KEY, isTableKindVisible, listTables, parseHiddenTableKinds, tableKindOf,
  toggleTableKindByKey, useTableKindFilter,
} = loadSource("tables/table_kind_filter/hiddenTableKinds") as typeof import("./hiddenTableKinds");
const { TableKindFilter } = loadSource("tables/table_kind_filter/TableKindFilter") as typeof import("./TableKindFilter");
const { ManagedTableKind } = loadSource("shared/utils/protocolEnums") as typeof import("../../shared/utils/protocolEnums");
const { Dynamic, SystemEditable, SystemLocked } = ManagedTableKind;

test("only locked tables are hidden until a choice is saved", () => {
  assert.deepEqual(useTableKindFilter.getState().hidden, [SystemLocked]);
  for (const raw of [null, "", "broken", "null", "3", "{}", "[9]", '["3",null]']) assert.deepEqual(parseHiddenTableKinds(raw), [SystemLocked]);
});

test("a saved table kind choice is read back without unknown kinds", () => {
  assert.deepEqual(parseHiddenTableKinds("[]"), []);
  assert.deepEqual(parseHiddenTableKinds("[2,1]"), [Dynamic, SystemEditable]);
  assert.deepEqual(parseHiddenTableKinds('[2,2,9,"3",null]'), [SystemEditable]);
});

test("toggling a table kind reaches every subscriber and is saved", () => {
  const seen: (readonly number[])[] = [];
  const unsubscribe = useTableKindFilter.subscribe((state) => { seen.push(state.hidden); });
  const { toggle, showAll } = useTableKindFilter.getState();
  toggle(SystemEditable);
  assert.deepEqual(parseHiddenTableKinds(saved.get(HIDDEN_TABLE_KINDS_KEY)!), [SystemEditable, SystemLocked]);
  toggle(SystemLocked);
  assert.deepEqual(parseHiddenTableKinds(saved.get(HIDDEN_TABLE_KINDS_KEY)!), [SystemEditable]);
  showAll();
  assert.equal(saved.get(HIDDEN_TABLE_KINDS_KEY), "[]");
  unsubscribe();
  assert.deepEqual(seen, [[SystemLocked, SystemEditable], [SystemEditable], []]);
});

test("the table in use and tables of an unknown kind stay listed", () => {
  assert.equal(isTableKindVisible(SystemLocked, [SystemLocked]), false);
  assert.equal(isTableKindVisible(SystemLocked, [SystemLocked], true), true);
  assert.equal(isTableKindVisible(Dynamic, [SystemLocked]), true);
  assert.equal(isTableKindVisible(undefined, [Dynamic, SystemEditable, SystemLocked]), true);
});

test("a table's kind is read from either spelling and never guessed", () => {
  assert.equal(tableKindOf({ table_kind: 2 }), SystemEditable);
  assert.equal(tableKindOf({ tableKind: 3 }), SystemLocked);
  assert.throws(() => tableKindOf({}));
});

test("the toggles show which kinds are listed and can be limited", () => {
  const pressed = (html: string) => [...html.matchAll(/aria-pressed="(true|false)"/g)].map((match) => match[1]);
  // The server render uses the store's initial state: locked tables hidden.
  assert.deepEqual(pressed(renderToStaticMarkup(createElement(TableKindFilter))), ["true", "true", "false"]);
  assert.deepEqual(pressed(renderToStaticMarkup(createElement(TableKindFilter, { kinds: [Dynamic, SystemEditable] }))), ["true", "true"]);
});

test("a choice made in another window is taken over", () => {
  let changed: ((event: { key: string | null }) => void) | undefined;
  followTableKindStorage({ addEventListener: (_type: string, listener: typeof changed) => { changed = listener; } } as unknown as Window);
  useTableKindFilter.getState().showAll();
  saved.set(HIDDEN_TABLE_KINDS_KEY, "[1]");
  changed!({ key: "ui:other" });
  assert.deepEqual(useTableKindFilter.getState().hidden, []);
  changed!({ key: HIDDEN_TABLE_KINDS_KEY });
  assert.deepEqual(useTableKindFilter.getState().hidden, [Dynamic]);
  // The next toggle here builds on that choice instead of overwriting it.
  useTableKindFilter.getState().toggle(SystemEditable);
  assert.deepEqual(parseHiddenTableKinds(saved.get(HIDDEN_TABLE_KINDS_KEY)!), [Dynamic, SystemEditable]);
  saved.clear();
  changed!({ key: null });
  assert.deepEqual(useTableKindFilter.getState().hidden, [SystemLocked]);
});

test("Alt+1, 2 and 3 toggle the kinds from a picker's input", () => {
  let prevented = 0;
  const press = (code: string, extra = {}) => ({
    key: "", code, altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, repeat: false, preventDefault: () => { prevented++; }, ...extra,
  });
  const hidden = () => useTableKindFilter.getState().hidden;
  useTableKindFilter.getState().showAll();
  assert.equal(toggleTableKindByKey(press("Digit2", { key: "\u013e" })), true);
  assert.deepEqual(hidden(), [SystemEditable]);
  assert.equal(toggleTableKindByKey(press("Digit2", { repeat: true })), true);
  assert.deepEqual(hidden(), [SystemEditable]);
  assert.equal(prevented, 2);
  for (const event of [press("Digit1", { altKey: false }), press("Digit1", { ctrlKey: true }), press("Digit4"), press("Tab", { altKey: false })]) {
    assert.equal(toggleTableKindByKey(event), false);
  }
  // A list that never offers locked tables does not toggle them.
  assert.equal(toggleTableKindByKey(press("Digit3"), [Dynamic, SystemEditable]), false);
  assert.deepEqual(hidden(), [SystemEditable]);
  assert.equal(prevented, 2);
  const html = renderToStaticMarkup(createElement(TableKindFilter, { shortcuts: true }));
  assert.deepEqual([...html.matchAll(/aria-keyshortcuts="([^"]+)"/g)].map((match) => match[1]), ["Alt+1", "Alt+2", "Alt+3"]);
});

test("a hidden table is chosen only when it is asked for", () => {
  const tables = [{ name: "audit", tableKind: SystemLocked }, { name: "orders", tableKind: Dynamic }];
  assert.equal(chooseTable(tables, ["", "missing"], [SystemLocked])?.name, "orders");
  assert.equal(chooseTable(tables, ["", "audit"], [SystemLocked])?.name, "audit");
  assert.equal(chooseTable(tables, [], [])?.name, "audit");
  assert.equal(chooseTable(tables, [], [Dynamic, SystemLocked]), undefined);
});

test("a pinned table and the table in use outlive the kind filter", () => {
  const entry = (name: string, table_kind: number, profile = "firma") => ({ name, profile, table: { table_kind } });
  const tables = [entry("orders", Dynamic), entry("audit", SystemLocked), entry("log", SystemLocked), entry("log", SystemLocked, "global")];
  const { listed, pinned } = listTables(tables, [SystemLocked], { name: "log", profile: "firma" }, ["audit", "orders", "gone"]);
  assert.deepEqual(listed, [tables[0], tables[2]]);
  assert.deepEqual(pinned, [tables[1], tables[0]]);
});
