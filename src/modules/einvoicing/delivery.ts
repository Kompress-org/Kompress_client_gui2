import type { Delivery } from "./api";

/** As declared in einvoicing.proto. */
export const DeliveryStatus = { Accepted: 1, Rejected: 2, Failed: 3, Unconfirmed: 4, Pending: 5 } as const;
export type DeliveryStatus = typeof DeliveryStatus[keyof typeof DeliveryStatus];
export const DeliveryResolution = { Accepted: 1, NotAccepted: 2 } as const;
export type DeliveryResolution = typeof DeliveryResolution[keyof typeof DeliveryResolution];

export function archivePending(delivery: Pick<Delivery, "status" | "archive_requested" | "archive_id">) {
  return delivery.status === DeliveryStatus.Accepted && delivery.archive_requested && !delivery.archive_id;
}

/** The provider already accepted this upload. Only its final failure is left to record. */
export function resolutions(status: DeliveryStatus): DeliveryResolution[] {
  return status === DeliveryStatus.Accepted ? [DeliveryResolution.NotAccepted]
    : [DeliveryResolution.Accepted, DeliveryResolution.NotAccepted];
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
