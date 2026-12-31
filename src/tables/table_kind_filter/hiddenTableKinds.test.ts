import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { TableFilter } from "./hiddenTableKinds";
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
  chooseTable, followTableKindStorage, GLOBAL_TABLES, HIDDEN_TABLE_KINDS_KEY, isTableKindVisible, listTables, parseHiddenTableKinds, tableKindOf,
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
  // A choice saved before there was a Global toggle leaves it on.
  assert.deepEqual(parseHiddenTableKinds("[3]"), [SystemLocked]);
  assert.deepEqual(parseHiddenTableKinds('["global"]'), [GLOBAL_TABLES]);
  assert.deepEqual(parseHiddenTableKinds('[3,"global",1]'), [Dynamic, GLOBAL_TABLES, SystemLocked]);
});

test("global tables of every kind are hidden while Global is off, and follow their kind again once it is on", () => {
  const { toggle, showAll } = useTableKindFilter.getState();
  const kinds = [Dynamic, SystemEditable, SystemLocked];
  const visible = (global: boolean) => kinds.filter((kind) => isTableKindVisible(kind, global, useTableKindFilter.getState().hidden));
  showAll();
  toggle(SystemLocked);
  assert.deepEqual(visible(true), [Dynamic, SystemEditable]);
  toggle(GLOBAL_TABLES);
  assert.deepEqual(visible(true), []);
  assert.deepEqual(visible(false), [Dynamic, SystemEditable]);
  assert.deepEqual(parseHiddenTableKinds(saved.get(HIDDEN_TABLE_KINDS_KEY)!), [GLOBAL_TABLES, SystemLocked]);
  toggle(GLOBAL_TABLES);
  assert.deepEqual(visible(true), [Dynamic, SystemEditable]);
  toggle(GLOBAL_TABLES);
  showAll();
  assert.deepEqual(visible(true), kinds);
  toggle(SystemLocked);
});

test("toggling a table kind reaches every subscriber and is saved", () => {
  const seen: (readonly TableFilter[])[] = [];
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
  assert.equal(isTableKindVisible(SystemLocked, false, [SystemLocked]), false);
  assert.equal(isTableKindVisible(SystemLocked, false, [SystemLocked], true), true);
  assert.equal(isTableKindVisible(Dynamic, false, [SystemLocked]), true);
  assert.equal(isTableKindVisible(undefined, false, [Dynamic, GLOBAL_TABLES, SystemEditable, SystemLocked]), true);
  assert.equal(isTableKindVisible(Dynamic, true, [GLOBAL_TABLES], true), false);
  assert.equal(isTableKindVisible(undefined, true, [GLOBAL_TABLES]), false);
});

test("a table's kind is read from either spelling and never guessed", () => {
  assert.equal(tableKindOf({ table_kind: 2 }), SystemEditable);
  assert.equal(tableKindOf({ tableKind: 3 }), SystemLocked);
  assert.throws(() => tableKindOf({}));
});

test("the toggles show which kinds are listed and can be limited", () => {
  const pressed = (html: string) => [...html.matchAll(/aria-pressed="(true|false)"/g)].map((match) => match[1]);
  // The server render uses the store's initial state: locked tables hidden.
  assert.deepEqual(pressed(renderToStaticMarkup(createElement(TableKindFilter))), ["true", "true", "true", "false"]);
  assert.deepEqual(pressed(renderToStaticMarkup(createElement(TableKindFilter, { filters: [Dynamic, SystemEditable] }))), ["true", "true"]);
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
  saved.set(HIDDEN_TABLE_KINDS_KEY, '[1,"global"]');
  changed!({ key: HIDDEN_TABLE_KINDS_KEY });
  assert.deepEqual(useTableKindFilter.getState().hidden, [Dynamic, GLOBAL_TABLES]);
  // The next toggle here builds on that choice instead of overwriting it.
  useTableKindFilter.getState().toggle(SystemEditable);
  assert.deepEqual(parseHiddenTableKinds(saved.get(HIDDEN_TABLE_KINDS_KEY)!), [Dynamic, GLOBAL_TABLES, SystemEditable]);
  saved.clear();
  changed!({ key: null });
  assert.deepEqual(useTableKindFilter.getState().hidden, [SystemLocked]);
});

test("Alt+1 to Alt+4 toggle Own, Global, System and Locked from a picker's input", () => {
  let prevented = 0;
  const press = (code: string, extra = {}) => ({
    key: "", code, altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, repeat: false, preventDefault: () => { prevented++; }, ...extra,
  });
  const hidden = () => useTableKindFilter.getState().hidden;
  useTableKindFilter.getState().showAll();
  assert.equal(toggleTableKindByKey(press("Digit2", { key: "\u013e" })), true);
  assert.deepEqual(hidden(), [GLOBAL_TABLES]);
  assert.equal(toggleTableKindByKey(press("Digit2", { repeat: true })), true);
  assert.deepEqual(hidden(), [GLOBAL_TABLES]);
  assert.equal(prevented, 2);
  for (const event of [press("Digit1", { altKey: false }), press("Digit1", { ctrlKey: true }), press("Digit5"), press("Tab", { altKey: false })]) {
    assert.equal(toggleTableKindByKey(event), false);
  }
  // A list that never offers global or locked tables does not toggle them, and System keeps its key there.
  const own = [Dynamic, SystemEditable];
  assert.equal(toggleTableKindByKey(press("Digit2"), own), false);
  assert.equal(toggleTableKindByKey(press("Digit4"), own), false);
  assert.deepEqual(hidden(), [GLOBAL_TABLES]);
  assert.equal(prevented, 2);
  assert.equal(toggleTableKindByKey(press("Digit3"), own), true);
  assert.deepEqual(hidden(), [GLOBAL_TABLES, SystemEditable]);
  useTableKindFilter.getState().showAll();
  for (const digit of [1, 2, 3, 4]) toggleTableKindByKey(press(`Digit${digit}`));
  assert.deepEqual(hidden(), [Dynamic, GLOBAL_TABLES, SystemEditable, SystemLocked]);
  const shortcuts = (props: Parameters<typeof TableKindFilter>[0]) =>
    [...renderToStaticMarkup(createElement(TableKindFilter, props)).matchAll(/aria-keyshortcuts="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(shortcuts({ shortcuts: true }), ["Alt+1", "Alt+2", "Alt+3", "Alt+4"]);
  assert.deepEqual(shortcuts({ shortcuts: true, filters: own }), ["Alt+1", "Alt+3"]);
});

test("a hidden table is chosen only when it is asked for", () => {
  const tables = [
    { name: "audit", tableKind: SystemLocked, global: false }, { name: "partners", tableKind: Dynamic, global: true },
    { name: "orders", tableKind: Dynamic, global: false },
  ];
  assert.equal(chooseTable(tables, ["", "missing"], [SystemLocked])?.name, "partners");
  assert.equal(chooseTable(tables, ["", "missing"], [GLOBAL_TABLES, SystemLocked])?.name, "orders");
  assert.equal(chooseTable(tables, ["partners"], [GLOBAL_TABLES])?.name, "partners");
  assert.equal(chooseTable(tables, ["", "audit"], [SystemLocked])?.name, "audit");
  assert.equal(chooseTable(tables, [], [])?.name, "audit");
  assert.equal(chooseTable(tables, [], [Dynamic, SystemLocked]), undefined);
});

test("pins survive filtering, but Global off excludes even the active global table from search", () => {
  const entry = (name: string, table_kind: number, profile = "firma") => ({ name, profile, table: { table_kind } });
  const tables = [entry("orders", Dynamic), entry("audit", SystemLocked), entry("log", SystemLocked), entry("log", SystemLocked, "global")];
  const { listed, pinned } = listTables(tables, [SystemLocked], { name: "log", profile: "firma" }, ["audit", "orders", "gone"]);
  assert.deepEqual(listed, [tables[0], tables[2]]);
  assert.deepEqual(pinned, [tables[1], tables[0]]);
  const partners = { name: "partners", profile: "global", table: { table_kind: Dynamic, global: true } };
  const lists = (inUse: { name: string; profile: string }) => listTables([tables[0], partners], [GLOBAL_TABLES], inUse, ["partners"]);
  assert.deepEqual(lists({ name: "", profile: "" }), { listed: [tables[0]], pinned: [partners] });
  assert.deepEqual(lists(partners).listed, [tables[0]]);
});
