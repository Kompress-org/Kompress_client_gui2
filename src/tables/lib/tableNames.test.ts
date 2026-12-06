import assert from "node:assert/strict";
import test from "node:test";

import { MAX_TABLE_NAME_LENGTH, canonicalTableName, hasValidTableNameSyntax } from "./tableNames.ts";

test("matches the server table-name syntax", () => {
  assert.equal(hasValidTableNameSyntax("Invoice-2026_Items"), true);
  assert.equal(hasValidTableNameSyntax("1_Table"), true);
  assert.equal(hasValidTableNameSyntax("t".repeat(MAX_TABLE_NAME_LENGTH)), true);

  assert.equal(hasValidTableNameSyntax("_Invoice"), false);
  assert.equal(hasValidTableNameSyntax("Invoice-"), false);
  assert.equal(hasValidTableNameSyntax("Invoice Items"), false);
  assert.equal(hasValidTableNameSyntax("Faktúra"), false);
  assert.equal(hasValidTableNameSyntax("t".repeat(MAX_TABLE_NAME_LENGTH + 1)), false);
});

test("canonicalizes table names for case-insensitive identity checks", () => {
  assert.equal(canonicalTableName("Invoice-Lines"), "invoice-lines");
});
