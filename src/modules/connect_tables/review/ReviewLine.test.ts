import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";

const { MemoryRouter } = createRequire(import.meta.url)("react-router-dom") as typeof import("react-router-dom");
const { ReviewLine } = loadSource("modules/connect_tables/review/ReviewLine") as typeof import("./ReviewLine");
const { TargetRows } = loadSource("modules/connect_tables/review/TargetRows") as typeof import("./TargetRows");
const { CellState, Choice } = loadSource("modules/connect_tables/api") as typeof import("../api");
const { translate, initializeLanguage, getLanguage } = loadSource("i18n") as typeof import("../../../i18n");

test("a proposed register company is visible and read-only with a separate manual choice", () => {
  const table = { id: 21, name: "company_directory", global: true };
  const column = { id: 7, name: "registration_number", table };
  const value = { kind: { Text: "00123456" } };
  const render = (needs_choice: boolean, display: string, row = 0) => renderToStaticMarkup(createElement(TargetRows, {
    profile: "rok_2027", main: false, multiple: false, details: false, questions: [], definitions: [],
    definition: { key: "company", label: "Company", table, find: [], pairs: [], can_create: true },
    targets: [{ key: "company", row, display, needs_choice, candidates: [], cells: needs_choice ? [] : [{
      column, state: CellState.Same, before: value, after: value, before_display: "", after_display: "", accepted: false, missing: false,
    }] }],
    fields: [{ column, readOnly: false, type: "text" }],
    answer: { group: "document", source_row: 42, choice: Choice.Create, main_rows: [], rows: {}, create: [], inputs: {}, accepted: [] },
    change() {},
  }));
  const proposed = render(false, "RPO · Northwind");
  assert.match(proposed, /RPO · Northwind/);
  assert.match(proposed, /00123456/);
  assert.doesNotMatch(proposed, /<input|checkbox/);
  assert.ok(proposed.includes(translate("connect-review-create-manually")));
  const reason = translate("server-connect-review-supplier", { invoice: "00123456", saved: "00123457" });
  const account = translate("server-connect-review-account");
  const document = Object.getOwnPropertyDescriptor(globalThis, "document");
  const language = getLanguage();
  Object.defineProperty(globalThis, "document", { configurable: true, value: { documentElement: {} } });
  try {
    initializeLanguage("sk");
    const conflict = render(true, reason);
    assert.ok(conflict.includes(translate("server-connect-review-supplier", { invoice: "00123456", saved: "00123457" })));
    assert.ok(conflict.includes(translate("connect-review-search")) && conflict.includes(translate("connect-review-new-row")));
    const selected = render(false, "Northwind\n" + account, 4);
    assert.ok(selected.includes("Northwind\n" + translate("server-connect-review-account")));
    assert.doesNotMatch(selected, /00123456/);
  } finally {
    initializeLanguage(language);
    if (document) Object.defineProperty(globalThis, "document", document);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

// A hidden radio button without a place of its own stands at the end of the whole program, and choosing it scrolls there.
test("the hidden button of every choice stays inside its label", () => {
  const target = { key: "receipt", table: { id: 3, name: "Prijem", global: false }, label: "", find: [], pairs: [], can_create: true };
  const html = renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(ReviewLine, {
    profile: "rok_2027", group: { key: "goods", label: "", each: null, main: "receipt", targets: [target], link_back: null, can_leave_out: true },
    row: { group: "goods", source_row: 42, state: 1, choice: 2, targets: [], questions: [], source: [] },
    answer: { group: "goods", source_row: 42, choice: 2, main_rows: [], rows: {}, create: [], inputs: {}, accepted: [] }, fields: new Map(), change() {}, reopen() {},
  } as unknown as ComponentProps<typeof ReviewLine>)));
  const labels = [...html.matchAll(/<label class="([^"]*)"><input type="radio"[^>]*class="sr-only"/g)].map(([, classes]) => classes.split(" "));
  assert.equal(labels.length, 3);
  assert.ok(labels.every(classes => classes.includes("relative")));
});
