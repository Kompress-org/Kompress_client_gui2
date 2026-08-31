import assert from "node:assert/strict";
import test from "node:test";

import { tableCapabilities, unauthorizedImportTables } from "./authz.ts";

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
