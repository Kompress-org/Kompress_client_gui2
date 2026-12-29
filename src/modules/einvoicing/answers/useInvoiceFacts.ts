import { useCallback, useEffect, useMemo, useState } from "react";
import { translateRefusal } from "@/i18n";
import { ReceivedKind, type ReceivedDocument } from "../api";
import type { Original } from "../received/page/useOriginal";
import { readInvoice } from "../received/readable/invoice";
import { compareAccount, earlierInvoices, type Compared } from "./accounts";

const withResponse = "urn:peppol:bis:billing_with_response";
/** What only the stored original says. `asksResponse` marks the one kind of invoice whose sender wants an answer. */
export type Details = { vatId: string; contact: string[]; asksResponse: boolean };

export function readDetails(xml: string, kind: ReceivedKind): Details | null {
  const invoice = readInvoice(xml);
  if (!invoice) return null;
  const other = kind === ReceivedKind.SelfBilling ? "received-read-customer" : "received-read-supplier";
  const party = invoice.parties.find(({ label }) => label === other);
  return {
    vatId: party?.ids.find(({ label }) => label === "received-read-vat-id")?.value ?? "",
    contact: party?.contact ?? [], asksResponse: invoice.profile === withResponse,
  };
}

/** `settled` once it is known whether the account changed. Without the original, which may never come, only the details are missing. */
export type InvoiceFacts = Compared & { details: Details | null; settled: boolean; error: string; retry: () => void };

const nothing: Compared = { account: null, vouched: null };

/** The links in the tables of `year` tell which earlier invoices were taken over. */
export function useInvoiceFacts(profile: string, year: string, item: ReceivedDocument | null | undefined, original: Pick<Original, "xml" | "error">): InvoiceFacts {
  const { xml } = original;
  const [read, setRead] = useState<{ comparison: object; found: Compared; error: string }>();
  const [attempt, setAttempt] = useState(0);
  // What was read stays for the next comparison, only another try asks anew.
  const key = item && JSON.stringify([profile, year, item.channel, item.id, item.sender_participant_id, item.supplier_name, item.ibans, item.kind, attempt]);
  const earlier = useMemo(() => item && key ? earlierInvoices(profile, year, item) : undefined, [key]);
  // A later warning of the postman can change the answer.
  const warnings = JSON.stringify(item?.warnings);
  const comparison = useMemo(() => ({}), [earlier, warnings]);
  useEffect(() => {
    if (!item || !earlier) return;
    let active = true;
    void compareAccount(item, earlier).then(found => ({ found, error: "" }), cause => ({ found: nothing, error: translateRefusal(cause) }))
      .then(result => { if (active) setRead({ comparison, ...result }); });
    return () => { active = false; };
  }, [comparison]);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  const kind = item?.kind;
  const details = useMemo(() => xml === undefined || kind === undefined ? null : readDetails(xml, kind), [xml, kind]);
  const current = !!read && read.comparison === comparison;
  return { ...read?.found ?? nothing, details, settled: current && !read.error && (xml !== undefined || !!original.error || !!item?.not_fetched), error: current ? read.error : "", retry };
}
