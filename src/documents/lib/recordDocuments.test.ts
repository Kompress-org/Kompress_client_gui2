import assert from "node:assert/strict";
import test from "node:test";
import {
  documentActions,
  documentHistory,
  documentMatchesRecord,
  filterDocumentsForRecord,
  filterHistoryHitsForRecord,
  recordDocumentRoute,
} from "./recordDocuments.ts";

test("the Documents shortcut passes the selected record to the existing lookup", () => {
  const route = new URL(recordDocumentRoute("A & B", "invoices", "9007199254740993"), "https://example.test");
  assert.equal(route.pathname, "/documents");
  assert.deepEqual(Object.fromEntries(route.searchParams), {
    lookup: "1", profile: "A & B", table: "invoices", record: "9007199254740993",
  });
  assert.equal(recordDocumentRoute("A & B", "invoices", ""), "/documents?lookup=1");
});

test("filterDocumentsForRecord matches documents referencing the exact profile, table, and record ID", () => {
  const docs = [
    {
      document_id: 101,
      version_number: 2,
      state: 2,
      updated_at: "2026-03-01T10:00:00Z",
      template_name: "invoice_sk",
      source_records: [{ profile_name: "books", table_name: "invoices", record_id: 42 }],
    },
    {
      document_id: 102,
      version_number: 1,
      state: 1,
      created_at: "2026-03-02T12:00:00Z",
      source_records: [
        { profile_name: "books", table_name: "invoice_lines", record_id: 7 },
        { profile_name: "books", table_name: "Invoices", record_id: "42" },
      ],
    },
    {
      document_id: 103,
      version_number: 1,
      state: 1,
      source_records: [{ profile_name: "books", table_name: "invoices", record_id: 99 }],
    },
    {
      document_id: 104,
      version_number: 1,
      state: 1,
      source_records: [{ profile_name: "other", table_name: "invoices", record_id: 42 }],
    },
  ];

  const matched = filterDocumentsForRecord(docs, "books", "invoices", "42");
  assert.deepEqual(matched.map((doc) => ({ id: doc.id, version: doc.version, state: doc.state })), [
    { id: "101", version: 2, state: "finalized" },
    { id: "102", version: 1, state: "draft" },
  ]);
  assert.equal(documentMatchesRecord(docs[3], "books", "invoices", "42"), false);
});

test("filterHistoryHitsForRecord keeps only hits for the requested record ID", () => {
  const hits = [
    { id: "42", version: 1 },
    { id: "420", version: 1 },
    { record_id: 42, version: 2 },
  ];
  assert.deepEqual(filterHistoryHitsForRecord(hits, "42").map((hit) => hit.version), [1, 2]);
});

test("document revisions keep issued numbers independent of saved and discarded drafts", () => {
  const history = [
    { document_version: 1, first_revision: 1, last_revision: 2, finalized: true },
    { document_version: 2, first_revision: 5, last_revision: 6, finalized: false },
  ];
  assert.deepEqual(documentHistory(history), [
    { version: 2, revision: 6, draft: 2, drafts: [{ revision: 5, draft: 1 }] },
    { version: 1, revision: 2, draft: null, drafts: [{ revision: 1, draft: 1 }] },
  ]);
  assert.equal(documentActions(history, 1, false).output, false);
  assert.deepEqual(documentActions(history, 2, false), { output: true, edit: false, discard: false, correct: false });
  assert.equal(documentActions(history, 5, false).edit, false);
  assert.deepEqual(documentActions(history, 6, false), { output: false, edit: true, discard: true, correct: false });
  history[1].finalized = true;
  assert.equal(documentActions(history, 6, false).correct, true);
  assert.deepEqual(documentActions(history, 6, true), { output: true, edit: false, discard: false, correct: false });
  assert.equal(documentActions([], 6, false).output, false);
});

test("document history groups earlier drafts newest first and omits empty expanders", () => {
  const versions = documentHistory([
    { document_version: 1, first_revision: 1, last_revision: 1, finalized: true },
    { document_version: 2, first_revision: 4, last_revision: 6, finalized: true },
  ]);
  assert.deepEqual(versions, [
    { version: 2, revision: 6, draft: null, drafts: [{ revision: 5, draft: 2 }, { revision: 4, draft: 1 }] },
    { version: 1, revision: 1, draft: null, drafts: [] },
  ]);
});
