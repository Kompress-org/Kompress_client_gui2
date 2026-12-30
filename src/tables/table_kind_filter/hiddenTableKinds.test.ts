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
  HIDDEN_TABLE_KINDS_KEY, isTableKindVisible, parseHiddenTableKinds, tableKindOf, useTableKindFilter,
} = loadSource("tables/table_kind_filter/hiddenTableKinds") as typeof import("./hiddenTableKinds");
const { TableKindFilter } = loadSource("tables/table_kind_filter/TableKindFilter") as typeof import("./TableKindFilter");
const { ManagedTableKind } = loadSource("shared/utils/protocolEnums") as typeof import("../../shared/utils/protocolEnums");
const { Dynamic, SystemEditable, SystemLocked } = ManagedTableKind;

test("only locked tables are hidden until a choice is saved", () => {
  assert.deepEqual(useTableKindFilter.getState().hidden, [SystemLocked]);
  for (const raw of [null, "", "broken", "null", "3", "{}"]) assert.deepEqual(parseHiddenTableKinds(raw), [SystemLocked]);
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
