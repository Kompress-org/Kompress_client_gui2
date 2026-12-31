import type { Language } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import type { PreparedInvoice } from "../api";
import { decodeFiles, outgoingApi } from "../outgoing/api";
import { DocumentFormat, type InvoiceTemplate } from "../printed/model";

/** As in einvoicing.proto. */
export const StandardDocument = { Invoice: 1, DeliveryNote: 2, Proforma: 3 } as const;
export type StandardDocument = typeof StandardDocument[keyof typeof StandardDocument];
/** As DocumentLanguage in einvoicing.proto. */
export const documentLanguages: Record<Language, number> = { en: 1, sk: 2, cs: 3, hu: 4 };

/** A saved record of a year, such as an order, or a row of the invoice table itself. */
export type RecordSource = { profile: string; table: string; record: string };
export type RecordInvoice = { invoice: PreparedInvoice; open: boolean; issue_id: string };
export type InvoiceCondition = { column: string; values: string[]; filled: boolean };
export type RecordInvoices = {
  table_name: string; invoices: RecordInvoice[]; may_issue: boolean; followed: boolean; conditions: InvoiceCondition[];
};
/** What a person picks in the menu. The original is the file archived at issue. */
export type DocumentChoice =
  | { kind: "standard"; document: StandardDocument }
  | { kind: "original" }
  | { kind: "template"; template: InvoiceTemplate };
/** `pages` only where more than one means that a text did not fit. */
export type DocumentFile = { pdf: Uint8Array<ArrayBuffer>; pages?: number; unavailable: string };

export const recordDocumentsApi = {
  list: (profileName: string, { profile, table, record }: RecordSource) =>
    invoke<RecordInvoices>("einvoicing_list_record_invoices", {
      profileName, sourceProfileName: profile, sourceTableName: table, recordId: record,
    }),
  async print(profileName: string, { invoice, issue_id }: RecordInvoice, choice: DocumentChoice, language: Language): Promise<DocumentFile> {
    if (choice.kind === "original") {
      const files = await outgoingApi.files(profileName, issue_id);
      return { pdf: files.pdf, unavailable: files.pdf_unavailable };
    }
    const layout = choice.kind === "template" ? { Template: choice.template }
      : { Standard: { document: choice.document, language: documentLanguages[language] } };
    const { pdf, pages } = decodeFiles<{ pdf: DocumentFile["pdf"]; pages: number }>(
      await invoke<ArrayBuffer>("einvoicing_render_document", { profileName, recordId: invoice.record_id, layout }));
    const text = choice.kind === "template" && choice.template.format === DocumentFormat.PlainText;
    return { pdf, pages: text ? pages : undefined, unavailable: "" };
  },
};
