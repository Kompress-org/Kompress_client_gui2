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

test("searches only visible Row display values and supports multiple typed terms", () => {
  const response = { hits: [
    { id: "1", row_display_columns: ["name", "city"], row_display_values: ["Acme s.r.o.", "Bratislava"] },
    { id: "2", row_display_columns: ["name", "city"], row_display_values: ["Acme Services", "Žilina"] },
    { id: "3", row_display_columns: ["name", "city"], row_display_values: ["Beta Trade", "Bratislava"] },
  ] };

  assert.deepEqual(
    linkSuggestionsFromResponse(response, ["name", "city"], "acm bratis").suggestions.map((item) => item.id),
    ["1"],
  );
  assert.deepEqual(
    linkSuggestionsFromResponse(response, ["name", "city"], "hidden-value").suggestions,
    [],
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

test("rows without display columns show their id and typing the id finds them", () => {
  const response = { hits: [
    { id: "1", row_display_columns: [], row_display_values: [] },
    { id: "2", row_display_columns: [], row_display_values: [] },
  ] };

  assert.deepEqual(
    linkSuggestionsFromResponse(response, [], "2").suggestions.map((item) => item.display),
    ["2"],
  );
});
