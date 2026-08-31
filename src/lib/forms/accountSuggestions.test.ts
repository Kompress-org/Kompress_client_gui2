import assert from "node:assert/strict";
import test from "node:test";

import { accountSuggestionsFromResponse, isAccountingAccountPath } from "./accountSuggestions.ts";

test("recognizes only the managed ACCOUNTING account relationship", () => {
  assert.equal(isAccountingAccountPath("link(ledger_accounts)", "accounting"), true);
  assert.equal(isAccountingAccountPath(" LINK(LEDGER_ACCOUNTS) ", " ACCOUNTING "), true);
  assert.equal(isAccountingAccountPath("link(ledger_accounts)", "invoice.account"), false);
  assert.equal(isAccountingAccountPath("link(customers)", "accounting"), false);
});

test("maps public account paths and currencies without exposing internal ids as labels", () => {
  const suggestions = accountSuggestionsFromResponse({
    hits: [
      {
        id: "15",
        row_display_values: ["4000/15"],
        content_json: JSON.stringify({ account: "ignored", denomination_currency: "EUR" }),
      },
      {
        id: "16",
        content_json: JSON.stringify({ account: "4000/20", denomination_currency: "USD" }),
      },
    ],
  });

  assert.deepEqual(suggestions, [
    { id: "15", path: "4000/15", currency: "EUR" },
    { id: "16", path: "4000/20", currency: "USD" },
  ]);
});

test("ignores malformed and duplicate account suggestions", () => {
  assert.deepEqual(accountSuggestionsFromResponse({ hits: [
    { id: "1", row_display_values: ["4000"], content_json: "not json" },
    { id: "2", row_display_values: ["4000"] },
    { id: "3", content_json: "{}" },
  ] }), [{ id: "1", path: "4000", currency: "" }]);
});
