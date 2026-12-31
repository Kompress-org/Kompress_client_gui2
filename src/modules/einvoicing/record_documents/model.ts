import { translate as tr, type Language } from "@/i18n";
import { usableTemplates, type InvoiceTemplate } from "../printed/model";
import { templateLabels } from "../printed/TemplateChoice";
import { StandardDocument, type DocumentChoice, type InvoiceCondition, type PrintChoice, type RecordInvoice } from "./api";

const names: Record<StandardDocument, string> = {
  [StandardDocument.Invoice]: "record-docs-invoice",
  [StandardDocument.DeliveryNote]: "record-docs-delivery-note",
  [StandardDocument.Proforma]: "record-docs-proforma",
};
const files: Record<StandardDocument, string> = {
  [StandardDocument.Invoice]: "invoice",
  [StandardDocument.DeliveryNote]: "delivery-note",
  [StandardDocument.Proforma]: "proforma",
};

/** The languages of the standard documents in the order a person picks from. */
export const languageNames: Record<Language, string> = {
  sk: "gui-slovencina", cs: "gui-cestina", hu: "gui-magyar", en: "gui-english",
};
/** What the picker shows first. It never follows the language of the program. */
export const startLanguage: Language = "sk";

function templateChoices(templates: InvoiceTemplate[]): PrintChoice[] {
  return usableTemplates(templates).map(template => ({ kind: "template", template }));
}

/** Everything that can be archived as the issued invoice, in one list. A delivery note or a proforma is never issued. */
export function issueChoices(templates: InvoiceTemplate[]): PrintChoice[] {
  return [{ kind: "standard", document: StandardDocument.Invoice }, ...templateChoices(templates)];
}

/** The files kept at issue. The archive finds them by the issue alone. */
export const originals: DocumentChoice[] = [{ kind: "original" }, { kind: "xml" }];

/** What can be done with an invoice of a record. */
export type InvoiceAction = DocumentChoice | { kind: "issue" };

/** Every place that shows the documents of a record offers exactly these, the standard ones and each template by its
 * name. An issued invoice shows its archived files, never a new print, and one at a provider keeps its XML in the
 * delivery history. */
export function invoiceActions({ open, issue_id, invoice }: RecordInvoice, mayIssue: boolean): InvoiceAction[] {
  return [
    issue_id === "0" ? { kind: "standard", document: StandardDocument.Invoice } : { kind: "original" },
    { kind: "standard", document: StandardDocument.DeliveryNote },
    { kind: "standard", document: StandardDocument.Proforma },
    ...templateChoices(invoice.templates),
    ...(open || issue_id !== "0" ? [{ kind: "xml" } as const] : []),
    ...(open && mayIssue ? [{ kind: "issue" } as const] : []),
  ];
}

/** An invoice at a provider is neither a draft nor issued by hand. */
export function invoiceState({ open, issue_id }: Pick<RecordInvoice, "open" | "issue_id">) {
  return open ? tr("outgoing-draft") : issue_id !== "0" ? tr("outgoing-issued") : "";
}

export function invoiceTitle(record: RecordInvoice) {
  return [record.invoice.number || tr("postman-no-number"), invoiceState(record)].filter(Boolean).join(" · ");
}

/** `templates` are the others in the same list, so that templates of several years can be told apart. */
export function invoiceActionLabel(action: InvoiceAction, templates: InvoiceTemplate[] = []) {
  switch (action.kind) {
    case "original": return tr("record-docs-original");
    case "standard": return tr(names[action.document]);
    case "template": return templateLabels(templates)(action.template);
    case "xml": return tr("outgoing-preview-xml");
    case "issue": return tr("record-docs-issue");
  }
}

export function documentFilePrefix(choice: DocumentChoice) {
  return choice.kind === "standard" ? files[choice.document] : choice.kind === "template" ? choice.template.template_name : files[StandardDocument.Invoice];
}

export function conditionText({ column, values, filled }: InvoiceCondition) {
  return filled ? tr("record-docs-filled", { column }) : `${column} = ${values.join(" / ")}`;
}
