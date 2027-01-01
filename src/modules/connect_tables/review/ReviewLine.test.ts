import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";

const { MemoryRouter } = createRequire(import.meta.url)("react-router-dom") as typeof import("react-router-dom");
const { ReviewLine } = loadSource("modules/connect_tables/review/ReviewLine") as typeof import("./ReviewLine");

// A hidden radio button without a place of its own stands at the end of the whole program, and choosing it scrolls there.
test("the hidden button of every choice stays inside its label", () => {
  const target = { key: "receipt", table: { id: "3", name: "Prijem", global: false }, label: "", find: [], pairs: [], can_create: true };
  const html = renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(ReviewLine, {
    profile: "rok_2027", group: { key: "goods", label: "", each: null, main: "receipt", targets: [target], link_back: null, can_leave_out: true },
    row: { group: "goods", source_row: "42", state: 1, choice: 2, targets: [], questions: [], source: [] },
    answer: { group: "goods", source_row: "42", choice: 2, main_rows: [], rows: {}, create: [], inputs: {}, accepted: [] }, fields: new Map(), change() {}, reopen() {},
  } as unknown as ComponentProps<typeof ReviewLine>)));
  const labels = [...html.matchAll(/<label class="([^"]*)"><input type="radio"[^>]*class="sr-only"/g)].map(([, classes]) => classes.split(" "));
  assert.equal(labels.length, 3);
  assert.ok(labels.every(classes => classes.includes("relative")));
});
