import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import { isRendererBusy, loadDocumentOutput, readDocumentFile } from "./documentOutput.ts";
import { DocumentState, documentStatus, openedListEntry, type DocumentSnapshot } from "./documentSnapshot.ts";
import type { DocumentDraft, DocumentVersions, IssuedVersion } from "./recordDocuments.ts";

const {
  activeDraft,
  documentActions,
  documentHistory,
  documentListStatus,
  documentProfile,
  documentRoute,
  hasSharedSource,
  listView,
  mayEditDocument,
  openDocumentView,
  selectableDocumentProfiles,
} = loadSource("documents/lib/recordDocuments") as typeof import("./recordDocuments.ts");

const issuedVersion = (document_version: number, first_revision: number, issued_revision: number, template_version?: number): IssuedVersion =>
  ({ document_version, first_revision, issued_revision, template_version });
const draftOf = (prospective_version: number, first_revision: number, document_revision: number): DocumentDraft =>
  ({ prospective_version, first_revision, document_revision, draft_revision: document_revision - first_revision + 1 });

test("only the renderer busy signal offers a PDF retry", () => {
  const busy = { kind: "document-renderer-busy", code: 8 };
  assert.ok(isRendererBusy(busy));
  assert.ok(isRendererBusy(JSON.stringify(busy)));
  for (const cause of [
    { kind: "grpc", code: 8, message: "PDF too large" },
    { kind: "grpc", code: 14, i18n_key: "server-document-renderer-busy" },
    "PDF generation is temporarily unavailable. Please try again.",
    new Error("Missing font"), null,
  ]) assert.equal(isRendererBusy(cause), false);
});

test("shared invoice documents use a template profile and keep the original invoice as their source", () => {
  const tree = {
    profiles: ["global", "2026", "2027", "Stock"].map(name => ({ name })),
    shared_profile_name: "global",
    enabled_modules: {
      global: { module_ids: ["einvoicing"] },
      "2026": { module_ids: ["documents"] },
      "2027": { module_ids: ["documents"] },
      Stock: { module_ids: ["inventory"] },
    },
  };
  assert.equal(documentProfile(tree, "global", "2026"), "2026");
  assert.equal(documentProfile(tree, "global", "Stock"), "");
  assert.equal(documentProfile(tree, "2026", "2026"), "2026");
  assert.equal(documentProfile(tree, "2026", "2027"), "", "another profile needs a switch first");
  assert.equal(documentProfile(tree, "global", "global"), "", "global never picks a year");
  const invoice = { source_records: [{ profile_name: "global", table_name: "einvoices", record_id: "1" }] };
  assert.ok(mayEditDocument(invoice, [{ object: "data:global/einvoices", action: "update" }]));
  assert.ok(!mayEditDocument(invoice, [{ object: "data:2026/einvoices", action: "update" }]));
  assert.ok(!mayEditDocument(invoice, [{ object: "data:global/einvoices", action: "read" }]));
});

test("global offers only the profiles that can own documents", () => {
  const documents = { module_ids: ["documents"] };
  const tree = {
    profiles: ["global", "2026", "Stock", "constructor", "2027"].map(name => ({ name })),
    shared_profile_name: "global",
    enabled_modules: { global: documents, "2026": documents, Stock: { module_ids: ["inventory"] }, "2027": documents },
  };
  assert.deepEqual(selectableDocumentProfiles(tree), ["2026", "2027"], "never global, also when it has the module");
  for (const profile of selectableDocumentProfiles(tree)) assert.equal(documentProfile(tree, profile, profile), profile);
  assert.deepEqual(selectableDocumentProfiles({ ...tree, shared_profile_name: undefined }), ["2026", "2027"]);
  assert.deepEqual(selectableDocumentProfiles({ ...tree, enabled_modules: { Stock: { module_ids: ["inventory"] } } }), []);
  assert.deepEqual(selectableDocumentProfiles({ profiles: tree.profiles }), []);
  assert.deepEqual(selectableDocumentProfiles(undefined), []);
});

test("only a document made from a shared record is marked as global", () => {
  const shared = { profile_name: "global", table_name: "einvoices", record_id: "1" };
  const own = { profile_name: "2026", table_name: "orders", record_id: "2" };
  assert.equal(hasSharedSource({ source_records: [shared, own] }, "global"), true);
  assert.equal(hasSharedSource({ source_records: [own, shared] }, "global"), false, "a linked shared record is not the source");
  assert.equal(hasSharedSource({ source_records: [] }, "global"), false);
  assert.equal(hasSharedSource({ source_records: [{ ...shared, profile_name: "" }] }, ""), false, "the shared profile is not known yet");
});

test("a document of a record opens in its own year without pinning a revision", () => {
  const route = new URL(documentRoute("A & B", "9007199254740993"), "https://example.test");
  assert.equal(route.pathname, "/documents");
  assert.deepEqual(Object.fromEntries(route.searchParams), { profile: "A & B", document: "9007199254740993" });
});

test("the draft filter includes pending drafts without counting an initial draft as issued", () => {
  const pending = documentListStatus("issued", { draft: draftOf(2, 4, 5) });
  assert.equal(pending.pendingDraft, true);
  assert.equal(pending.matches("draft"), true);
  assert.equal(pending.matches("issued"), true);
  assert.equal(documentListStatus("draft").matches("issued"), false);
  assert.equal(documentListStatus("issued", { draft: null }).matches("draft"), false);
});

test("review opens the pending draft while issued results pin the displayed revision", () => {
  const draft = draftOf(2, 5, 7);
  assert.equal(listView("draft", { document_revision: 7, draft }, "all"), "draft");
  assert.equal(listView("issued", { document_revision: 4, draft }, "draft"), "draft");
  assert.equal(listView("issued", { document_revision: 4, draft }, "issued"), 4);
  assert.equal(listView("issued", { document_revision: 4, draft }, "all"), 4);
});

test("only the latest initial draft can be issued and none of its revisions can be printed or discarded", () => {
  assert.equal(activeDraft({ draft: draftOf(1, 1, 1) }), 1);
  const document = { issued_versions: [], draft: draftOf(1, 1, 2) };
  assert.equal(activeDraft(document), 2);
  assert.deepEqual(documentActions(document, 1, false), {
    output: false, issue: false, applyTemplate: false, archive: false, historical: true, openDraft: true, openIssued: false,
  });
  assert.deepEqual(documentActions(document, 2, false), {
    output: false, issue: true, applyTemplate: true, archive: false, historical: false, openDraft: false, openIssued: false,
  });
});

test("document revisions keep issued numbers independent of saved and discarded drafts", () => {
  const document = { issued_versions: [issuedVersion(1, 1, 2)], draft: draftOf(2, 5, 6) };
  assert.deepEqual(documentHistory(document), [
    { version: 2, revision: 6, draft: 2, templateVersion: null, drafts: [{ revision: 5, draft: 1 }] },
    { version: 1, revision: 2, draft: null, templateVersion: null, drafts: [{ revision: 1, draft: 1 }] },
  ]);
  assert.equal(documentActions(document, 1, false).output, false);
  assert.deepEqual(documentActions(document, 2, false), {
    output: true, issue: false, applyTemplate: false, archive: true, historical: false, openDraft: true, openIssued: false,
  });
  assert.equal(documentActions(document, 5, false).issue, false);
  assert.deepEqual(documentActions(document, 6, false), {
    output: false, issue: true, applyTemplate: true, archive: false, historical: false, openDraft: false, openIssued: true,
  });
  const issued = { issued_versions: [issuedVersion(1, 1, 2), issuedVersion(2, 5, 6)], draft: null };
  assert.equal(documentActions(issued, 6, false).archive, true);
  assert.equal(activeDraft(issued), undefined);
  assert.deepEqual(documentActions(issued, 2, false), {
    output: true, issue: false, applyTemplate: false, archive: true, historical: true, openDraft: false, openIssued: true,
  });
  assert.deepEqual(documentActions(issued, 6, true), {
    output: true, issue: false, applyTemplate: true, archive: false, historical: false, openDraft: false, openIssued: false,
  });
  assert.equal(documentActions({ issued_versions: [] }, 6, false).output, false);
});

test("document history groups earlier drafts newest first and omits empty expanders", () => {
  const versions = documentHistory({ issued_versions: [issuedVersion(1, 1, 1), issuedVersion(2, 4, 6)] });
  assert.deepEqual(versions, [
    { version: 2, revision: 6, draft: null, templateVersion: null, drafts: [{ revision: 5, draft: 2 }, { revision: 4, draft: 1 }] },
    { version: 1, revision: 1, draft: null, templateVersion: null, drafts: [] },
  ]);
});

test("history shows the layout each issue used", () => {
  const versions = documentHistory({ issued_versions: [
    issuedVersion(1, 1, 2, 1), issuedVersion(2, 3, 3, 1), issuedVersion(3, 5, 5, 2), issuedVersion(4, 6, 9, 3),
  ] });
  assert.deepEqual(versions.map((issue) => [issue.version, issue.templateVersion]), [
    [4, 3], [3, 2], [2, 1], [1, 1],
  ]);
});

test("editors refresh only the working head while pinned and read-only views never refresh", async () => {
  const issued_versions = [issuedVersion(1, 1, 2)];
  const issued = { issued_versions, draft: draftOf(2, 3, 4), document_revision: 2 };
  const draft = { ...issued, document_revision: 4 };
  const refreshed = { issued_versions, draft: draftOf(2, 3, 5), document_revision: 5 };
  const read = async (revision?: number) => revision === 4 ? draft : issued;
  const calls: number[] = [];
  const refresh = async (revision: number) => { calls.push(revision); return refreshed; };
  assert.equal(await openDocumentView(undefined, read, () => false, refresh), issued);
  assert.equal(await openDocumentView(4, read, () => true, refresh), draft);
  assert.equal(await openDocumentView("draft", read, () => false, refresh), draft);
  assert.deepEqual(calls, []);
  assert.deepEqual(await openDocumentView(undefined, read, () => true, refresh), { ...issued, draft: refreshed.draft });
  assert.equal(await openDocumentView("draft", read, () => true, refresh), refreshed);
  assert.deepEqual(calls, [4, 4]);
  assert.equal(documentActions(refreshed, 4, false).issue, false);
  assert.equal(documentActions(refreshed, 5, false).issue, true);
});

test("an editor opens the closing draft even when the previous copy looks identical", async () => {
  const issued: DocumentSnapshot = {
    document_id: "9", state: DocumentState.Issued, document_revision: 1, document_version: 1,
    draft_revision: 0, template_revision_id: "7", archive_entry_id: "31", data_json: '{"number":"1508"}',
    issued_versions: [issuedVersion(1, 1, 1)],
    source_records: [], created_at: "", updated_at: "",
  };
  const closing: DocumentSnapshot = {
    ...issued, state: DocumentState.Draft, document_revision: 2, document_version: 2, draft_revision: 1,
    archive_entry_id: null, issue_closure: {
      state_column: "State", when_state: "f", posting_table: "decisions",
      link_column: "Order", posting_column: "Value", final_state: "fs",
    },
    draft: draftOf(2, 2, 2),
  };
  const read = async (revision?: number) => revision === 2 ? closing : issued;
  const opened = await openDocumentView(undefined, read, () => true, async () => closing);
  assert.equal(opened, closing);
  const actions = documentActions(closing, closing.document_revision, false);
  assert.ok(actions.issue && actions.openIssued && !actions.output);
  assert.equal(await openDocumentView(1, read, () => true, async () => closing), issued);
  assert.equal(await openDocumentView(undefined, read, () => false, async () => closing), issued);
  const pending = openedListEntry(issued, closing);
  assert.equal(pending.archive_entry_id, issued.archive_entry_id);
  const concurrent = await openDocumentView(undefined, async (revision) => revision === 2 ? closing : pending,
    () => true, async () => { throw JSON.stringify({ kind: "grpc", code: 10 }); });
  assert.equal(concurrent, closing);
});

test("opening the first draft refreshes once and a reverted draft returns to the issued document", async () => {
  const draft: DocumentVersions & { document_revision: number } = { issued_versions: [], draft: draftOf(1, 1, 3), document_revision: 3 };
  const issued: typeof draft = { issued_versions: [issuedVersion(1, 1, 3)], draft: null, document_revision: 3 };
  const calls: number[] = [];
  const pending = { ...issued, draft: draftOf(2, 4, 4) };
  const refresh = async (revision: number) => { calls.push(revision); return revision === 3 ? draft : issued; };
  assert.equal(await openDocumentView(undefined, async () => draft, () => true, refresh), draft);
  assert.equal(await openDocumentView("draft", async () => pending, () => true, refresh), issued);
  assert.deepEqual(calls, [3, 4]);
});

test("a LOOKUP change on an archived issue opens a draft only on request and keeps the issue in the list", async () => {
  const issue: DocumentSnapshot = {
    document_id: "9007199254740993", state: DocumentState.Issued, document_revision: 4,
    document_version: 1, draft_revision: 0, template_revision_id: "1", archive_entry_id: "25",
    issued_versions: [issuedVersion(1, 1, 4)],
    data_json: '{"city":"Bratislava"}', source_records: [], created_at: "", updated_at: "",
  };
  const draft: DocumentSnapshot = {
    ...issue, state: DocumentState.Draft, document_revision: 5, document_version: 2, draft_revision: 1,
    data_json: '{"city":"Prague"}', archive_entry_id: null,
    draft: draftOf(2, 5, 5),
  };
  const refresh = async (revision: number) => { assert.equal(revision, 4); return draft; };
  const opened = await openDocumentView(undefined, async () => issue, () => true, refresh);
  assert.ok(opened);
  assert.deepEqual(opened, { ...issue, draft: draft.draft });
  assert.equal(documentStatus(opened), "issued");
  assert.equal(documentListStatus(documentStatus(opened), opened).pendingDraft, true);
  assert.equal(documentActions(opened, 4, true).archive, false);
  assert.equal(documentActions(opened, 4, true).output, true);
  assert.equal(await openDocumentView("draft", async () => issue, () => true, refresh), draft);
  assert.equal(documentActions(draft, 5, false).issue, true);
  assert.deepEqual(openedListEntry(issue, draft), opened);
  assert.equal(openedListEntry(opened, issue), issue);
});

test("a refresh failure leaves the last issue readable and does not present a stale draft for review", async () => {
  const issue = { issued_versions: [issuedVersion(1, 1, 2)], document_revision: 2 };
  const error = new Error("source unavailable");
  const refresh = async () => { throw error; };
  const warnings: unknown[] = [];
  assert.equal(await openDocumentView(undefined, async () => issue, () => true, refresh, (cause) => warnings.push(cause)), issue);
  assert.deepEqual(warnings, [error]);
  await assert.rejects(openDocumentView("draft", async () => issue, () => true, refresh), error);
});

test("binary document responses preserve line breaks and arbitrary PDF bytes", () => {
  const text = "Číslo 123\r\n\n";
  const warnings = ["Chýbajú údaje: číslo faktúry, dátum splatnosti"];
  const pdf = Uint8Array.of(37, 80, 68, 70, 10, 0, 255);
  const header = new TextEncoder().encode(JSON.stringify({ text, pages: 2, compiler_version: "0.14", warnings }) + "\n");
  const buffer = new Uint8Array(header.length + pdf.length);
  buffer.set(header);
  buffer.set(pdf, header.length);
  assert.deepEqual(readDocumentFile(buffer.buffer), { text, pdf, pages: 2, compiler_version: "0.14", warnings });
  assert.throws(() => readDocumentFile(new ArrayBuffer(0)), /metadata/);
  const empty = new TextEncoder().encode('{"text":null}\n');
  assert.throws(() => readDocumentFile(empty.buffer), /PDF/);
});

test("issued PDF and text use the original bytes without a template or rendering fallback", async () => {
  const issue = { state: DocumentState.Issued, document_id: "9007199254740993", document_revision: 7, data_json: "{}" };
  const pdf = Uint8Array.of(37, 80, 68, 70, 255);
  const text = "Číslo 123\r\n";
  const api = {
    async getDocumentOutput(profile: string, id: string | number, revision: number) {
      assert.deepEqual([profile, id], ["books", issue.document_id]);
      if (revision === 7) return { text: null, pdf, pages: 0, compiler_version: "0.14", warnings: [] };
      if (revision === 9) return { text, pdf, pages: 1, compiler_version: "0.14", warnings: [] };
      if (revision === 10) return { text, pdf: new Uint8Array(), pages: 0, compiler_version: "", warnings: [] };
      throw new Error("missing issued output");
    },
    async renderTextInvoice(): Promise<never> { throw new Error("text re-rendered"); },
    async previewDocumentPdf(): Promise<never> { throw new Error("PDF re-rendered"); },
  };
  assert.deepEqual(await loadDocumentOutput(api, "books", issue),
    { kind: "pdf", bytes: pdf, pages: 0 });
  assert.deepEqual(await loadDocumentOutput(api, "books", { ...issue, document_revision: 9 }),
    { kind: "text", text, bytes: new TextEncoder().encode(text), printable: { bytes: pdf, pages: 1 } });
  assert.deepEqual(await loadDocumentOutput(api, "books", { ...issue, document_revision: 10 }),
    { kind: "text", text, bytes: new TextEncoder().encode(text), printable: undefined });
  await assert.rejects(loadDocumentOutput(api, "books", { ...issue, document_revision: 8 }),
    /missing issued output/);
});

test("draft previews only render the reviewed data and never fetch an issued document", async () => {
  const draft = { state: DocumentState.Draft, document_id: "9", document_revision: 8, data_json: '{"quantity":2}' };
  const pdf = Uint8Array.of(37, 80, 68, 70);
  const api = {
    async getDocumentOutput(): Promise<never> { throw new Error("requested a draft output"); },
    async renderTextInvoice(source: string, data: string) { return source + data; },
    async previewDocumentPdf(profile: string, document: { document_id: string; document_revision: number }) {
      assert.deepEqual([profile, document.document_id, document.document_revision], ["books", "9", 8]);
      return { pdf, compiler_version: "0.14", pages: 1, text: null, warnings: ["Chýba kupujúci"] };
    },
  };
  assert.equal(await loadDocumentOutput(api, "books", draft), undefined);
  assert.deepEqual(await loadDocumentOutput(api, "books", draft, { format: "typst", source_code: "layout" }),
    { kind: "draft", pdf, warnings: ["Chýba kupujúci"] });
  assert.deepEqual(await loadDocumentOutput(api, "books", draft, { format: "text", source_code: "layout" }),
    { kind: "text", text: "layout" + draft.data_json, printable: undefined });
});

test("concurrent draft opens read the winning revision without repeating the refresh", async () => {
  const snapshot = (revision: number) => ({
    issued_versions: [], draft: draftOf(1, 1, revision), document_revision: revision,
  });
  const reads = [snapshot(1), snapshot(2)];
  let attempts = 0;
  const opened = await openDocumentView("draft", async () => reads.shift() ?? null, () => true, async () => {
    attempts += 1;
    throw JSON.stringify({ kind: "grpc", code: 10 });
  });
  assert.equal(opened?.document_revision, 2);
  assert.equal(attempts, 1);
});
