import type { Delivery } from "./api";

/** As declared in einvoicing.proto. */
export const DeliveryStatus = { Accepted: 1, Rejected: 2, Failed: 3, Unconfirmed: 4, Pending: 5 } as const;
export type DeliveryStatus = typeof DeliveryStatus[keyof typeof DeliveryStatus];
export const DeliveryResolution = { Accepted: 1, NotAccepted: 2 } as const;
export type DeliveryResolution = typeof DeliveryResolution[keyof typeof DeliveryResolution];

export function archivePending(delivery: Pick<Delivery, "status" | "archive_requested" | "archive_id">) {
  return delivery.status === DeliveryStatus.Accepted && delivery.archive_requested && !delivery.archive_id;
}

export function mayReconcile(delivery: Pick<Delivery, "status" | "can_reconcile" | "retried" | "reconciliation">) {
  return delivery.can_reconcile && !delivery.retried && !delivery.reconciliation &&
    (delivery.status === DeliveryStatus.Failed || delivery.status === DeliveryStatus.Unconfirmed || delivery.status === DeliveryStatus.Pending);
}

export function statusLabel(status: DeliveryStatus) {
  switch (status) {
    case DeliveryStatus.Accepted: return "einvoicing-accepted";
    case DeliveryStatus.Rejected: return "einvoicing-rejected";
    case DeliveryStatus.Failed: return "einvoicing-failed";
    case DeliveryStatus.Pending: return "einvoicing-pending";
    case DeliveryStatus.Unconfirmed: return "einvoicing-unconfirmed";
  }
}
