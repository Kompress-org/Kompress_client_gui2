import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { amountOf } from "@/shared/utils/money";
import { einvoicingApi, type Channel, type InvoicePage, type PreparedInvoice } from "../api";

/** Invoices newest first, page by page. Nothing is read until `read` is known. */
export function useInvoicePages<Item>(read?: (before: string) => Promise<InvoicePage<Item>>) {
  const [invoices, setInvoices] = useState<Item[]>([]);
  const [mayMarkSent, setMayMarkSent] = useState(false);
  const [older, setOlder] = useState("0");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const shown = useRef(0);

  const load = useCallback(async (before = "0") => {
    const request = ++sequence.current;
    if (!read) return;
    setLoading(true); setError("");
    // Reloading keeps the pages already open, so the chosen invoice stays in place.
    const keep = before === "0" ? shown.current : 0;
    try {
      const rows: Item[] = [];
      let cursor = before;
      do {
        const page = await read(cursor);
        if (sequence.current !== request) return;
        setMayMarkSent(!!page.may_mark_sent);
        rows.push(...page.invoices);
        cursor = page.next_before_id;
      } while (cursor !== "0" && rows.length < keep);
      shown.current = before === "0" ? rows.length : shown.current + rows.length;
      setInvoices(current => before === "0" ? rows : [...current, ...rows]);
      setOlder(cursor);
    } catch (cause) {
      if (sequence.current === request) setError(translateError(cause));
    } finally { if (sequence.current === request) setLoading(false); }
  }, [read]);
  useEffect(() => {
    shown.current = 0;
    setInvoices([]); setOlder("0");
    void load();
    return () => { sequence.current++; };
  }, [load]);
  return { invoices, older, loading, error, load, mayMarkSent };
}

/** The invoices waiting for a person. Another `setup`, such as a new account, reads them again. */
export function usePreparedInvoices(profile: string, setup?: Channel) {
  return useInvoicePages(useMemo(() => profile && setup
    ? (before: string) => einvoicingApi.preparedInvoices(profile, before) : undefined, [profile, setup]));
}

export function invoiceSummary({ customer, total }: PreparedInvoice) {
  const amount = total && tr("postman-money", { amount: amountOf(total), currency: total.currency });
  return [customer, amount].filter(Boolean).join(" · ");
}

export function matchingInvoices(invoices: PreparedInvoice[], query: string) {
  const term = query.trim().toLocaleLowerCase();
  return invoices.filter(item => [item.number, item.customer, item.recipient_participant_id, item.source_profile]
    .some(value => value.toLocaleLowerCase().includes(term)));
}
