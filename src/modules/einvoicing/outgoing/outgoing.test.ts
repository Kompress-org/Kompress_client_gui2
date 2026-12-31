import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { IssuedInvoice, OutgoingInvoicePreview } from "./api";

const transport = loadSource("shared/api/transport") as typeof import("../../../shared/api/transport");
const { isReadCommand, retryReadCommand } = loadSource("connection_management/recovery") as typeof import("../../../connection_management/recovery");
const { outgoingApi, ManualInvoiceState } = loadSource("modules/einvoicing/outgoing/api") as typeof import("./api");
const { DocumentFormat } = loadSource("modules/einvoicing/printed/model") as typeof import("../printed/model");
const { enterInvoiceYear, issueRequest, reviewInvoice, submitReview, issuedFiles, mayMarkSent, missingFile } =
  loadSource("modules/einvoicing/outgoing/files") as typeof import("./files");
const { isCopy } = loadSource("modules/einvoicing/outgoing/FilePreview") as typeof import("./FilePreview");
const { IssuedDetails } = loadSource("modules/einvoicing/outgoing/IssuedDetails") as typeof import("./IssuedDetails");
const { translate } = loadSource("i18n") as typeof import("../../../i18n");

const id = "9007199254740993";
const record = "9007199254740995";
const template = { profile_name: "year", template_name: "Invoice", template_version_id: "9007199254740997", may_use: true, format: DocumentFormat.PlainText };
const layout = { Template: template };
const pdf = new TextEncoder().encode("%PDF-1.6\nŽilina\n%%EOF\r\n");
const xml = "<Invoice>\r\nŽilina</Invoice>\r\n";
const preview: OutgoingInvoicePreview = {
  pdf, pdf_pages: 2, xml, review_sha256: "version", issue_date: "2027-01-19", issue_date_locked: false, issue_date_source: "", template,
  can_issue: true, requires_validation_override: false, official_validation: null, issues: [], pdf_unavailable: "", xml_unavailable: "",
};
const issued: IssuedInvoice = {
  id, archive_id: "9007199254740999", invoice: { number: "1001", customer: "Northwind", total: null, issue_date: "2027-01-05",
    record_id: record, unreadable: false, source_profile: "year", recipient_participant_id: "", templates: [] },
  issued_at: "2027-01-05T12:00:00Z", issued_by: "Eva", sent_at: "", sent_by: "",
  xml_sha256: "original-xml", pdf_sha256: "original-pdf",
  state: ManualInvoiceState.Issued, draft_kinds: [1, 2],
};
const approvals = { missingFile: false, validationErrors: false };

function binaryResponse({ pdf, ...metadata }: { pdf: Uint8Array; [key: string]: unknown }) {
  const header = new TextEncoder().encode(JSON.stringify({ ...metadata, pdf: [] }) + "\n");
  return Uint8Array.from([...header, ...pdf]).buffer;
}

test("issue confirmation shows the reviewed date without XML and never issues without one", async () => {
  const { ReviewedDate } = loadSource("modules/einvoicing/record_documents/IssueInvoice") as typeof import("../record_documents/IssueInvoice");
  const { configureDateOrder, getDateOrder } = loadSource("shared/temporal/temporal") as typeof import("../../../shared/temporal/temporal");
  const previous = getDateOrder();
  const empty = new Uint8Array();
  const review = { layout, preview: { ...preview, xml: "", pdf: empty }, xml: "", pdf: empty, pdfUnavailable: "", xmlUnavailable: "" };
  const render = () => renderToStaticMarkup(createElement(ReviewedDate, { review, openedFrom: "Zakazka", busy: false, onEdit() {}, onClose() {} }));
  const consent = { ...approvals, missingFile: true };
  try {
    configureDateOrder("day-month-year");
    assert.ok(render().includes("19-01-2027"));
    assert.ok(render().includes(translate("outgoing-edit-date")));
    configureDateOrder("year-month-day");
    assert.ok(render().includes(">2027-01-19</time>"));
    assert.ok(issueRequest("global", record, review, consent));
    review.preview.issue_date = "";
    assert.ok(render().includes(translate("outgoing-date-missing")));
    assert.ok(!render().includes("<time"));
    assert.equal(issueRequest("global", record, review, consent), undefined);
  } finally { configureDateOrder(previous); }
});

test("a date that the order fills in is changed on the order and never on the invoice", () => {
  const { ReviewedDate } = loadSource("modules/einvoicing/record_documents/IssueInvoice") as typeof import("../record_documents/IssueInvoice");
  const render = (issue_date_source: string, openedFrom: string) => renderToStaticMarkup(createElement(ReviewedDate, {
    review: { layout, preview: { ...preview, issue_date_locked: true, issue_date_source }, xml, pdf, pdfUnavailable: "", xmlUnavailable: "" },
    openedFrom, busy: false, onEdit() { assert.fail(); }, onClose() {},
  }));
  const onOrder = render("Zakazka", "Zakazka");
  assert.ok(onOrder.includes(translate("outgoing-edit-date-in", { table: "Zakazka" })) && onOrder.includes("<button"));
  const elsewhere = render("Zakazka", "einvoices");
  assert.ok(elsewhere.includes(translate("field-locked-from-hint", { table: "Zakazka" })) && !elsewhere.includes("<button"));
  const unnamed = render("", "einvoices");
  assert.ok(unnamed.includes(translate("field-summary-locked")) && !unnamed.includes("<button"));
  for (const shown of [onOrder, elsewhere, unnamed]) assert.ok(!shown.includes(translate("outgoing-edit-date")));
});

test("text and Typst use the reviewed server PDF and issue by review hash without uploading files", async t => {
  const calls: [string, unknown][] = [];
  let selected = preview;
  t.mock.method(transport, "invoke", async (command: string, args: unknown) => {
    calls.push([command, args]);
    if (command === "einvoicing_preview_outgoing") return binaryResponse(selected);
    if (command === "einvoicing_issue_outgoing") return issued;
    assert.fail(command);
  });
  for (const format of [DocumentFormat.PlainText, DocumentFormat.Typst]) {
    const chosen = { ...template, format };
    selected = { ...preview, template: chosen, review_sha256: "version-" + format };
    const review = await reviewInvoice("global", record, { Template: chosen });
    assert.deepEqual(review.pdf, pdf);
    assert.equal(review.pdf.buffer.byteLength, pdf.length);
    assert.equal(review.xml, xml);
    assert.equal(review.pages, format === DocumentFormat.PlainText ? 2 : undefined);
    await outgoingApi.issue(issueRequest("global", record, review, approvals)!);
    assert.deepEqual(calls.splice(0), [
      ["einvoicing_preview_outgoing", { profileName: "global", recordId: record, layout: { Template: chosen } }],
      ["einvoicing_issue_outgoing", {
        profileName: "global", recordId: record, layout: { Template: chosen }, reviewSha256: selected.review_sha256,
        acceptValidationErrors: false, confirmMissingFile: false,
      }],
    ]);
  }
});

test("data alone and each single-file issue require missing-file consent separately from validator errors", () => {
  for (const [hasPdf, hasXml, warning] of [
    [false, false, "outgoing-data-only"], [false, true, "outgoing-without-pdf"],
    [true, false, "outgoing-without-xml"], [true, true, undefined],
  ] as const) {
    const review = { layout, preview: { ...preview, requires_validation_override: true }, pdf: hasPdf ? pdf : new Uint8Array(),
      xml: hasXml ? xml : "", pdfUnavailable: "", xmlUnavailable: "" };
    assert.equal(missingFile(review), warning);
    const request = (missingFile: boolean, validationErrors: boolean) =>
      issueRequest("global", record, review, { missingFile, validationErrors });
    assert.equal(request(true, false), undefined);
    if (warning) assert.equal(request(false, true), undefined);
    const allowed = request(!!warning, true)!;
    assert.equal(allowed.confirmMissingFile, !!warning);
    assert.equal(allowed.acceptValidationErrors, true);
    assert.ok(!("pdf" in allowed));
    review.preview.can_issue = false;
    assert.equal(request(true, true), undefined);
    review.preview.can_issue = true;
    review.preview.review_sha256 = "";
    assert.equal(request(true, true), undefined);
  }
});

test("a failed server render keeps XML available and requires explicit issue without PDF", async t => {
  t.mock.method(transport, "invoke", async (command: string) => {
    assert.equal(command, "einvoicing_preview_outgoing");
    return binaryResponse({ ...preview, pdf: new Uint8Array(), pdf_unavailable: "Missing font" });
  });
  const review = await reviewInvoice("global", record, layout);
  assert.equal(review.xml, xml);
  assert.equal(review.pdf.length, 0);
  assert.equal(missingFile(review), "outgoing-without-pdf");
  assert.equal(issueRequest("global", record, review, approvals), undefined);
  const request = issueRequest("global", record, review, { ...approvals, missingFile: true })!;
  assert.equal(request.confirmMissingFile, true);
  assert.ok(!("pdf" in request));
});

test("busy PDF generation offers a manual retry without reconnecting or accepting a missing PDF", async t => {
  const busy = JSON.stringify({ kind: "document-renderer-busy", code: 8 });
  let calls = 0;
  t.mock.method(transport, "invoke", async () => { calls++; throw busy; });
  await assert.rejects(retryReadCommand("einvoicing_preview_outgoing", () => reviewInvoice("global", record, layout), {
    checkCurrent() {},
    wait: async () => assert.fail("busy renderer triggered a connection retry"),
  }), cause => cause === busy);
  assert.equal(calls, 1);
  const { PdfRetry } = loadSource("documents/components/PdfRetry") as typeof import("../../../documents/components/PdfRetry");
  const alert = renderToStaticMarkup(createElement(PdfRetry, { onRetry() {} }));
  assert.ok(alert.includes(translate("server-document-renderer-busy")));
  assert.ok(alert.includes(translate("common-retry")));
  assert.ok(!alert.includes(translate("outgoing-without-pdf")));
});

test("busy issuance retains the review and never repeats the issue request", async t => {
  const busy = JSON.stringify({ kind: "document-renderer-busy", code: 8 });
  const calls: string[] = [];
  t.mock.method(transport, "invoke", async (command: string) => {
    calls.push(command);
    if (command === "einvoicing_preview_outgoing") return binaryResponse(preview);
    throw busy;
  });
  const review = await reviewInvoice("global", record, layout);
  const request = issueRequest("global", record, review, approvals)!;
  await assert.rejects(submitReview(request, () => calls.push("invalidate")), cause => cause === busy);
  assert.deepEqual(calls, ["einvoicing_preview_outgoing", "einvoicing_issue_outgoing"]);
});

function response(issue: IssuedInvoice, bytes: Uint8Array, derived: boolean) {
  return binaryResponse({ issue, xml, pdf: bytes, derived_pdf: derived, derived_xml: derived,
    templates: [template], xml_unavailable: "", pdf_unavailable: "" });
}

test("archived originals retain binary PDF and XML line endings without a render or live record request", async t => {
  const original = Uint8Array.of(37, 10, 0, 128, 255, 13, 10);
  t.mock.method(transport, "invoke", async (command: string, args: unknown) => {
    assert.equal(command, "einvoicing_get_issued");
    assert.deepEqual(args, { profileName: "global", issueId: id, template: null });
    return response(issued, original, false);
  });
  const files = await issuedFiles("global", id);
  assert.deepEqual(files.pdf, original);
  assert.equal(files.pdf.buffer.byteLength, original.length);
  assert.equal(files.xml, xml);
  assert.ok(!isCopy(files, "pdf") && !isCopy(files, "xml"));
  assert.equal(files.templates, undefined, "an archived PDF needs no template");
});

test("a derived PDF cannot replace the original archived invoice", async t => {
  t.mock.method(transport, "invoke", async () => response(issued, pdf, true));
  await assert.rejects(issuedFiles("global", id), { message: translate("outgoing-files-changed") });
});

test("a missing PDF uses the chosen Typst template and frozen issue data for a labelled server copy", async t => {
  const dataOnly = { ...issued, pdf_sha256: "", xml_sha256: "" };
  const typst = { ...template, format: DocumentFormat.Typst };
  t.mock.method(transport, "invoke", async (command: string, args: Record<string, unknown>) => {
    assert.equal(command, "einvoicing_get_issued");
    assert.deepEqual(args, { profileName: "global", issueId: id, template: typst });
    return response(dataOnly, pdf, true);
  });
  const files = await issuedFiles("global", id, typst);
  assert.ok(isCopy(files, "pdf") && isCopy(files, "xml"));
  assert.deepEqual(files.templates, [template]);
  assert.deepEqual(files.pdf, pdf);
  assert.equal(files.xml, xml);
});

test("a missing PDF is never printed with the only template before the person picks it", async t => {
  const dataOnly = { ...issued, pdf_sha256: "", xml_sha256: "" };
  t.mock.method(transport, "invoke", async () => response(dataOnly, pdf, true));
  const files = await issuedFiles("global", id);
  assert.ok(!files.pdf.length && !isCopy(files, "pdf"));
  assert.deepEqual(files.templates, [template]);
  assert.ok(files.xml === xml && isCopy(files, "xml"), "the XML needs no template");
});

test("manual sending records the issue ID once and keeps the archived files available after marking", async t => {
  const sent = { ...issued, state: ManualInvoiceState.MarkedSent, sent_at: "2027-01-06T15:00:00Z", sent_by: "Peter" };
  assert.ok(mayMarkSent(issued, true));
  assert.ok(!mayMarkSent(issued, false) && !mayMarkSent(sent, true));
  assert.ok(!mayMarkSent({ ...issued, state: ManualInvoiceState.Unspecified }, true));
  const html = (issue: IssuedInvoice) => renderToStaticMarkup(createElement(IssuedDetails, {
    profile: "global", issue, invoice: issue.invoice!, mayMark: true, openTemplates: undefined, onMarked() {}, async createDraft() {},
  }));
  assert.ok(html(issued).includes(translate("outgoing-mark")));
  const done = html(sent);
  for (const text of ["Eva", "Peter", ...["outgoing-manual", "record-docs-original", "outgoing-preview-xml", "einvoicing-new-credit", "einvoicing-new-correction"].map(key => translate(key))]) {
    assert.ok(done.includes(text), text);
  }
  assert.ok(!done.includes(">" + translate("outgoing-mark") + "<"));
  t.mock.method(transport, "invoke", async (command: string, args: unknown) => {
    assert.equal(command, "einvoicing_mark_sent");
    assert.deepEqual(args, { profileName: "global", issueId: id });
    return sent;
  });
  await outgoingApi.markSent("global", id);
  for (const command of ["einvoicing_preview_outgoing", "einvoicing_list_issued", "einvoicing_get_issued"]) assert.ok(isReadCommand(command));
  assert.ok(!isReadCommand("einvoicing_mark_sent") && !isReadCommand("einvoicing_issue_outgoing"));
});

test("a stale source invalidates the review and never triggers a background check or issue retry", async t => {
  const calls: string[] = [];
  const changed = JSON.stringify({ kind: "grpc", code: 10, i18n_key: "server-document-review-again" });
  t.mock.method(transport, "invoke", async (command: string) => {
    calls.push(command);
    throw changed;
  });
  const request = issueRequest("global", record, {
    layout, preview, pdf, xml, pdfUnavailable: "", xmlUnavailable: "",
  }, approvals)!;
  await assert.rejects(submitReview(request, () => calls.push("invalidate")), error => error === changed);
  assert.deepEqual(calls, ["einvoicing_issue_outgoing", "invalidate"]);
});

test("issuing an invoice of another year asks to switch first and stops when declined", async t => {
  const confirm = loadSource("shared/utils/confirmService") as typeof import("../../../shared/utils/confirmService");
  const { activeProfileApi } = loadSource("workspace/profile_switch/activeProfile") as typeof import("../../../workspace/profile_switch/activeProfile");
  const { useWorkspace } = loadSource("workspace/store") as typeof import("../../../workspace/store");
  const selected = () => useWorkspace.getState().selectedProfile;
  t.after(() => useWorkspace.setState(useWorkspace.getInitialState(), true));
  useWorkspace.setState({ selectedProfile: "2026" });
  t.mock.method(activeProfileApi, "select", async () => {});
  let approve = false;
  const asked = t.mock.method(confirm, "requestConfirm", async () => approve);

  // Its own year, a shared template and an invoice without a year need no question.
  assert.equal(await enterInvoiceYear({ source_profile: "2026" }, { ...template, profile_name: "2026" }), true);
  assert.equal(await enterInvoiceYear({ source_profile: "" }, { ...template, profile_name: "global" }), true);
  assert.equal(await enterInvoiceYear({ source_profile: "" }), true);
  assert.equal(asked.mock.callCount(), 0);

  assert.equal(await enterInvoiceYear({ source_profile: "2025" }), false, "also without a template");
  assert.equal(await enterInvoiceYear({ source_profile: "" }, { ...template, profile_name: "2025" }), false);
  assert.deepEqual([asked.mock.callCount(), selected()], [2, "2026"]);
  approve = true;
  assert.equal(await enterInvoiceYear({ source_profile: "2025" }, { ...template, profile_name: "2025" }), true);
  assert.equal(selected(), "2025");
});
