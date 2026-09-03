import assert from "node:assert/strict";
import test from "node:test";

import { canManageAccounting, canOpenAccounting, canReadJournal, tableCapabilities, unauthorizedImportTables } from "./authz.ts";

const permissions = [
  { object: "data:books/invoices", action: "read" },
  { object: "data:books/invoices", action: "insert" },
  { object: "data:books/invoices", action: "update" },
  { object: "data:books/invoices", action: "import" },
  { object: "data:books/lines", action: "read" },
];

test("record capabilities mirror the server table actions", () => {
  assert.deepEqual(tableCapabilities(permissions, "books", "invoices"), {
    canRead: true,
    canInsert: true,
    canUpdate: true,
    canDelete: false,
    canArchive: true,
    canImport: true,
  });
});

test("import permission is checked for every distinct detected table", () => {
  assert.deepEqual(unauthorizedImportTables(permissions, "books", ["invoices", "lines", "lines"]), ["lines"]);
});

test("accounting access distinguishes profile reads from lifecycle management", () => {
  const journalReader = [{ object: "journal:books", action: "read" }];
  const accountingManager = [{ object: "struct:accounting", action: "manage" }];
  assert.equal(canReadJournal(journalReader, "books"), true);
  assert.equal(canReadJournal(journalReader, "other"), false);
  assert.equal(canReadJournal([{ object: "journal:*", action: "read" }], "other"), true);
  assert.equal(canManageAccounting(journalReader), false);
  assert.equal(canOpenAccounting(journalReader), true);
  assert.equal(canManageAccounting(accountingManager), true);
  assert.equal(canOpenAccounting(accountingManager), false);
});
