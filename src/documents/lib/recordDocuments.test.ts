import assert from "node:assert/strict";
import test from "node:test";
import {
  activeDraft,
  documentActions,
  documentHistory,
  documentListStatus,
  documentMatchesRecord,
  documentRevision,
  filterDocumentsForRecord,
  filterHistoryHitsForRecord,
  openDocumentView,
  recordDocumentRoute,
} from "./recordDocuments.ts";

test("the Documents button opens the selected record without pinning a revision", () => {
  const route = new URL(recordDocumentRoute("A & B", "invoices", "9007199254740993"), "https://example.test");
  assert.equal(route.pathname, "/documents");
  assert.deepEqual(Object.fromEntries(route.searchParams), {
    lookup: "1", profile: "A & B", table: "invoices", record: "9007199254740993",
  });
});

test("saved document links resolve the issued snapshot even after further saves and corrections", () => {
  const history = [
    { document_version: 1, first_revision: 1, last_revision: 3, finalized: true },
    { document_version: 2, first_revision: 6, last_revision: 8, finalized: true },
    { document_version: 3, first_revision: 9, last_revision: 10, finalized: false },
  ];
  assert.equal(recordDocumentRoute("books", "doc_runs", "42"), "/documents?profile=books&document=42");
  assert.equal(recordDocumentRoute("books", "doc_runs", "42", 1), "/documents?profile=books&document=42&issue=1");
  assert.equal(documentRevision(history, { issue: 1 }), 3);
  assert.equal(documentRevision(history, { issue: 2 }), 8);
  assert.equal(documentRevision(history, { issue: 3 }), undefined);
  assert.equal(documentRevision(history, "draft"), 10);
  assert.equal(documentRevision(history, 2), 2);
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

test("the draft filter includes pending corrections without counting an initial draft as issued", () => {
  const draft = { document_version: 2, first_revision: 4, last_revision: 5, finalized: false };
  const pending = documentListStatus("finalized", [draft]);
  assert.equal(pending.pendingDraft, true);
  assert.equal(pending.matches("draft"), true);
  assert.equal(pending.matches("finalized"), true);
  assert.equal(documentListStatus("draft").matches("finalized"), false);
  assert.equal(documentListStatus("finalized", []).matches("draft"), false);
  assert.equal(documentListStatus("archived").matches("draft"), false);
});

test("only the latest initial draft can be issued and none of its revisions can be printed or discarded", () => {
  const history = [{ document_version: 1, first_revision: 1, last_revision: 1, finalized: false }];
  assert.equal(activeDraft(history), 1);
  history[0].last_revision = 2;
  assert.equal(activeDraft(history), 2);
  assert.deepEqual(documentActions(history, 1, false), {
    output: false, issue: false, archive: false, historical: true, openDraft: true, openIssued: false,
  });
  assert.deepEqual(documentActions(history, 2, false), {
    output: false, issue: true, archive: false, historical: false, openDraft: false, openIssued: false,
  });
});

test("document revisions keep issued numbers independent of saved and discarded drafts", () => {
  const history = [
    { document_version: 1, first_revision: 1, last_revision: 2, finalized: true },
    { document_version: 2, first_revision: 5, last_revision: 6, finalized: false },
  ];
  assert.deepEqual(documentHistory(history), [
    { version: 2, revision: 6, draft: 2, recordVersion: null, templateVersion: null, drafts: [{ revision: 5, draft: 1 }] },
    { version: 1, revision: 2, draft: null, recordVersion: null, templateVersion: null, drafts: [{ revision: 1, draft: 1 }] },
  ]);
  assert.equal(documentActions(history, 1, false).output, false);
  assert.deepEqual(documentActions(history, 2, false), {
    output: true, issue: false, archive: false, historical: false, openDraft: true, openIssued: false,
  });
  assert.equal(documentActions(history, 5, false).issue, false);
  assert.deepEqual(documentActions(history, 6, false), {
    output: false, issue: true, archive: false, historical: false, openDraft: false, openIssued: true,
  });
  history[1].finalized = true;
  assert.equal(documentActions(history, 6, false).archive, true);
  assert.equal(activeDraft(history), undefined);
  assert.deepEqual(documentActions(history, 2, false), {
    output: true, issue: false, archive: false, historical: true, openDraft: false, openIssued: true,
  });
  assert.deepEqual(documentActions(history, 6, true), {
    output: true, issue: false, archive: false, historical: false, openDraft: false, openIssued: false,
  });
  assert.equal(documentActions([], 6, false).output, false);
});

test("document history groups earlier drafts newest first and omits empty expanders", () => {
  const versions = documentHistory([
    { document_version: 1, first_revision: 1, last_revision: 1, finalized: true },
    { document_version: 2, first_revision: 4, last_revision: 6, finalized: true },
  ]);
  assert.deepEqual(versions, [
    { version: 2, revision: 6, draft: null, recordVersion: null, templateVersion: null, drafts: [{ revision: 5, draft: 2 }, { revision: 4, draft: 1 }] },
    { version: 1, revision: 1, draft: null, recordVersion: null, templateVersion: null, drafts: [] },
  ]);
});

test("history shows the record and layout each issue used, even when only one changed", () => {
  const versions = documentHistory([
    { document_version: 1, first_revision: 1, last_revision: 2, finalized: true, row_version: "1", template_version: 1 },
    { document_version: 2, first_revision: 3, last_revision: 3, finalized: true, row_version: "2", template_version: 1 },
    { document_version: 3, first_revision: 5, last_revision: 5, finalized: true, row_version: "2", template_version: 2 },
    { document_version: 4, first_revision: 6, last_revision: 9, finalized: true, row_version: "3", template_version: 3 },
  ]);
  assert.deepEqual(versions.map((issue) => [issue.version, issue.recordVersion, issue.templateVersion]), [
    [4, "3", 3], [3, "2", 2], [2, "2", 1], [1, "1", 1],
  ]);
});

test("opening an editable draft previews refreshed input while ordinary opens and pinned reads stay fixed", async () => {
  const history = [
    { document_version: 1, first_revision: 1, last_revision: 2, finalized: true },
    { document_version: 2, first_revision: 3, last_revision: 4, finalized: false },
  ];
  const issued = { history, version_number: 2 };
  const draft = { history, version_number: 4 };
  const refreshed = { history: [history[0], { ...history[1], last_revision: 5 }], version_number: 5 };
  const read = async (version?: number) => version === 4 ? draft : issued;
  const calls: number[] = [];
  const refresh = async (version: number) => { calls.push(version); return refreshed; };
  assert.equal(await openDocumentView(undefined, read, () => true, refresh), issued);
  assert.equal(await openDocumentView({ issue: 1 }, read, () => true, refresh), issued);
  assert.equal(await openDocumentView(4, read, () => true, refresh), draft);
  assert.equal(await openDocumentView("draft", read, () => false, refresh), draft);
  assert.deepEqual(calls, []);
  assert.equal(await openDocumentView("draft", read, () => true, refresh), refreshed);
  assert.deepEqual(calls, [4]);
  assert.equal(documentActions(refreshed.history, 4, false).issue, false);
  assert.equal(documentActions(refreshed.history, 5, false).issue, true);
});

test("opening the first draft refreshes once and a reverted draft returns to the issued document", async () => {
  const draft = { history: [{ document_version: 1, first_revision: 1, last_revision: 3, finalized: false }], version_number: 3 };
  const issued = { history: [{ ...draft.history[0], finalized: true }], version_number: 3 };
  const calls: number[] = [];
  const refresh = async (version: number) => { calls.push(version); return draft; };
  assert.equal(await openDocumentView(undefined, async () => draft, () => true, refresh), draft);
  assert.equal(await openDocumentView("draft", async () => issued, () => true, refresh), issued);
  assert.equal(await openDocumentView({ issue: 99 }, async () => issued, () => true, refresh), null);
  assert.deepEqual(calls, [3]);
});

test("concurrent draft opens read the winning revision without repeating the refresh", async () => {
  const snapshot = (version: number) => ({
    history: [{ document_version: 1, first_revision: 1, last_revision: version, finalized: false }],
    version_number: version,
  });
  const reads = [snapshot(1), snapshot(2)];
  let attempts = 0;
  const opened = await openDocumentView("draft", async () => reads.shift() ?? null, () => true, async () => {
    attempts += 1;
    throw JSON.stringify({ kind: "grpc", code: 10 });
  });
  assert.equal(opened?.version_number, 2);
  assert.equal(attempts, 1);
});
