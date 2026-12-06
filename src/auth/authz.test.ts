import assert from "node:assert/strict";
import test from "node:test";

import { canListInternalErrors, canManageAccounting, canOpenAccounting, canReadJournal, canReadSingleEntry, singleEntryBooks, tableCapabilities, unauthorizedImportTables } from "./authz.ts";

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
    canSaveVersion: true,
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

test("only structural administrators can list internal errors", () => {
  assert.equal(canListInternalErrors("admin"), true);
  assert.equal(canListInternalErrors("superadmin"), true);
  assert.equal(canListInternalErrors("accountant"), false);
  assert.equal(canListInternalErrors("guest"), false);
  assert.equal(canListInternalErrors(""), false);
});


test("single-entry navigation uses book permissions without requiring a double-entry journal grant", () => {
  const permissions = singleEntryBooks.map(table => ({ object: `data:books/${table}`, action: "read" }));
  assert.equal(canReadSingleEntry(permissions, "books"), true);
  assert.equal(canReadSingleEntry(permissions, "other"), false);
  assert.equal(canOpenAccounting(permissions), true);
  assert.equal(canReadJournal(permissions, "books"), false);
  assert.equal(canOpenAccounting([{ object: "data:books/invoices", action: "read" }]), false);
  assert.equal(canOpenAccounting([{ object: "data:books/*", action: "read" }]), true);
  assert.equal(canReadSingleEntry(permissions.slice(1), "books"), false);
});
