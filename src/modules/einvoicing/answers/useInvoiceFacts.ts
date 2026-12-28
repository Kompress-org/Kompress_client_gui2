import { useCallback, useEffect, useState } from "react";
import { translateRefusal } from "@/i18n";
import { einvoicingApi, OriginalFile, ReceivedKind, type ReceivedDocument } from "../api";
import { readInvoice } from "../received/readable/invoice";
import { accountChange, type AccountChange } from "./accounts";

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

/** `settled` once it is known whether the account changed. Without the original only the details are missing. */
export type InvoiceFacts = { details: Details | null; account: AccountChange | null; settled: boolean; error: string; retry: () => void };

export function useInvoiceFacts(profile: string, item: ReceivedDocument | null | undefined): InvoiceFacts {
  const [read, setRead] = useState<{ key: string; details: Details | null; account: AccountChange | null; error: string }>();
  const [attempt, setAttempt] = useState(0);
  // A later warning of the postman or another decision can change the answer.
  const key = item && JSON.stringify([profile, item.channel, item.id, item.ibans, item.warnings, attempt]);
  useEffect(() => {
    if (!item || !key) return;
    let active = true;
    const details = einvoicingApi.originalFile(OriginalFile.Inbox, { profile_name: profile, channel: item.channel, id: item.id })
      .then(xml => readDetails(xml, item.kind)).catch(() => null);
    void accountChange(profile, item).then(account => ({ account, error: "" }), cause => ({ account: null, error: translateRefusal(cause) }))
      .then(async found => { const next = { key, details: await details, ...found }; if (active) setRead(next); });
    return () => { active = false; };
  }, [key]);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  const current = !!read && read.key === key;
  return { details: read?.details ?? null, account: read?.account ?? null, settled: current && !read.error, error: current ? read.error : "", retry };
}
