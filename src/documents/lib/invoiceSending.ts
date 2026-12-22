import type { InvoiceRevision, InvoiceSending } from "../../modules/einvoicing/sending.ts";
import { DocumentState, type DocumentSnapshot } from "./documentSnapshot.ts";

type Edition = Pick<DocumentSnapshot, "state" | "document_id" | "version_number" | "invoice_xml">;
export type SendingLookup = InvoiceSending | "loading" | "unavailable" | null;

function editionKey(id: string, revision: number) {
  return JSON.stringify([id, revision]);
}

/** A document issued again between two pages comes back at a later place. Its newer row wins. */
export function appendInvoices<Row extends { document: Pick<DocumentSnapshot, "document_id"> }>(shown: Row[], page: Row[]) {
  const incoming = new Set(page.map(item => item.document.document_id));
  return [...shown.filter(item => !incoming.has(item.document.document_id)), ...page];
}

/** Server-decided states of issued invoices, shared by the list and the detail. */
export function createInvoiceSendings(
  profile: string,
  list: ((profile: string, revisions: InvoiceRevision[]) => Promise<InvoiceSending[]>) | null,
) {
  const known = new Map<string, { revision: InvoiceRevision; request: symbol; sending: SendingLookup }>();
  const subscribers = new Set<() => void>();
  let version = 0;
  function notify() {
    version++;
    for (const subscriber of subscribers) subscriber();
  }

  async function read(revisions: InvoiceRevision[]) {
    if (!list || !revisions.length) return;
    const request = Symbol();
    for (const revision of revisions) {
      const key = editionKey(revision.document_id, revision.expected_version_number);
      const shown = known.get(key)?.sending;
      // A refresh keeps showing the last known state until the new one arrives.
      known.set(key, { revision, request, sending: shown && typeof shown === "object" ? shown : "loading" });
    }
    notify();
    const sendings = await list(profile, revisions).catch(() => null);
    const found = new Map(sendings?.map(item =>
      [editionKey(item.document_revision.document_id, item.document_revision.expected_version_number), item]));
    for (const [key, entry] of known) {
      // A newer read of the same invoice owns the entry now.
      if (entry.request === request) known.set(key, { ...entry, sending: sendings ? found.get(key) ?? null : "unavailable" });
    }
    notify();
  }

  const hasState = (document: Edition) => !!list && document.state === DocumentState.Finalized && !!document.invoice_xml;

  return {
    load: (documents: Edition[]) => read(documents
      .filter(document => hasState(document) && !known.has(editionKey(document.document_id, document.version_number)))
      .map(document => ({
        profile_name: profile, document_id: document.document_id, expected_version_number: document.version_number,
      }))),
    refresh: () => read([...known.values()].map(entry => entry.revision)),
    subscribe(listener: () => void) {
      subscribers.add(listener);
      return () => { subscribers.delete(listener); };
    },
    version: () => version,
    lookup(document: Edition): SendingLookup {
      if (!hasState(document)) return null;
      const entry = known.get(editionKey(document.document_id, document.version_number));
      return entry ? entry.sending : "loading";
    },
  };
}

export type InvoiceSendings = ReturnType<typeof createInvoiceSendings>;
