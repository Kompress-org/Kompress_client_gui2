import assert from "node:assert/strict";
import test from "node:test";

import { MAX_TABLE_NAME_BYTES, canonicalTableName, hasValidTableNameSyntax } from "./tableNames.ts";

test("allows the broad table names supported by the server", () => {
  assert.equal(hasValidTableNameSyntax("Invoice-2026_Items"), true);
  assert.equal(hasValidTableNameSyntax("Customer Invoices (€)"), true);
  assert.equal(hasValidTableNameSyntax("Faktúry.2026!"), true);
  assert.equal(hasValidTableNameSyntax("_Invoice"), true);
  assert.equal(hasValidTableNameSyntax("Invoice-"), true);
  assert.equal(hasValidTableNameSyntax("t".repeat(MAX_TABLE_NAME_BYTES)), true);

  assert.equal(hasValidTableNameSyntax(""), false);
  assert.equal(hasValidTableNameSyntax(" Invoice"), false);
  assert.equal(hasValidTableNameSyntax("á".repeat(32)), false);
});

test("canonicalizes table names for case-insensitive identity checks", () => {
  assert.equal(canonicalTableName("Invoice-Lines"), "invoice-lines");
});
