import { useCallback, useEffect, useRef, useState } from "react";
import { readDocument } from "@/documents/lib/documentSnapshot";
import { appendInvoices } from "@/documents/lib/invoiceSending";
import { translateError } from "@/i18n";
import { einvoicingApi, onDeliveryChange, type NeedingActionPage } from "@/modules/einvoicing/api";
import type { InvoiceRevision } from "@/modules/einvoicing/sending";

const maxPage = 200;

/** The server's list, oldest deadline first. `next` says that more exist. */
export function useInvoicesNeedingAction(profile: string, table: string, refresh: number, session: unknown) {
  const [invoices, setInvoices] = useState<NeedingActionPage["invoices"]>([]);
  const [next, setNext] = useState<InvoiceRevision | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  const shown = useRef(0);
  shown.current = invoices.length;

  const load = useCallback(async (after: InvoiceRevision | null, pageSize = 0) => {
    const current = ++request.current;
    setBusy(true);
    setError("");
    try {
      const page = await einvoicingApi.invoicesNeedingAction(profile, table || null, after, pageSize);
      if (current !== request.current) return;
      page.invoices.forEach((item) => readDocument(item.document));
      setInvoices((items) => after ? appendInvoices(items, page.invoices) : page.invoices);
      setNext(page.next);
    } catch (cause) {
      if (current === request.current) setError(translateError(cause));
    } finally {
      if (current === request.current) setBusy(false);
    }
  }, [profile, table]);

  useEffect(() => {
    setInvoices([]);
    setNext(null);
    setError("");
    setBusy(false);
    if (profile) void load(null);
    return () => { request.current += 1; };
  }, [profile, load, refresh, session]);

  useEffect(() => onDeliveryChange((changed) => {
    if (profile && changed === profile) void load(null, Math.min(shown.current, maxPage));
  }), [profile, load]);

  return { invoices, next, busy, error, more: () => { if (next && !busy) void load(next); } };
}

export type InvoicesNeedingAction = ReturnType<typeof useInvoicesNeedingAction>;
