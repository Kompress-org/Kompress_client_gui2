import type { TextPdfLayout } from "@/documents/api";
import { translate as tr } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import type { DraftKind, InvoicePage, Issue, PreparedInvoice } from "../api";
import type { OfficialValidation } from "../local_validation/report";
import type { InvoiceTemplate } from "../printed/model";

export type Layout = Omit<TextPdfLayout, "paper" | "orientation"> & { paper: number; orientation: number };

export type OutgoingInvoicePreview = {
  xml: string; text: string; pdf_layout: Layout | null; template: InvoiceTemplate | null;
  review_sha256: string; issue_date: string; xml_unavailable: string; pdf_unavailable: string;
  issues: Issue[]; official_validation: OfficialValidation | null; requires_validation_override: boolean; can_issue: boolean;
};

export const ManualInvoiceState = { Unspecified: 0, Issued: 1, MarkedSent: 2 } as const;
export type ManualInvoiceState = typeof ManualInvoiceState[keyof typeof ManualInvoiceState];

export type IssuedInvoice = {
  id: string; invoice: PreparedInvoice | null; archive_id: string;
  issued_at: string; issued_by: string; sent_at: string; sent_by: string;
  xml_sha256: string; pdf_sha256: string; xml_unavailable: string; pdf_unavailable: string;
  state: ManualInvoiceState; draft_kinds: DraftKind[];
};

export type IssuedInvoiceFiles = {
  issue: IssuedInvoice | null; xml: string; pdf: Uint8Array<ArrayBuffer>;
  derived_text: string; pdf_layout: Layout | null; derived_xml: boolean;
  xml_unavailable: string; pdf_unavailable: string; templates: InvoiceTemplate[];
};

export type IssueRequest = {
  profileName: string; recordId: string; template: InvoiceTemplate | null; reviewSha256: string;
  pdf: number[]; confirmMissingFile: boolean; acceptValidationErrors: boolean; pdfRenderFailed: boolean;
};

// Tauri sends a single JSON line and the original PDF as a binary tail.
function decodeFiles(response: ArrayBuffer): IssuedInvoiceFiles {
  const bytes = new Uint8Array(response);
  const end = bytes.indexOf(10);
  if (end < 1) throw new Error(tr("outgoing-files-changed"));
  const metadata = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, end)));
  return { ...metadata, pdf: bytes.subarray(end + 1) };
}

export const outgoingApi = {
  preview: (profileName: string, recordId: string, template?: InvoiceTemplate) =>
    invoke<OutgoingInvoicePreview>("einvoicing_preview_outgoing", { profileName, recordId, template: template ?? null }),
  issue: (request: IssueRequest) => invoke<IssuedInvoice>("einvoicing_issue_outgoing", request),
  issued: (profileName: string, beforeId: string) =>
    invoke<InvoicePage<IssuedInvoice>>("einvoicing_list_issued", { profileName, beforeId }),
  files: (profileName: string, issueId: string, template?: InvoiceTemplate) =>
    invoke<ArrayBuffer>("einvoicing_get_issued", { profileName, issueId, template: template ?? null }).then(decodeFiles),
  markSent: (profileName: string, issueId: string) => invoke<IssuedInvoice>("einvoicing_mark_sent", { profileName, issueId }),
};
