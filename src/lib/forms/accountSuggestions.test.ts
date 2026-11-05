import assert from "node:assert/strict";
import test from "node:test";

import { accountSuggestionsFromResponse, isAccountingAccountNumber } from "./accountSuggestions.ts";

test("recognizes only the managed ACCOUNTING account relationship", () => {
  assert.equal(isAccountingAccountNumber("link(ledger_accounts)", "accounting"), true);
  assert.equal(isAccountingAccountNumber(" LINK(LEDGER_ACCOUNTS) ", " ACCOUNTING "), true);
  assert.equal(isAccountingAccountNumber("link(ledger_accounts)", "invoice.account"), false);
  assert.equal(isAccountingAccountNumber("link(customers)", "accounting"), false);
});

test("keeps canonical numbers separate from labels prepared by Tauri", () => {
  const suggestions = accountSuggestionsFromResponse({ hits: [
    { id: "15", account_number: "013015", account_display: "013/015", content_json: JSON.stringify({ number: "013015", denomination_currency: "EUR" }) },
    { id: "16", account_number: "400020", account_display: "400/020", content_json: JSON.stringify({ number: "400020", denomination_currency: "USD" }) },
  ] });
  assert.deepEqual(suggestions, [
    { id: "15", number: "013015", display: "013/015", currency: "EUR" },
    { id: "16", number: "400020", display: "400/020", currency: "USD" },
  ]);
});

test("ignores malformed and duplicate account suggestions without using ids as labels", () => {
  assert.deepEqual(accountSuggestionsFromResponse({ hits: [
    { id: "1", account_number: "4000", account_display: "400/0", content_json: "not json" },
    { id: "2", account_number: "4000", account_display: "400/0" },
    { id: "3", content_json: "{}" },
  ] }), [{ id: "1", number: "4000", display: "400/0", currency: "" }]);
});
