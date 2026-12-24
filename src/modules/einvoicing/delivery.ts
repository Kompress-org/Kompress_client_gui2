import type { Delivery } from "./api";

/** As declared in einvoicing.proto. */
export const DeliveryStatus = { Accepted: 1, Rejected: 2, Failed: 3, Unconfirmed: 4, Pending: 5, Submitted: 6, Tested: 7 } as const;
export type DeliveryStatus = typeof DeliveryStatus[keyof typeof DeliveryStatus];
export const DeliveryResolution = { Accepted: 1, NotAccepted: 2 } as const;
export type DeliveryResolution = typeof DeliveryResolution[keyof typeof DeliveryResolution];

export function archivePending(delivery: Pick<Delivery, "status" | "archive_id">) {
  return delivery.status === DeliveryStatus.Accepted && !delivery.archive_id;
}

export function needsRefresh(delivery: Pick<Delivery, "status" | "archive_id">) {
  return delivery.status === DeliveryStatus.Submitted || delivery.status === DeliveryStatus.Pending || archivePending(delivery);
}

export function mayReconcile(delivery: Pick<Delivery, "status" | "can_reconcile" | "retried" | "reconciliation">) {
  if (!delivery.can_reconcile || delivery.retried) return false;
  if (delivery.status === DeliveryStatus.Submitted) return true;
  return !delivery.reconciliation &&
    (delivery.status === DeliveryStatus.Failed || delivery.status === DeliveryStatus.Unconfirmed || delivery.status === DeliveryStatus.Pending);
}

export function resolutionChoices(status: DeliveryStatus) {
  return status === DeliveryStatus.Submitted ? [DeliveryResolution.Accepted] : [DeliveryResolution.Accepted, DeliveryResolution.NotAccepted];
}

export function statusLabel(status: DeliveryStatus) {
  switch (status) {
    case DeliveryStatus.Submitted: return "einvoicing-waiting";
    case DeliveryStatus.Tested: return "einvoicing-tested";
    case DeliveryStatus.Accepted: return "einvoicing-accepted";
    case DeliveryStatus.Rejected: return "einvoicing-rejected";
    case DeliveryStatus.Failed: return "einvoicing-failed";
    case DeliveryStatus.Pending: return "einvoicing-pending";
    case DeliveryStatus.Unconfirmed: return "einvoicing-unconfirmed";
  }
}
