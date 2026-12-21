import type { Delivery } from "../../modules/einvoicing/api.ts";
import { DeliveryStatus } from "../../modules/einvoicing/delivery.ts";
import { MlsStatus, Protocol, ProviderEnvironment, TransferStatus } from "../../modules/einvoicing/postman/model.ts";
import { DocumentState, type DocumentSnapshot } from "./documentSnapshot.ts";

type Edition = Pick<DocumentSnapshot, "state" | "document_id" | "version_number" | "invoice_xml">;
export type InvoiceDelivery = {
  status: "loading" | "unavailable" | "unsent" | "sending" | "unconfirmed" | "sent" | "rejected" | "failed" | "noTransfer";
  sandbox?: boolean;
  canSubmit?: boolean;
  deadline?: string;
};

export function invoiceChannel(document: Edition) {
  return document.state === DocumentState.Finalized ? document.invoice_xml?.channel : undefined;
}

export function awaitingSubmission(delivery: InvoiceDelivery | null) {
  return delivery?.status === "unsent" || delivery?.status === "noTransfer";
}

export function invoiceDelivery({ status, tracking, protocol }: Pick<Delivery, "status" | "tracking" | "protocol">): InvoiceDelivery {
  switch (status) {
    case DeliveryStatus.Pending: return { status: "sending" };
    case DeliveryStatus.Unconfirmed: return { status: "unconfirmed" };
    case DeliveryStatus.Rejected: return { status: "rejected", canSubmit: true };
    case DeliveryStatus.Failed: return { status: "failed", canSubmit: true };
    case DeliveryStatus.Accepted: {
      if (!tracking) return { status: protocol === Protocol.Ipostar ? "unconfirmed" : "sent" };
      const sandbox = tracking.environment === ProviderEnvironment.Sandbox || tracking.mls === MlsStatus.Simulated;
      if (tracking.mls === MlsStatus.Rejected) return { status: "rejected", sandbox };
      switch (tracking.transfer) {
        case TransferStatus.Queued:
        case TransferStatus.Sending: return { status: "sending", sandbox };
        case TransferStatus.Sent: return { status: "sent", sandbox };
        case TransferStatus.Failed: return { status: "failed", sandbox };
        case TransferStatus.Issued: return { status: "noTransfer", sandbox };
        default: return { status: "unconfirmed", sandbox };
      }
    }
    default: return { status: "unavailable" };
  }
}

function editionKey(id: string, revision: number) {
  return JSON.stringify([id, revision]);
}

// ListDeliveries returns the newest attempts first. A live-record submission
// has no revision and says nothing about any issued edition of that record.
function indexDeliveries(profile: string, channel: string, deliveries: Delivery[]) {
  const index = new Map<string, InvoiceDelivery>();
  for (const delivery of deliveries) {
    const revision = delivery.document_revision;
    if (delivery.retried || delivery.channel.toLowerCase() !== channel || revision?.profile_name !== profile) continue;
    const key = editionKey(revision.document_id, revision.expected_version_number);
    if (!index.has(key)) index.set(key, invoiceDelivery(delivery));
  }
  return index;
}

export function createInvoiceHistory(profile: string, list: (profile: string, channel: string) => Promise<Delivery[]>) {
  const channels = new Map<string, Map<string, InvoiceDelivery> | null>();
  const pending = new Map<string, Promise<Delivery[]>>();
  const deadlines = new Map<string, string>();
  const subscribers = new Set<() => void>();
  let version = 0;
  function notify() {
    version++;
    for (const subscriber of subscribers) subscriber();
  }

  async function load(name: string, refresh = false) {
    const channel = name.toLowerCase();
    if (!refresh && (pending.has(channel) || channels.has(channel))) return;
    const request = list(profile, name);
    pending.set(channel, request);
    if (channels.delete(channel)) notify();
    try {
      const deliveries = await request;
      if (pending.get(channel) === request) channels.set(channel, indexDeliveries(profile, channel, deliveries));
    } catch {
      if (pending.get(channel) === request) channels.set(channel, null);
    } finally {
      if (pending.get(channel) === request) {
        pending.delete(channel);
        notify();
      }
    }
  }

  return {
    load,
    subscribe(listener: () => void) {
      subscribers.add(listener);
      return () => { subscribers.delete(listener); };
    },
    version: () => version,
    setDeadline(document: Edition, deadline: string) {
      const key = editionKey(document.document_id, document.version_number);
      if ((deadlines.get(key) ?? "") === deadline) return;
      deadlines.set(key, deadline);
      notify();
    },
    lookup(document: Edition): InvoiceDelivery | null {
      const channel = invoiceChannel(document);
      if (!channel) return null;
      const key = editionKey(document.document_id, document.version_number);
      const deadline = deadlines.get(key);
      const index = channels.get(channel.toLowerCase());
      if (index === undefined) return { status: "loading", deadline };
      if (index === null) return { status: "unavailable", deadline };
      const delivery = index.get(key);
      return delivery ? { ...delivery, deadline } : { status: "unsent", canSubmit: true, deadline };
    },
  };
}

export type InvoiceHistory = ReturnType<typeof createInvoiceHistory>;
