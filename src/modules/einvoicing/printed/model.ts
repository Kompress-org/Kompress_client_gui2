import type { DraftKind, PreparedInvoice } from "../api";

/** As declared in einvoicing.proto. */
export const InvoiceSuggestion = { Unspecified: 0, SlovakBusiness: 1, SlovakPerson: 2, ForeignBuyer: 3, BuyerIncomplete: 4 } as const;
export type InvoiceSuggestion = typeof InvoiceSuggestion[keyof typeof InvoiceSuggestion];
/** A text template that a year attached to the invoice table. */
export type InvoiceTemplate = { profile_name: string; template_name: string; template_version_id: string; may_use: boolean };
/** An issued document in the year of its template. */
export type PrintedInvoice = { profile_name: string; document_id: string; version_number: number; template_name: string; issued_at: string };
/** An open invoice, or an accepted one named by its delivery. */
export type InvoiceTarget = { Record: string } | { Delivery: string };
/** An invoice issued only as PDF. */
export type ClosedInvoice = { invoice: PreparedInvoice | null; document: PrintedInvoice | null; draft_kinds: DraftKind[] };

export function templateKey({ profile_name, template_name, template_version_id }: InvoiceTemplate) {
  return JSON.stringify([profile_name, template_name, template_version_id]);
}

export function usableTemplates(templates: InvoiceTemplate[]) {
  return templates.filter(template => template.may_use);
}

/** The template the person picked, or the only one there is. Never one of several. */
export function templateToUse(templates: InvoiceTemplate[], picked?: InvoiceTemplate) {
  const usable = usableTemplates(templates);
  return usable.length === 1 ? usable[0] : usable.find(template => picked && templateKey(template) === templateKey(picked));
}
