import { translate as tr } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import type { DraftKind, InvoicePage, InvoiceProblem, PreparedInvoice } from "../api";
import type { OfficialValidation } from "../local_validation/report";
import type { InvoiceTemplate } from "../printed/model";
import type { StandardDocument } from "../record_documents/api";

export type OutgoingInvoicePreview = {
  xml: string; pdf: Uint8Array<ArrayBuffer>; pdf_pages: number; template: InvoiceTemplate | null;
  review_sha256: string; issue_date: string; xml_unavailable: string; pdf_unavailable: string;
  /** Another record fills in the date. Its table is empty when this person may not read it. */
  issue_date_locked: boolean; issue_date_source: string;
  problems: InvoiceProblem[]; official_validation: OfficialValidation | null; requires_validation_override: boolean; can_issue: boolean;
};

export const ManualInvoiceState = { Unspecified: 0, Issued: 1, MarkedSent: 2 } as const;
export type ManualInvoiceState = typeof ManualInvoiceState[keyof typeof ManualInvoiceState];

export type IssuedInvoice = {
  id: string; invoice: PreparedInvoice | null; archive_id: string;
  issued_at: string; issued_by: string; sent_at: string; sent_by: string;
  xml_sha256: string; pdf_sha256: string;
  state: ManualInvoiceState; draft_kinds: DraftKind[];
};

export type IssuedInvoiceFiles = {
  issue: IssuedInvoice | null; xml: string; pdf: Uint8Array<ArrayBuffer>;
  derived_pdf: boolean; derived_xml: boolean;
  xml_unavailable: string; pdf_unavailable: string; templates: InvoiceTemplate[];
};

/** A template of the invoice table, or a standard document in one language. */
export type DocumentLayout = { Template: InvoiceTemplate } | { Standard: { document: StandardDocument; language: number } };

export type IssueRequest = {
  profileName: string; recordId: string; layout: DocumentLayout; reviewSha256: string;
  confirmMissingFile: boolean; acceptValidationErrors: boolean;
};

// Tauri sends a single JSON line and the original PDF as a binary tail.
export function decodeFiles<T extends { pdf: Uint8Array<ArrayBuffer> }>(response: ArrayBuffer): T {
  const bytes = new Uint8Array(response);
  const end = bytes.indexOf(10);
  if (end < 1) throw new Error(tr("outgoing-files-changed"));
  const metadata = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, end)));
  return { ...metadata, pdf: bytes.slice(end + 1) };
}

export const outgoingApi = {
  preview: (profileName: string, recordId: string, layout: DocumentLayout) =>
    invoke<ArrayBuffer>("einvoicing_preview_outgoing", { profileName, recordId, layout }).then(decodeFiles<OutgoingInvoicePreview>),
  issue: (request: IssueRequest) => invoke<IssuedInvoice>("einvoicing_issue_outgoing", request),
  issued: (profileName: string, beforeId: string) =>
    invoke<InvoicePage<IssuedInvoice>>("einvoicing_list_issued", { profileName, beforeId }),
  files: (profileName: string, issueId: string, template?: InvoiceTemplate) =>
    invoke<ArrayBuffer>("einvoicing_get_issued", { profileName, issueId, template: template ?? null }).then(decodeFiles<IssuedInvoiceFiles>),
  markSent: (profileName: string, issueId: string) => invoke<IssuedInvoice>("einvoicing_mark_sent", { profileName, issueId }),
};
