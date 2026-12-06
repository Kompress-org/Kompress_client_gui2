import assert from "node:assert/strict";
import test from "node:test";

import { loadSource } from "../../shared/test/loadSource.ts";

const { initialCompanyHighlight, rankCompanySuggestions } = loadSource("records/lib/companies") as typeof import("./companies.ts");

const company = (name: string) => ({ details: { name } });
const names = (rows: { details: { name: string } }[]) => rows.map((row) => row.details.name);

test("names containing the typed text come before other results", () => {
  const ranked = rankCompanySuggestions([company("GA Capital"), company("Say Hello"), company("Hello B&K"), company("Hello")], "hello");
  assert.deepEqual(names(ranked), ["Hello", "Hello B&K", "Say Hello", "GA Capital"]);
});

test("matching ignores case and diacritics", () => {
  assert.deepEqual(names(rankCompanySuggestions([company("Other"), company("Košice a.s.")], "KOSICE")), ["Košice a.s.", "Other"]);
});

test("only an exact name or a single result starts selected", () => {
  assert.equal(initialCompanyHighlight([company("Hello B&K"), company("Hello Bridget")], "hello"), -1);
  assert.equal(initialCompanyHighlight([company("Hello"), company("Hello B&K")], "hello"), 0);
  assert.equal(initialCompanyHighlight([company("Hello B&K")], "hello"), 0);
  assert.equal(initialCompanyHighlight([], "hello"), -1);
});
