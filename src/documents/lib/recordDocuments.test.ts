import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import { isRendererBusy, loadDocumentOutput, readDocumentFile } from "./documentOutput.ts";
import { DocumentState, documentStatus, openedListEntry, type DocumentSnapshot } from "./documentSnapshot.ts";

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
  const draft = { document_version: 2, first_revision: 4, last_revision: 5, finalized: false };
  const pending = documentListStatus("finalized", [draft]);
  assert.equal(pending.pendingDraft, true);
  assert.equal(pending.matches("draft"), true);
  assert.equal(pending.matches("finalized"), true);
  assert.equal(documentListStatus("draft").matches("finalized"), false);
  assert.equal(documentListStatus("finalized", []).matches("draft"), false);
});

test("review opens the pending draft while issued results pin the displayed revision", () => {
  const history = [
    { document_version: 1, first_revision: 1, last_revision: 4, finalized: true },
    { document_version: 2, first_revision: 5, last_revision: 7, finalized: false },
  ];
  assert.equal(listView("draft", 7, history, "all"), "draft");
  assert.equal(listView("finalized", 4, history, "draft"), "draft");
  assert.equal(listView("finalized", 4, history, "finalized"), 4);
  assert.equal(listView("finalized", 4, history, "all"), 4);
});

test("only the latest initial draft can be issued and none of its revisions can be printed or discarded", () => {
  const history = [{ document_version: 1, first_revision: 1, last_revision: 1, finalized: false }];
  assert.equal(activeDraft(history), 1);
  history[0].last_revision = 2;
  assert.equal(activeDraft(history), 2);
  assert.deepEqual(documentActions(history, 1, false), {
    output: false, issue: false, applyTemplate: false, archive: false, historical: true, openDraft: true, openIssued: false,
  });
  assert.deepEqual(documentActions(history, 2, false), {
    output: false, issue: true, applyTemplate: true, archive: false, historical: false, openDraft: false, openIssued: false,
  });
});

test("document revisions keep issued numbers independent of saved and discarded drafts", () => {
  const history = [
    { document_version: 1, first_revision: 1, last_revision: 2, finalized: true },
    { document_version: 2, first_revision: 5, last_revision: 6, finalized: false },
  ];
  assert.deepEqual(documentHistory(history), [
    { version: 2, revision: 6, draft: 2, templateVersion: null, drafts: [{ revision: 5, draft: 1 }] },
    { version: 1, revision: 2, draft: null, templateVersion: null, drafts: [{ revision: 1, draft: 1 }] },
  ]);
  assert.equal(documentActions(history, 1, false).output, false);
  assert.deepEqual(documentActions(history, 2, false), {
    output: true, issue: false, applyTemplate: false, archive: true, historical: false, openDraft: true, openIssued: false,
  });
  assert.equal(documentActions(history, 5, false).issue, false);
  assert.deepEqual(documentActions(history, 6, false), {
    output: false, issue: true, applyTemplate: true, archive: false, historical: false, openDraft: false, openIssued: true,
  });
  history[1].finalized = true;
  assert.equal(documentActions(history, 6, false).archive, true);
  assert.equal(activeDraft(history), undefined);
  assert.deepEqual(documentActions(history, 2, false), {
    output: true, issue: false, applyTemplate: false, archive: true, historical: true, openDraft: false, openIssued: true,
  });
  assert.deepEqual(documentActions(history, 6, true), {
    output: true, issue: false, applyTemplate: true, archive: false, historical: false, openDraft: false, openIssued: false,
  });
  assert.equal(documentActions([], 6, false).output, false);
});

test("document history groups earlier drafts newest first and omits empty expanders", () => {
  const versions = documentHistory([
    { document_version: 1, first_revision: 1, last_revision: 1, finalized: true },
    { document_version: 2, first_revision: 4, last_revision: 6, finalized: true },
  ]);
  assert.deepEqual(versions, [
    { version: 2, revision: 6, draft: null, templateVersion: null, drafts: [{ revision: 5, draft: 2 }, { revision: 4, draft: 1 }] },
    { version: 1, revision: 1, draft: null, templateVersion: null, drafts: [] },
  ]);
});

test("history shows the layout each issue used", () => {
  const versions = documentHistory([
    { document_version: 1, first_revision: 1, last_revision: 2, finalized: true, template_version: 1 },
    { document_version: 2, first_revision: 3, last_revision: 3, finalized: true, template_version: 1 },
    { document_version: 3, first_revision: 5, last_revision: 5, finalized: true, template_version: 2 },
    { document_version: 4, first_revision: 6, last_revision: 9, finalized: true, template_version: 3 },
  ]);
  assert.deepEqual(versions.map((issue) => [issue.version, issue.templateVersion]), [
    [4, 3], [3, 2], [2, 1], [1, 1],
  ]);
});

test("editors refresh only the working head while pinned and read-only views never refresh", async () => {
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
  assert.equal(await openDocumentView(undefined, read, () => false, refresh), issued);
  assert.equal(await openDocumentView(4, read, () => true, refresh), draft);
  assert.equal(await openDocumentView("draft", read, () => false, refresh), draft);
  assert.deepEqual(calls, []);
  assert.deepEqual(await openDocumentView(undefined, read, () => true, refresh), { ...issued, history: refreshed.history });
  assert.equal(await openDocumentView("draft", read, () => true, refresh), refreshed);
  assert.deepEqual(calls, [4, 4]);
  assert.equal(documentActions(refreshed.history, 4, false).issue, false);
  assert.equal(documentActions(refreshed.history, 5, false).issue, true);
});

test("an editor opens the closing draft even when the previous copy looks identical", async () => {
  const issued: DocumentSnapshot = {
    document_id: "9", state: DocumentState.Finalized, version_number: 1, document_version: 1,
    draft_version: 0, template_version_id: "7", archive_entry_id: "31", data_json: '{"number":"1508"}',
    history: [{ document_version: 1, first_revision: 1, last_revision: 1, finalized: true }],
    source_records: [], created_at: "", updated_at: "",
  };
  const closing: DocumentSnapshot = {
    ...issued, state: DocumentState.Draft, version_number: 2, document_version: 2, draft_version: 1,
    archive_entry_id: null, issue_closure: {
      state_column: "State", when_state: "f", posting_table: "decisions",
      link_column: "Order", posting_column: "Value", final_state: "fs",
    },
    history: [...issued.history, { document_version: 2, first_revision: 2, last_revision: 2, finalized: false }],
  };
  const read = async (version?: number) => version === 2 ? closing : issued;
  const opened = await openDocumentView(undefined, read, () => true, async () => closing);
  assert.equal(opened, closing);
  const actions = documentActions(closing.history, closing.version_number, false);
  assert.ok(actions.issue && actions.openIssued && !actions.output);
  assert.equal(await openDocumentView(1, read, () => true, async () => closing), issued);
  assert.equal(await openDocumentView(undefined, read, () => false, async () => closing), issued);
  const pending = openedListEntry(issued, closing);
  assert.equal(pending.archive_entry_id, issued.archive_entry_id);
  const concurrent = await openDocumentView(undefined, async (version) => version === 2 ? closing : pending,
    () => true, async () => { throw JSON.stringify({ kind: "grpc", code: 10 }); });
  assert.equal(concurrent, closing);
});

test("opening the first draft refreshes once and a reverted draft returns to the issued document", async () => {
  const draft = { history: [{ document_version: 1, first_revision: 1, last_revision: 3, finalized: false }], version_number: 3 };
  const issued = { history: [{ ...draft.history[0], finalized: true }], version_number: 3 };
  const calls: number[] = [];
  const pending = { ...issued, history: [...issued.history, { document_version: 2, first_revision: 4, last_revision: 4, finalized: false }] };
  const refresh = async (version: number) => { calls.push(version); return version === 3 ? draft : issued; };
  assert.equal(await openDocumentView(undefined, async () => draft, () => true, refresh), draft);
  assert.equal(await openDocumentView("draft", async () => pending, () => true, refresh), issued);
  assert.deepEqual(calls, [3, 4]);
});

test("a LOOKUP change on an archived issue opens a draft only on request and keeps the issue in the list", async () => {
  const issue: DocumentSnapshot = {
    document_id: "9007199254740993", state: DocumentState.Finalized, version_number: 4,
    document_version: 1, draft_version: 0, template_version_id: "1", archive_entry_id: "25",
    history: [{ document_version: 1, first_revision: 1, last_revision: 4, finalized: true }],
    data_json: '{"city":"Bratislava"}', source_records: [], created_at: "", updated_at: "",
  };
  const draft: DocumentSnapshot = {
    ...issue, state: DocumentState.Draft, version_number: 5, document_version: 2, draft_version: 1,
    data_json: '{"city":"Prague"}', archive_entry_id: null,
    history: [...issue.history, { document_version: 2, first_revision: 5, last_revision: 5, finalized: false }],
  };
  const refresh = async (version: number) => { assert.equal(version, 4); return draft; };
  const opened = await openDocumentView(undefined, async () => issue, () => true, refresh);
  assert.ok(opened);
  assert.deepEqual(opened, { ...issue, history: draft.history });
  assert.equal(documentStatus(opened), "finalized");
  assert.equal(documentListStatus(documentStatus(opened), opened.history).pendingDraft, true);
  assert.equal(documentActions(opened.history, 4, true).archive, false);
  assert.equal(documentActions(opened.history, 4, true).output, true);
  assert.equal(await openDocumentView("draft", async () => issue, () => true, refresh), draft);
  assert.equal(documentActions(draft.history, 5, false).issue, true);
  assert.deepEqual(openedListEntry(issue, draft), opened);
  assert.equal(openedListEntry(opened, issue), issue);
});

test("a refresh failure leaves the last issue readable and does not present a stale draft for review", async () => {
  const issue = { history: [{ document_version: 1, first_revision: 1, last_revision: 2, finalized: true }], version_number: 2 };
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
  const issue = { state: DocumentState.Finalized, document_id: "9007199254740993", version_number: 7, data_json: "{}" };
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
  assert.deepEqual(await loadDocumentOutput(api, "books", { ...issue, version_number: 9 }),
    { kind: "text", text, bytes: new TextEncoder().encode(text), printable: { bytes: pdf, pages: 1 } });
  assert.deepEqual(await loadDocumentOutput(api, "books", { ...issue, version_number: 10 }),
    { kind: "text", text, bytes: new TextEncoder().encode(text), printable: undefined });
  await assert.rejects(loadDocumentOutput(api, "books", { ...issue, version_number: 8 }),
    /missing issued output/);
});

test("draft previews only render the reviewed data and never fetch an issued document", async () => {
  const draft = { state: DocumentState.Draft, document_id: "9", version_number: 8, data_json: '{"quantity":2}' };
  const pdf = Uint8Array.of(37, 80, 68, 70);
  const api = {
    async getDocumentOutput(): Promise<never> { throw new Error("requested a draft output"); },
    async renderTextInvoice(source: string, data: string) { return source + data; },
    async previewDocumentPdf(profile: string, revision: { document_id: string; version_number: number }) {
      assert.deepEqual([profile, revision.document_id, revision.version_number], ["books", "9", 8]);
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
