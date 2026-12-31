import { documentsApi } from "@/documents/api";
import { readDocument } from "@/documents/lib/documentSnapshot";
import { invoiceTemplatesFromResponse, type InvoiceTemplateSummary } from "@/documents/lib/invoiceTemplates";
import type { Language } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import type { PreparedInvoice } from "../api";
import { decodeFiles, type DocumentLayout } from "../outgoing/api";
import { issuedFiles, reviewInvoice, type Archived, type Files, type Review } from "../outgoing/files";
import { DocumentFormat, type InvoiceTemplate } from "../printed/model";
import { ownDocuments } from "./own";

/** As in einvoicing.proto. */
export const StandardDocument = { Invoice: 1, DeliveryNote: 2, Proforma: 3 } as const;
export type StandardDocument = typeof StandardDocument[keyof typeof StandardDocument];
/** As DocumentLanguage in einvoicing.proto. */
const documentLanguages: Record<Language, number> = { en: 1, sk: 2, cs: 3, hu: 4 };

export function standardLayout(document: StandardDocument, language: Language): DocumentLayout {
  return { Standard: { document, language: documentLanguages[language] } };
}

/** A saved record of a year, such as an order, or a row of the invoice table itself. */
export type RecordSource = { profile: string; table: string; record: string };
export type RecordInvoice = { invoice: PreparedInvoice; open: boolean; issue_id: string };
export type InvoiceCondition = { column: string; values: string[]; filled: boolean };
export type RecordInvoices = {
  table_name: string; invoices: RecordInvoice[]; may_issue: boolean; followed: boolean; conditions: InvoiceCondition[];
};
/** What an invoice can be printed with: a standard document, or a template that a year attached. */
export type PrintChoice = { kind: "standard"; document: StandardDocument } | { kind: "template"; template: InvoiceTemplate };
/** What a person picks in the menu. The original is the file archived at issue. */
export type DocumentChoice = PrintChoice | { kind: "original" } | { kind: "xml" };

/** The language only counts for a standard document. A template is written in its own. */
export function layoutOf(choice: PrintChoice, language: Language): DocumentLayout {
  return choice.kind === "template" ? { Template: choice.template } : standardLayout(choice.document, language);
}

export const recordDocumentsApi = {
  list: (profileName: string, { profile, table, record }: RecordSource) =>
    invoke<RecordInvoices>("einvoicing_list_record_invoices", {
      profileName, sourceProfileName: profile, sourceTableName: table, recordId: record,
    }),
  /** The documents that `owner` keeps of the record, and its templates that can still make one. */
  async own(owner: string, source: RecordSource) {
    const [{ documents }, templates] = await Promise.all([
      documentsApi.listDocuments(owner, source.table, source.record, source.profile),
      // A shared invoice prints its templates without keeping a document.
      source.profile === owner ? documentsApi.listEnabledDocumentTemplates(owner).then(invoiceTemplatesFromResponse) : [],
    ]);
    return ownDocuments(source, documents.map(readDocument), templates);
  },
  /** Opens what the template already made of the record, and makes it the first time. */
  async open(owner: string, { templateName, templateVersionId }: InvoiceTemplateSummary, { record }: RecordSource) {
    const { document } = await documentsApi.getRecordDocument(owner, templateName, templateVersionId, record);
    return document?.document_id;
  },
  /** An issued invoice comes from its archive, and `template` prints the PDF it misses. Everything else prints the invoice as it is now. */
  async files(profileName: string, { invoice: { record_id: recordId }, issue_id }: RecordInvoice, choice: DocumentChoice, language: Language,
    template?: InvoiceTemplate): Promise<Files | Review | Archived> {
    if (choice.kind === "original" || choice.kind === "xml") return issue_id !== "0" ? issuedFiles(profileName, issue_id, template)
      : reviewInvoice(profileName, recordId, standardLayout(StandardDocument.Invoice, language));
    const { pdf, pages, warnings } = decodeFiles<{ pdf: Files["pdf"]; pages: number; warnings: string[] }>(
      await invoke<ArrayBuffer>("einvoicing_render_document", { profileName, recordId, layout: layoutOf(choice, language) }));
    return {
      pdf, xml: "", pages: choice.kind === "template" && choice.template.format === DocumentFormat.PlainText ? pages : undefined,
      pdfUnavailable: "", xmlUnavailable: "", warnings,
    };
  },
};
