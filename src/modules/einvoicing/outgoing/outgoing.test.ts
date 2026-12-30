import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { IssuedInvoice, OutgoingInvoicePreview } from "./api";
import type { Review } from "./files";

const transport = loadSource("shared/api/transport") as typeof import("../../../shared/api/transport");
const { isReadCommand } = loadSource("connection_management/recovery") as typeof import("../../../connection_management/recovery");
const { outgoingApi, ManualInvoiceState } = loadSource("modules/einvoicing/outgoing/api") as typeof import("./api");
const { issueRequest, renderReview, reuseReview, reviewInvoice, submitReview, issuedFiles, mayMarkSent, missingFile } =
  loadSource("modules/einvoicing/outgoing/files") as typeof import("./files");
const { FileActions } = loadSource("modules/einvoicing/outgoing/FileActions") as typeof import("./FileActions");
const { IssuedDetails } = loadSource("modules/einvoicing/outgoing/IssuedDetails") as typeof import("./IssuedDetails");
const { translate } = loadSource("i18n") as typeof import("../../../i18n");

const id = "9007199254740993";
const record = "9007199254740995";
const template = { profile_name: "year", template_name: "Invoice", template_version_id: "9007199254740997", may_use: true };
const layout = { paper: 2, orientation: 2, font_size_pt: 9, margin_top_mm: 12, margin_bottom_mm: 20, margin_left_mm: 15, margin_right_mm: 10 };
const pdf = Array.from(new TextEncoder().encode("%PDF-1.6\nŽilina\n%%EOF\r\n"));
const xml = "<Invoice>\r\nŽilina</Invoice>\r\n";
const preview: OutgoingInvoicePreview = {
  text: "Frozen invoice text", pdf_layout: layout, xml, review_sha256: "version", issue_date: "2027-01-19", template,
  can_issue: true, requires_validation_override: false, official_validation: null, issues: [], pdf_unavailable: "", xml_unavailable: "",
};
const issued: IssuedInvoice = {
  id, archive_id: "9007199254740999", invoice: { number: "1001", customer: "Northwind", total: null, issue_date: "2027-01-05",
    record_id: record, unreadable: false, source_profile: "year", recipient_participant_id: "", suggestion: 1, templates: [] },
  issued_at: "2027-01-05T12:00:00Z", issued_by: "Eva", sent_at: "", sent_by: "",
  xml_sha256: "original-xml", pdf_sha256: "original-pdf", xml_unavailable: "", pdf_unavailable: "",
  state: ManualInvoiceState.Issued, draft_kinds: [1, 2],
};
const approvals = { missingFile: false, validationErrors: false };

test("issue confirmation shows the reviewed date without XML and offers invoice editing without setting a default", async () => {
  const { ReviewedDate } = loadSource("modules/einvoicing/outgoing/DraftInvoice") as typeof import("./DraftInvoice");
  const { configureDateOrder, getDateOrder } = loadSource("shared/temporal/temporal") as typeof import("../../../shared/temporal/temporal");
  const previous = getDateOrder();
  const review = await renderReview({ ...preview, xml: "", text: "" });
  const render = () => renderToStaticMarkup(createElement(ReviewedDate, { review, busy: false, onEdit() {} }));
  try {
    configureDateOrder("day-month-year");
    assert.ok(render().includes("19-01-2027"));
    assert.ok(render().includes(translate("outgoing-edit-date")));
    configureDateOrder("year-month-day");
    assert.ok(render().includes(">2027-01-19</time>"));
    review.preview.issue_date = "";
    assert.ok(render().includes(translate("outgoing-date-missing")));
    assert.ok(!render().includes("<time"));
    assert.ok(issueRequest("global", record, review, { ...approvals, missingFile: true }));
  } finally { configureDateOrder(previous); }
});

test("preview renders the chosen layout once and issue submits exactly those bytes and review version", async t => {
  const calls: [string, unknown][] = [];
  t.mock.method(transport, "invoke", async (command: string, args: unknown) => {
    calls.push([command, args]);
    if (command === "einvoicing_preview_outgoing") return preview;
    if (command === "render_text_pdf") return { pdf, pages: 2 };
    if (command === "einvoicing_issue_outgoing") return issued;
    assert.fail(command);
  });
  const review = await reviewInvoice("global", record, template);
  assert.deepEqual(calls, [
    ["einvoicing_preview_outgoing", { profileName: "global", recordId: record, template }],
    ["render_text_pdf", { text: preview.text, layout: { ...layout, paper: "letter", orientation: "landscape" } }],
  ]);
  assert.equal(review.pages, 2);
  assert.equal(review.pdf, pdf);
  const request = issueRequest("global", record, review, approvals)!;
  await outgoingApi.issue(request);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[2], ["einvoicing_issue_outgoing", {
    profileName: "global", recordId: record, template, reviewSha256: preview.review_sha256,
    pdf, pdfRenderFailed: false, acceptValidationErrors: false, confirmMissingFile: false,
  }]);
});

test("data alone and each single-file issue require missing-file consent separately from validator errors", () => {
  for (const [hasPdf, hasXml, warning] of [
    [false, false, "outgoing-data-only"], [false, true, "outgoing-without-pdf"],
    [true, false, "outgoing-without-xml"], [true, true, undefined],
  ] as const) {
    const review: Review = { preview: { ...preview, requires_validation_override: true }, pdf: hasPdf ? pdf : [],
      xml: hasXml ? xml : "", pdfRenderFailed: false, pdfUnavailable: "", xmlUnavailable: "" };
    assert.equal(missingFile(review), warning);
    const request = (missingFile: boolean, validationErrors: boolean) =>
      issueRequest("global", record, review, { missingFile, validationErrors });
    assert.equal(request(true, false), undefined);
    if (warning) assert.equal(request(false, true), undefined);
    const allowed = request(!!warning, true)!;
    assert.equal(allowed.confirmMissingFile, !!warning);
    assert.equal(allowed.acceptValidationErrors, true);
    assert.equal(allowed.pdf, review.pdf);
    review.preview.can_issue = false;
    assert.equal(request(true, true), undefined);
    review.preview.can_issue = true;
    review.preview.review_sha256 = "";
    assert.equal(request(true, true), undefined);
  }
});

test("an oversized draft warns before issue and keeps its exact PDF for download without rendering again", async t => {
  const oversized = new Uint8Array(32 * 1024 * 1024 + 1);
  oversized.set(new TextEncoder().encode("%PDF-"));
  oversized.set(new TextEncoder().encode("%%EOF"), oversized.length - 5);
  let renders = 0;
  t.mock.method(transport, "invoke", async (command: string) => {
    assert.equal(command, "render_text_pdf");
    renders++;
    return { pdf: oversized, pages: 1 };
  });
  const files = await renderReview(preview);
  const html = renderToStaticMarkup(createElement(FileActions, { files, busy: false, onFile() {} }));
  assert.ok(html.includes(translate("outgoing-too-large")));
  assert.ok(!html.includes(translate("outgoing-no-pdf")));
  assert.equal((await reuseReview(files, "pdf")).pdf, oversized);
  assert.equal(await reuseReview(files), files);
  assert.equal(renders, 1);
  assert.equal(issueRequest("global", record, files, approvals), undefined);
  const request = issueRequest("global", record, files, { ...approvals, missingFile: true })!;
  assert.deepEqual(request.pdf, []);
  assert.ok(request.pdfRenderFailed);
});

test("a failed PDF render leaves XML downloadable and requires explicit issue without PDF", async t => {
  t.mock.method(transport, "invoke", async (command: string) => {
    if (command === "einvoicing_preview_outgoing") return preview;
    if (command === "render_text_pdf") throw new Error("Missing font");
    assert.fail(command);
  });
  const review = await reviewInvoice("global", record, template);
  assert.equal(review.xml, xml);
  assert.equal(review.pdfRenderFailed, true);
  assert.equal(issueRequest("global", record, review, approvals), undefined);
  const request = issueRequest("global", record, review, { ...approvals, missingFile: true })!;
  assert.equal(request.pdfRenderFailed, true);
  assert.deepEqual(request.pdf, []);
});

function response(issue: IssuedInvoice, bytes: number[], derived: boolean) {
  const metadata = { issue, xml, pdf: [], pdf_layout: layout, derived_text: preview.text, derived_xml: derived,
    templates: [template], xml_unavailable: "", pdf_unavailable: "" };
  const header = new TextEncoder().encode(JSON.stringify(metadata) + "\n");
  return Uint8Array.from([...header, ...bytes]).buffer;
}

test("archived originals retain binary PDF and XML line endings without a render or live record request", async t => {
  const original = [37, 10, 0, 128, 255, 13, 10];
  t.mock.method(transport, "invoke", async (command: string, args: unknown) => {
    assert.equal(command, "einvoicing_get_issued");
    assert.deepEqual(args, { profileName: "global", issueId: id, template: null });
    return response(issued, original, false);
  });
  const files = await issuedFiles("global", issued, template);
  assert.deepEqual([...files.pdf], original);
  assert.equal(files.xml, xml);
  assert.ok(!files.derivedPdf && !files.derivedXml);
  assert.deepEqual(files.templates, []);
  const html = renderToStaticMarkup(createElement(FileActions, { files, busy: false, onFile() {} }));
  assert.ok(html.includes(translate("outgoing-original")));
  assert.ok(!html.includes(translate("outgoing-copy")));
});

test("missing originals can be rendered from the frozen issue with a later template and are labelled as copies", async t => {
  const dataOnly = { ...issued, pdf_sha256: "", xml_sha256: "" };
  const calls: string[] = [];
  t.mock.method(transport, "invoke", async (command: string, args: Record<string, unknown>) => {
    calls.push(command);
    if (command === "einvoicing_get_issued") {
      assert.deepEqual(args, { profileName: "global", issueId: id, template });
      return response(dataOnly, [], true);
    }
    assert.equal(command, "render_text_pdf");
    assert.equal(args.text, preview.text);
    return { pdf, pages: 1 };
  });
  const files = await issuedFiles("global", dataOnly, template);
  assert.deepEqual(calls, ["einvoicing_get_issued", "render_text_pdf"]);
  assert.ok(files.derivedPdf && files.derivedXml);
  assert.equal(files.pdf, pdf);
  assert.equal(files.xml, xml);
  const html = renderToStaticMarkup(createElement(FileActions, { files, busy: false, onFile() {} }));
  assert.ok(html.includes(translate("outgoing-copy")));
  assert.ok(!html.includes(translate("outgoing-original")));
});

test("manual sending records the issue ID once and keeps download actions available after marking", async t => {
  const sent = { ...issued, state: ManualInvoiceState.MarkedSent, sent_at: "2027-01-06T15:00:00Z", sent_by: "Peter" };
  assert.ok(mayMarkSent(issued, true));
  assert.ok(!mayMarkSent(issued, false) && !mayMarkSent(sent, true));
  assert.ok(!mayMarkSent({ ...issued, state: ManualInvoiceState.Unspecified }, true));
  const html = (issue: IssuedInvoice) => renderToStaticMarkup(createElement(IssuedDetails, {
    profile: "global", issue, invoice: issue.invoice!, mayMark: true, openTemplates: undefined, onMarked() {}, async createDraft() {},
  }));
  assert.ok(html(issued).includes(translate("outgoing-mark")));
  const done = html(sent);
  for (const text of ["Eva", "Peter", ...["outgoing-manual", "outgoing-download-pdf", "outgoing-download-xml",
    "outgoing-preview-pdf", "outgoing-preview-xml", "einvoicing-new-credit", "einvoicing-new-correction"].map(key => translate(key))]) {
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

test("XML preview skips the PDF renderer and issuance still prepares all available files", async t => {
  t.mock.method(transport, "invoke", async (command: string) => {
    if (command === "render_text_pdf") return { pdf, pages: 1 };
    assert.equal(command, "einvoicing_preview_outgoing");
    return preview;
  });
  const result = await reviewInvoice("global", record, template, "xml");
  assert.equal(result.xml, xml);
  assert.equal(result.pdfPending, true);
  assert.equal(issueRequest("global", record, result, { missingFile: true, validationErrors: true }), undefined);
  const completed = await renderReview(result.preview);
  assert.equal(completed.preview, result.preview);
  assert.equal(issueRequest("global", record, completed, approvals)?.pdf, pdf);
});

test("a stale source invalidates the review and never triggers a background check or issue retry", async t => {
  const calls: string[] = [];
  const changed = JSON.stringify({ kind: "grpc", code: 10, i18n_key: "server-document-review-again" });
  t.mock.method(transport, "invoke", async (command: string) => {
    calls.push(command);
    throw changed;
  });
  const request = issueRequest("global", record, {
    preview, pdf, xml, pdfUnavailable: "", xmlUnavailable: "", pdfRenderFailed: false,
  }, approvals)!;
  await assert.rejects(submitReview(request, () => calls.push("invalidate")), error => error === changed);
  assert.deepEqual(calls, ["einvoicing_issue_outgoing", "invalidate"]);
});
