import type { DraftKind, Issue, PreparedInvoice } from "../api";

/** As declared in einvoicing.proto. */
export const InvoiceSuggestion = { Unspecified: 0, SlovakBusiness: 1, SlovakPerson: 2, ForeignBuyer: 3, BuyerIncomplete: 4 } as const;
export type InvoiceSuggestion = typeof InvoiceSuggestion[keyof typeof InvoiceSuggestion];
/** A text template that a year attached to the invoice table. */
export type InvoiceTemplate = { profile_name: string; template_name: string; template_version_id: string; may_use: boolean };
/** An issued document in the year of its template. */
export type PrintedInvoice = { profile_name: string; document_id: string; version_number: number; template_name: string; issued_at: string };
/** An open invoice, or an accepted one named by its delivery. */
export type InvoiceTarget = { Record: string } | { Delivery: string };
export type ReviewedDraft = { profile_name: string; document_id: string; expected_version_number: number };
export type PrintedCheck = { issues: Issue[]; can_issue: boolean; revision: ReviewedDraft | null };
/** An invoice issued only as PDF. */
export type ClosedInvoice = { invoice: PreparedInvoice | null; document: PrintedInvoice | null; draft_kinds: DraftKind[] };

/** How an invoice goes out. Only the person picks it. */
export const Way = { Electronic: 1, OnlyPdf: 2 } as const;
export type Way = typeof Way[keyof typeof Way];
export const wayLabels: Record<Way, string> = { [Way.Electronic]: "printed-electronic", [Way.OnlyPdf]: "printed-only-pdf" };

const suggestions: Record<InvoiceSuggestion, { way?: Way; reason: string }> = {
  [InvoiceSuggestion.Unspecified]: { reason: "postman-unreadable" },
  [InvoiceSuggestion.SlovakBusiness]: { way: Way.Electronic, reason: "printed-suggests-business" },
  [InvoiceSuggestion.SlovakPerson]: { way: Way.OnlyPdf, reason: "printed-suggests-person" },
  [InvoiceSuggestion.ForeignBuyer]: { way: Way.OnlyPdf, reason: "printed-suggests-foreign" },
  [InvoiceSuggestion.BuyerIncomplete]: { reason: "printed-suggests-nothing" },
};

export function suggestionReason(suggestion: InvoiceSuggestion) {
  return suggestions[suggestion].reason;
}

/** A pick against the suggestion stays allowed. This is what the person should know about it. */
export function objection(way: Way, suggestion: InvoiceSuggestion) {
  const suggested = suggestions[suggestion].way;
  if (!suggested || suggested === way) return;
  return way === Way.OnlyPdf ? "printed-against-electronic" : "printed-against-pdf";
}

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
