import { translate as tr } from "@/i18n";
import { templateKey, usableTemplates } from "../printed/model";
import { StandardDocument, type DocumentChoice, type InvoiceCondition, type RecordInvoice } from "./api";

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

/** The documents that are always there. An issued invoice shows its archived file, never a new print. */
export function readyDocuments({ issue_id }: Pick<RecordInvoice, "issue_id">): DocumentChoice[] {
  return [
    issue_id === "0" ? { kind: "standard", document: StandardDocument.Invoice } : { kind: "original" },
    { kind: "standard", document: StandardDocument.DeliveryNote },
    { kind: "standard", document: StandardDocument.Proforma },
  ];
}

export function ownDocuments({ invoice }: Pick<RecordInvoice, "invoice">): DocumentChoice[] {
  return usableTemplates(invoice.templates).map(template => ({ kind: "template", template }));
}

/** An invoice at a provider is neither a draft nor issued by hand. */
export function invoiceState({ open, issue_id }: Pick<RecordInvoice, "open" | "issue_id">) {
  return open ? tr("outgoing-draft") : issue_id !== "0" ? tr("outgoing-issued") : "";
}

export function documentKey(choice: DocumentChoice) {
  switch (choice.kind) {
    case "original": return "original";
    case "standard": return `standard:${choice.document}`;
    case "template": return `template:${templateKey(choice.template)}`;
  }
}

export function documentLabel(choice: DocumentChoice) {
  switch (choice.kind) {
    case "original": return tr("record-docs-original");
    case "standard": return tr(names[choice.document]);
    case "template": return choice.template.template_name;
  }
}

export function documentFilePrefix(choice: DocumentChoice) {
  switch (choice.kind) {
    case "original": return files[StandardDocument.Invoice];
    case "standard": return files[choice.document];
    case "template": return choice.template.template_name;
  }
}

export function conditionText({ column, values, filled }: InvoiceCondition) {
  return filled ? tr("record-docs-filled", { column }) : `${column} = ${values.join(" / ")}`;
}
