import { documentsApi, type TextPdfLayout } from "@/documents/api";
import { translate as tr, translateError } from "@/i18n";
import type { InvoiceTemplate } from "../printed/model";
import { ManualInvoiceState, outgoingApi, type IssuedInvoice, type IssueRequest, type Layout, type OutgoingInvoicePreview } from "./api";

export type FileKind = "pdf" | "xml";
export type Files = {
  xml: string; pdf: number[] | Uint8Array<ArrayBuffer>; pages?: number; pdfRenderFailed: boolean;
  xmlUnavailable: string; pdfUnavailable: string; pdfPending?: boolean;
};
export type Review = Files & { preview: OutgoingInvoicePreview; pdf: number[] };
export type Archived = Files & { templates: InvoiceTemplate[]; derivedPdf: boolean; derivedXml: boolean };
export type Confirmation = { missingFile: boolean; validationErrors: boolean };

function textLayout(layout: Layout | null): TextPdfLayout | null {
  if (!layout) return null;
  const paper = layout.paper === 1 ? "a4" : layout.paper === 2 ? "letter" : undefined;
  const orientation = layout.orientation === 1 ? "portrait" : layout.orientation === 2 ? "landscape" : undefined;
  if (!paper || !orientation) throw new Error(tr("outgoing-render-failed"));
  return { ...layout, paper, orientation };
}

// Match the Documents archive transport. An unusable PDF never prevents issuing the data.
function usablePdf(pdf: number[]) {
  if (String.fromCharCode(...pdf.slice(0, 5)) !== "%PDF-") return false;
  let end = pdf.length;
  while (end && [9, 10, 12, 13, 32].includes(pdf[end - 1])) end--;
  return String.fromCharCode(...pdf.slice(Math.max(0, end - 5), end)) === "%%EOF";
}

async function render(text: string, layout: Layout | null, unavailable: string, forArchive: boolean) {
  if (text) {
    try {
      const { pdf, pages } = await documentsApi.renderTextPdf(text, textLayout(layout));
      if (usablePdf(pdf)) {
        const tooLarge = forArchive && pdf.length > 32 * 1024 * 1024;
        return { pdf, pages, pdfUnavailable: tooLarge ? tr("outgoing-too-large") : "", pdfRenderFailed: tooLarge };
      }
      return { pdf: [], pdfUnavailable: tr("outgoing-render-failed"), pdfRenderFailed: true };
    } catch (cause) {
      return { pdf: [], pdfUnavailable: translateError(cause), pdfRenderFailed: true };
    }
  }
  return { pdf: [], pdfUnavailable: unavailable && translateError(unavailable), pdfRenderFailed: false };
}

// Opening XML alone never runs the PDF renderer. Keep the same snapshot if
// a later click asks for the PDF or opens the issuance dialog.
export async function renderReview(preview: OutgoingInvoicePreview, kind?: FileKind): Promise<Review> {
  const pdf = kind === "xml" && preview.text
    ? { pdfPending: true, pdf: [], pdfUnavailable: "", pdfRenderFailed: false }
    : await render(preview.text, preview.pdf_layout, preview.pdf_unavailable, true);
  return {
    ...pdf, preview, xml: preview.xml, xmlUnavailable: preview.xml_unavailable && translateError(preview.xml_unavailable),
  };
}

export async function reviewInvoice(profile: string, record: string, template?: InvoiceTemplate, kind?: FileKind) {
  return renderReview(await outgoingApi.preview(profile, record, template), kind);
}

// A PDF too large for the archive is still the exact draft the user saw.
export async function reuseReview(review: Review, kind?: FileKind) {
  const retry = kind === "pdf" && review.pdfRenderFailed && !review.pdf.length;
  return retry || (kind !== "xml" && review.pdfPending) ? renderReview(review.preview) : review;
}

/** Only the issue ID can select data here. Never fall back to the current record or a draft preview. */
export async function issuedFiles(profile: string, issued: IssuedInvoice, template?: InvoiceTemplate, kind?: FileKind): Promise<Archived> {
  const files = await outgoingApi.files(profile, issued.id, issued.pdf_sha256 ? undefined : template);
  if (files.issue?.id !== issued.id) throw new Error(tr("outgoing-files-changed"));
  const originalPdf = !!issued.pdf_sha256;
  const originalXml = !!issued.xml_sha256;
  const xml = originalXml && files.derived_xml ? "" : files.xml;
  const pdf = originalPdf
    ? { pdf: files.pdf, pdfUnavailable: files.pdf_unavailable && translateError(files.pdf_unavailable), pdfRenderFailed: false }
    : kind === "xml" && files.derived_text
      ? { pdfPending: true, pdf: [], pdfUnavailable: "", pdfRenderFailed: false }
      : await render(files.derived_text, files.pdf_layout, files.pdf_unavailable, false);
  return {
    ...pdf, xml, xmlUnavailable: files.xml_unavailable && translateError(files.xml_unavailable),
    derivedXml: !!xml && !originalXml, derivedPdf: !originalPdf,
    templates: originalPdf ? [] : files.templates,
  };
}

export function missingFile({ pdf, xml, pdfRenderFailed }: Files) {
  if (pdfRenderFailed || !pdf.length) return xml ? "outgoing-without-pdf" : "outgoing-data-only";
  if (!xml) return "outgoing-without-xml";
}

export function issueRequest(profileName: string, recordId: string, review: Review, confirm: Confirmation): IssueRequest | undefined {
  const { preview, pdf, pdfRenderFailed } = review;
  const missing = !!missingFile(review);
  if (review.pdfPending || !preview.can_issue || !preview.review_sha256 || (missing && !confirm.missingFile)
    || (preview.requires_validation_override && !confirm.validationErrors)) return;
  return {
    profileName, recordId, template: preview.template, reviewSha256: preview.review_sha256, pdf: pdfRenderFailed ? [] : pdf, pdfRenderFailed,
    confirmMissingFile: missing && confirm.missingFile,
    acceptValidationErrors: preview.requires_validation_override && confirm.validationErrors,
  };
}

/** Any refusal consumes this review. A new review must be requested explicitly. */
export async function submitReview(request: IssueRequest, invalidate: () => void) {
  try { return await outgoingApi.issue(request); }
  catch (cause) {
    invalidate();
    throw cause;
  }
}

export function mayMarkSent(issue: IssuedInvoice, allowed: boolean) {
  return allowed && issue.state === ManualInvoiceState.Issued && !issue.sent_at;
}
