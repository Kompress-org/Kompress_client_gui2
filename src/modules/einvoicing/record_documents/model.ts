import { translate as tr } from "@/i18n";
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

/** The files kept at issue. The archive finds them by the issue alone. */
export const originals: DocumentChoice[] = [{ kind: "original" }, { kind: "xml" }];

/** What can be done with an invoice of a record. */
export type InvoiceAction = DocumentChoice | { kind: "issue" };

/** Every place that shows the documents of a record offers exactly these. An issued invoice shows its archived
 * files, never a new print, and one at a provider keeps its XML in the delivery history. */
export function invoiceActions({ open, issue_id }: Pick<RecordInvoice, "open" | "issue_id">, mayIssue: boolean): InvoiceAction[] {
  return [
    issue_id === "0" ? { kind: "standard", document: StandardDocument.Invoice } : { kind: "original" },
    { kind: "standard", document: StandardDocument.DeliveryNote },
    { kind: "standard", document: StandardDocument.Proforma },
    { kind: "template" },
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

export function invoiceActionLabel(action: InvoiceAction) {
  switch (action.kind) {
    case "original": return tr("record-docs-original");
    case "standard": return tr(names[action.document]);
    case "template": return tr("record-docs-choose");
    case "xml": return tr("outgoing-preview-xml");
    case "issue": return tr("record-docs-issue");
  }
}

export function documentFilePrefix(choice: DocumentChoice, template = "") {
  return choice.kind === "standard" ? files[choice.document] : choice.kind === "template" ? template : files[StandardDocument.Invoice];
}

export function conditionText({ column, values, filled }: InvoiceCondition) {
  return filled ? tr("record-docs-filled", { column }) : `${column} = ${values.join(" / ")}`;
}
