import type { DraftKind, PreparedInvoice } from "../api";

/** As DocumentFormat in document_data.proto. */
export const DocumentFormat = { Typst: 1, PlainText: 2 } as const;
export type DocumentFormat = typeof DocumentFormat[keyof typeof DocumentFormat];

/** A template that a year attached to the invoice table. */
export type InvoiceTemplate = { profile_name: string; template_name: string; template_revision_id: string; may_use: boolean; format: DocumentFormat };
/** An issued document in the year of its template. */
export type PrintedInvoice = { profile_name: string; document_id: string; document_revision: number; template_name: string; issued_at: string };
/** An open invoice, or an accepted one named by its delivery. */
export type InvoiceTarget = { Record: string } | { Delivery: string };
/** An invoice issued only as PDF. */
export type ClosedInvoice = { invoice: PreparedInvoice | null; document: PrintedInvoice | null; draft_kinds: DraftKind[] };

export function templateKey({ profile_name, template_name, template_revision_id, format }: InvoiceTemplate) {
  return JSON.stringify([profile_name, template_name, template_revision_id, format]);
}

export function usableTemplates(templates: InvoiceTemplate[]) {
  return templates.filter(template => template.may_use);
}

/** The template the person picked, or the only one there is. Never one of several. */
export function templateToUse(templates: InvoiceTemplate[], picked?: InvoiceTemplate) {
  const usable = usableTemplates(templates);
  return usable.length === 1 ? usable[0] : usable.find(template => picked && templateKey(template) === templateKey(picked));
}
