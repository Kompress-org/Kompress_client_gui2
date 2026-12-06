import assert from "node:assert/strict";
import test from "node:test";
import {
  documentMatchesRecord,
  filterDocumentsForRecord,
  filterHistoryHitsForRecord,
} from "./recordDocuments.ts";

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
