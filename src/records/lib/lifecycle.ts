import type { RecordAction, RecordStatus } from "../../shared/api/generated/types/desktop/record_actions.ts";
import { RecordDelivery } from "../../shared/api/generated/types/proto/tables_data.ts";

export { RecordDelivery };
export type { RecordAction, RecordStatus };

type DeliveryInfo = { label: string; tone: "info" | "warning"; notice?: string };

export function deliveryInfo(state: RecordDelivery): DeliveryInfo | undefined {
  switch (state) {
    case RecordDelivery.None: return undefined;
    case RecordDelivery.Waiting: return { label: "einvoicing-waiting", tone: "info" };
    case RecordDelivery.Delivered: return { label: "einvoicing-delivered", tone: "info" };
    case RecordDelivery.Accepted: return { label: "einvoicing-accepted", tone: "info" };
    case RecordDelivery.ReceiverRefused:
      return { label: "einvoicing-receiver-refused", tone: "warning", notice: "einvoicing-correct-issued" };
    case RecordDelivery.Refused:
      return { label: "einvoicing-rejected", tone: "warning", notice: "einvoicing-fix-refused" };
    case RecordDelivery.NotSent: return { label: "einvoicing-not-sent", tone: "warning", notice: "einvoicing-fix-refused" };
    case RecordDelivery.SendAgain: return { label: "einvoicing-uncertain", tone: "warning", notice: "einvoicing-verify-outcome" };
    case RecordDelivery.Tested:
      return { label: "einvoicing-tested", tone: "warning", notice: "einvoicing-sandbox-detail" };
    case RecordDelivery.Unknown:
      return { label: "einvoicing-unknown", tone: "warning", notice: "einvoicing-verify-outcome" };
    case RecordDelivery.Undelivered:
      return { label: "einvoicing-undelivered", tone: "warning", notice: "einvoicing-give-xml" };
  }
}

/** By column, the table that fills it in. */
export type LockedColumns = ReadonlyMap<string, string>;

export function lockedColumns(row: RecordStatus): LockedColumns {
  return new Map(row.lockedColumns.map(({ column, table }) => [column, table]));
}

export function restricted(row?: RecordStatus) {
  return !!row?.supported && (row.lockState !== "open" || row.inherited || !!row.retired);
}

/** Whether something else still protects the record after the person's own lock is gone. */
export function protectedWithoutManualLock(action: RecordAction, after: RecordStatus) {
  return action === "remove_manual_lock" && restricted(after);
}
