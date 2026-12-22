import type { Delivery, InvoiceTarget } from "./api";
import { archivePending, Protocol, TransferStatus, type ProviderEnvironment } from "./postman/model.ts";

/** As `InvoiceSendingState` of einvoicing.proto. The server decides the state. */
export const SendingState = {
  NotSent: 1, Sending: 2, Unconfirmed: 3, Sent: 4, IssuedWithoutTransfer: 5, Rejected: 6, Failed: 7,
  NotDelivered: 8, EarlierSent: 9, EarlierUnconfirmed: 10,
} as const;
export type SendingState = typeof SendingState[keyof typeof SendingState];

export type InvoiceRevision = InvoiceTarget["document_revision"];
export type InvoiceSending = {
  document_revision: InvoiceRevision;
  state: SendingState;
  can_send: boolean;
  /** A sent ordinary invoice whose channel has a credit note mapping. */
  can_credit: boolean;
  due_date: string;
  delivery_id: string | null;
  delivery_channel: string;
  environment: ProviderEnvironment;
};

export type SendingView = {
  label: string;
  /** What to do or know next. */
  help?: string;
  tone: "success" | "warning" | "error";
  /** The delivery itself holds the next step. */
  opensDelivery?: boolean;
};

export const sendingViews: Record<SendingState, SendingView> = {
  [SendingState.NotSent]: { label: "documents-xml-issued-unsent", tone: "warning" },
  [SendingState.Sending]: { label: "einvoicing-pending", tone: "warning", opensDelivery: true },
  [SendingState.Unconfirmed]: { label: "einvoicing-unconfirmed", help: "documents-xml-verify", tone: "warning", opensDelivery: true },
  [SendingState.Sent]: { label: "documents-xml-sent", tone: "success", opensDelivery: true },
  [SendingState.IssuedWithoutTransfer]: { label: "postman-issued", tone: "warning" },
  [SendingState.Rejected]: { label: "einvoicing-rejected", tone: "error" },
  [SendingState.Failed]: { label: "einvoicing-failed", tone: "error" },
  [SendingState.NotDelivered]: { label: "documents-xml-undelivered", help: "documents-xml-undelivered-help", tone: "error", opensDelivery: true },
  [SendingState.EarlierSent]: { label: "documents-xml-earlier", help: "documents-xml-earlier-sent", tone: "warning" },
  [SendingState.EarlierUnconfirmed]: {
    label: "documents-xml-earlier-open", help: "documents-xml-earlier-unconfirmed", tone: "warning", opensDelivery: true,
  },
};

export function sendingView(sending: InvoiceSending, delivery?: Delivery): SendingView {
  const view = sendingViews[sending.state];
  if (!delivery || sending.delivery_id !== delivery.id || sending.delivery_channel !== delivery.channel
    || sending.state !== SendingState.Sent) return view;
  if (delivery.protocol === Protocol.Ipostar && delivery.tracking?.transfer !== TransferStatus.Sent) {
    return sendingViews[SendingState.Sending];
  }
  const label = delivery.protocol === Protocol.Ipostar ? "documents-xml-delivered" : view.label;
  if (delivery.archive_id) return { ...view, label, help: "documents-xml-done" };
  if (archivePending(delivery)) return { ...view, label, tone: "warning", help: "delivery-archive-pending" };
  return { ...view, label };
}

/** Said before another version is issued. It never prevents issuing. */
export function newVersionWarning(state: SendingState | 0) {
  switch (state) {
    case SendingState.Sent:
    case SendingState.IssuedWithoutTransfer:
    case SendingState.EarlierSent: return "documents-xml-earlier-sent";
    case SendingState.Sending:
    case SendingState.Unconfirmed:
    case SendingState.EarlierUnconfirmed: return "documents-xml-earlier-unconfirmed";
    case SendingState.NotDelivered: return "documents-xml-undelivered-help";
    default: return null;
  }
}

export function deliveryPath({ document_revision, delivery_id, delivery_channel }: InvoiceSending) {
  if (!delivery_id) return null;
  return `/einvoicing?${new URLSearchParams({
    profile: document_revision.profile_name, channel: delivery_channel, delivery: delivery_id,
  })}`;
}

/** What a delivery link selects. A link into another profile selects nothing here. */
export function deliveryTarget(params: URLSearchParams, profile: string) {
  const linked = params.get("profile") === profile;
  return { channel: linked && params.get("channel") || "", delivery: linked && params.get("delivery") || undefined };
}
