import { useCallback, useEffect, useRef, useState } from "react";
import { translateError } from "@/i18n";
import type { OpenTemplates } from "../printed/TemplateChoice";
import { recordDocumentsApi, type RecordInvoice, type RecordInvoices, type RecordSource } from "./api";
import { DocumentWindow } from "./DocumentWindow";
import { IssueInvoice } from "./IssueInvoice";
import type { InvoiceAction } from "./model";

/** `profile` holds the invoices, `source` is the record they are made from. */
export type RecordInvoicesTarget = {
  profile: string; source: RecordSource; openTemplates: OpenTemplates;
  onOpenInvoice: (table: string, record: string) => void; onIssued: () => void;
};

/** The invoices of a record and what a person does with them. The toolbar menu and the side panel both use it. */
export function useRecordInvoices({ profile, source, openTemplates, onOpenInvoice, onIssued }: RecordInvoicesTarget) {
  const { profile: year, table, record } = source;
  const [found, setFound] = useState<RecordInvoices>();
  const [error, setError] = useState("");
  const [shown, setShown] = useState<{ table: string; record: RecordInvoice; action: InvoiceAction }>();
  const request = useRef(0);
  const cancel = useCallback(() => { request.current++; }, []);
  useEffect(() => cancel, [cancel]);

  /** Nothing comes back when it failed or a newer read replaced it. */
  const load = useCallback(async () => {
    const id = ++request.current;
    setFound(undefined);
    setError("");
    try {
      const result = await recordDocumentsApi.list(profile, { profile: year, table, record });
      if (request.current !== id) return;
      setFound(result);
      return result;
    } catch (cause) { if (request.current === id) setError(translateError(cause)); }
  }, [profile, year, table, record]);

  function pick(invoice: RecordInvoice, action: InvoiceAction) {
    if (found) setShown({ table: found.table_name, record: invoice, action });
  }
  // The record stays open in its tab, so its windows close before the person leaves it.
  const close = () => setShown(undefined);
  const windowProps = shown && {
    profile, record: shown.record, onClose: close,
    openTemplates: openTemplates && ((templateYear: string) => { close(); openTemplates(templateYear); }),
    onOpenInvoice: () => { close(); onOpenInvoice(shown.table, shown.record.invoice.record_id); },
  };
  const windows = shown && windowProps && (shown.action.kind === "issue"
    ? <IssueInvoice {...windowProps} onIssued={() => { close(); onIssued(); }} />
    : <DocumentWindow {...windowProps} initial={shown.action.choice} />);
  return { found, error, load, cancel, pick, windows };
}
