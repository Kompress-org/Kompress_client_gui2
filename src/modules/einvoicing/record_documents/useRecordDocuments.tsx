import { useCallback, useEffect, useRef, useState } from "react";
import type { InvoiceTemplateSummary } from "@/documents/lib/invoiceTemplates";
import { translateError } from "@/i18n";
import type { OpenTemplates } from "../printed/TemplateChoice";
import { recordDocumentsApi, type RecordInvoice, type RecordInvoices, type RecordSource } from "./api";
import { DocumentWindow } from "./DocumentWindow";
import { IssueInvoice } from "./IssueInvoice";
import type { InvoiceAction } from "./model";
import type { OwnDocuments } from "./own";

/** `profile` holds the invoices made from the `source` record, `owner` the templates and documents of the year.
 * Either is empty without its module. */
export type RecordDocumentsTarget = {
  profile: string; owner: string; source: RecordSource; openTemplates: OpenTemplates;
  onOpenDocument: (id: string) => void; onOpenInvoice: (table: string, record: string) => void; onIssued: () => void;
};
export type RecordDocumentsFound = { invoices?: RecordInvoices; own?: OwnDocuments };

/** Everything printed from a record and what a person does with it. The toolbar menu, the side panel and the outgoing invoices use it. */
export function useRecordDocuments({ profile, owner, source, openTemplates, onOpenDocument, onOpenInvoice, onIssued }: RecordDocumentsTarget) {
  const { profile: year, table, record } = source;
  const [found, setFound] = useState<RecordDocumentsFound>();
  const [error, setError] = useState("");
  const [shown, setShown] = useState<{ table: string; record: RecordInvoice; action: InvoiceAction }>();
  const request = useRef(0);
  const cancel = useCallback(() => { request.current++; }, []);
  useEffect(() => cancel, [cancel]);

  // The invoices and the year's own documents have separate rights, so one of them can still be offered alone.
  const load = useCallback(async () => {
    const id = ++request.current;
    setFound(undefined);
    setError("");
    const from = { profile: year, table, record };
    const failed = (cause: unknown) => { if (request.current === id) setError(translateError(cause)); return undefined; };
    const [invoices, own] = await Promise.all([
      profile ? recordDocumentsApi.list(profile, from).catch(failed) : undefined,
      owner ? recordDocumentsApi.own(owner, from).catch(failed) : undefined,
    ]);
    if (request.current === id) setFound({ invoices, own });
  }, [profile, owner, year, table, record]);

  /** Opens the document of a template, which is made the first time. */
  async function use(template: InvoiceTemplateSummary) {
    const id = ++request.current;
    setError("");
    try {
      const document = await recordDocumentsApi.open(owner, template, source);
      if (request.current === id && document) onOpenDocument(document);
    } catch (cause) { if (request.current === id) setError(translateError(cause)); }
  }
  function pick(invoice: RecordInvoice, action: InvoiceAction) {
    if (found?.invoices) setShown({ table: found.invoices.table_name, record: invoice, action });
  }
  // The record stays open in its tab, so its windows close before the person leaves it.
  const close = () => setShown(undefined);
  const windowProps = shown && {
    profile, record: shown.record, onClose: close,
    openTemplates: openTemplates && ((templateYear: string) => { close(); openTemplates(templateYear); }),
    onOpenInvoice: () => { close(); onOpenInvoice(shown.table, shown.record.invoice.record_id); },
  };
  const windows = shown && windowProps && (shown.action.kind === "issue"
    ? <IssueInvoice {...windowProps} openedFrom={table} onIssued={() => { close(); onIssued(); }} />
    : <DocumentWindow {...windowProps} choice={shown.action} />);
  return { found, error, load, cancel, pick, use, windows };
}
