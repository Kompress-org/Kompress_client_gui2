import assert from "node:assert/strict";
import test from "node:test";

import { linkDisplayValue, linkProjectionUpdates, linkSelectedValue, linkSuggestionsFromResponse } from "./linkSuggestions.ts";

test("uses the configured Row display columns as headers and aligns hit values by name", () => {
  const result = linkSuggestionsFromResponse({ hits: [{
    id: "42",
    row_display_columns: ["company_number", "name", "city"],
    row_display_values: ["12345678", "Acme s.r.o.", "Bratislava"],
  }] }, ["name", "city", "company_number"], "Acm");

  assert.deepEqual(result, {
    columns: ["name", "city", "company_number"],
    suggestions: [{
      id: "42",
      values: ["Acme s.r.o.", "Bratislava", "12345678"],
      display: "Acme s.r.o. · Bratislava · 12345678",
    }],
  });
});

test("keeps rows the search matched in columns they do not show, and skips saved versions", () => {
  const response = { hits: [
    { id: "1", row_display_columns: ["name", "city"], row_display_values: ["Acme s.r.o.", "Bratislava"] },
    { id: "2", row_display_columns: ["name", "city"], row_display_values: ["Beta Trade", "Žilina"] },
    { id: "3", is_saved_version: true, row_display_columns: ["name", "city"], row_display_values: ["Acme s.r.o.", "Bratislava"] },
  ] };

  assert.deepEqual(
    linkSuggestionsFromResponse(response, ["name", "city"], "hidden-value").suggestions.map((item) => item.id),
    ["1", "2"],
  );
});

test("a value typed in full comes first, then values starting with it, then the search order", () => {
  const response = { hits: [
    { id: "1", row_display_columns: ["number", "goods"], row_display_values: ["10010", "Vata"] },
    { id: "2", row_display_columns: ["number", "goods"], row_display_values: ["2001", "Gaza 1001"] },
    { id: "3", row_display_columns: ["number", "goods"], row_display_values: ["1001", "Gaza"] },
  ] };

  assert.deepEqual(
    linkSuggestionsFromResponse(response, ["number", "goods"], "1001").suggestions.map((item) => item.id),
    ["3", "1", "2"],
  );
  assert.deepEqual(
    linkSuggestionsFromResponse(response, ["number", "goods"], "").suggestions.map((item) => item.id),
    ["1", "2", "3"],
  );
});

test("a suggestion's display contains every non-empty configured value and no id", () => {
  assert.equal(linkDisplayValue(["Acme s.r.o.", "Bratislava", "12345678"]), "Acme s.r.o. · Bratislava · 12345678");
  assert.equal(linkDisplayValue(["Acme s.r.o.", "", "12345678"]), "Acme s.r.o. · 12345678");
});

test("the selected field shows only the first Row display value", () => {
  assert.equal(linkSelectedValue(["Acme s.r.o.", "Bratislava", "12345678"]), "Acme s.r.o.");
  assert.equal(linkSelectedValue(["", "Bratislava"]), "");
  assert.equal(linkSelectedValue([]), "");
});

test("selection hydrates the configured link projection fields by display-column position", () => {
  assert.deepEqual(linkProjectionUpdates(
    ["company", "__link_display_company_1", "note", "__link_display_company_2"],
    "company",
    ["Acme s.r.o.", "Bratislava", "12345678"],
  ), [[1, "Bratislava"], [3, "12345678"]]);
});

test("rows without display columns show their id, and an id typed in full comes first", () => {
  const response = { hits: [
    { id: "1", row_display_columns: [], row_display_values: [] },
    { id: "2", row_display_columns: [], row_display_values: [] },
  ] };

  assert.deepEqual(
    linkSuggestionsFromResponse(response, [], "2").suggestions.map((item) => item.display),
    ["2", "1"],
  );
});
