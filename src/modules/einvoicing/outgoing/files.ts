import { translate as tr, translateError } from "@/i18n";
import { isRendererBusy } from "@/documents/lib/documentOutput";
import { switchRecordProfile } from "@/workspace/profile_switch/profileSwitch";
import type { PreparedInvoice } from "../api";
import { DocumentFormat, type InvoiceTemplate } from "../printed/model";
import { ManualInvoiceState, outgoingApi, type DocumentLayout, type IssuedInvoice, type IssueRequest, type OutgoingInvoicePreview } from "./api";

export type FileKind = "pdf" | "xml";
export type Files = {
  xml: string; pdf: Uint8Array<ArrayBuffer>; pages?: number;
  xmlUnavailable: string; pdfUnavailable: string;
  /** What the template warns about. A review lists it among its findings instead. */
  warnings?: string[];
};
export type Review = Files & { preview: OutgoingInvoicePreview; layout: DocumentLayout };
/** `templates` can print the PDF that the archive misses. */
export type Archived = Files & { templates?: InvoiceTemplate[]; derivedPdf: boolean; derivedXml: boolean };
export type Confirmation = { missingFile: boolean; validationErrors: boolean };

// A single server review supplies both files and covers them with review_sha256.
export async function reviewInvoice(profile: string, record: string, layout: DocumentLayout): Promise<Review> {
  const preview = await outgoingApi.preview(profile, record, layout);
  return {
    preview, layout, pdf: preview.pdf, xml: preview.xml,
    pages: preview.template?.format === DocumentFormat.PlainText ? preview.pdf_pages : undefined,
    pdfUnavailable: preview.pdf_unavailable && translateError(preview.pdf_unavailable),
    xmlUnavailable: preview.xml_unavailable && translateError(preview.xml_unavailable),
  };
}

/** Only the issue ID can select data here. Never fall back to the current record or a draft preview. */
export async function issuedFiles(profile: string, id: string, template?: InvoiceTemplate): Promise<Archived> {
  const files = await outgoingApi.files(profile, id, template);
  const issued = files.issue;
  if (issued?.id !== id) throw new Error(tr("outgoing-files-changed"));
  if ((issued.pdf_sha256 && files.derived_pdf) || (issued.xml_sha256 && files.derived_xml)) {
    throw new Error(tr("outgoing-files-changed"));
  }
  // A PDF the archive misses is only printed with the template the person picked, also when there is just one.
  const unasked = files.derived_pdf && !template;
  return {
    pdf: unasked ? new Uint8Array() : files.pdf, xml: files.xml,
    pdfUnavailable: files.pdf_unavailable && translateError(files.pdf_unavailable),
    xmlUnavailable: files.xml_unavailable && translateError(files.xml_unavailable),
    derivedXml: files.derived_xml, derivedPdf: files.derived_pdf && !unasked,
    templates: issued.pdf_sha256 ? undefined : files.templates,
  };
}

export function missingFile({ pdf, xml }: Files) {
  if (!pdf.length) return xml ? "outgoing-without-pdf" : "outgoing-data-only";
  if (!xml) return "outgoing-without-xml";
}

export function issueRequest(profileName: string, recordId: string, review: Review, confirm: Confirmation): IssueRequest | undefined {
  const { preview } = review;
  const missing = !!missingFile(review);
  if (!preview.can_issue || !preview.issue_date || !preview.review_sha256 || (missing && !confirm.missingFile)
    || (preview.requires_validation_override && !confirm.validationErrors)) return;
  return {
    profileName, recordId, layout: review.layout, reviewSha256: preview.review_sha256,
    confirmMissingFile: missing && confirm.missingFile,
    acceptValidationErrors: preview.requires_validation_override && confirm.validationErrors,
  };
}

/** The list shows the invoices of every year, but one is only issued while the person works in its year. False when they decline. */
export async function enterInvoiceYear({ source_profile }: Pick<PreparedInvoice, "source_profile">, template?: InvoiceTemplate): Promise<boolean> {
  // An invoice written by hand has no year. Its template can still belong to one.
  const year = source_profile || template?.profile_name;
  return !year || switchRecordProfile(year);
}

/** A busy renderer stops before issuance. Keep the review and never replay the write. */
export async function submitReview(request: IssueRequest, invalidate: () => void) {
  try { return await outgoingApi.issue(request); }
  catch (cause) {
    if (!isRendererBusy(cause)) invalidate();
    throw cause;
  }
}

export function mayMarkSent(issue: IssuedInvoice, allowed: boolean) {
  return allowed && issue.state === ManualInvoiceState.Issued && !issue.sent_at;
}
