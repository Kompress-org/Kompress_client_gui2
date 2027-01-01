/** As declared in tables_data.proto. */
export const RecordDelivery = {
  None: 0, Waiting: 1, Delivered: 2, ReceiverRefused: 3, Refused: 4, Tested: 5, Unknown: 6, Undelivered: 7, Accepted: 8,
  NotSent: 9, SendAgain: 10,
} as const;
export type RecordDelivery = typeof RecordDelivery[keyof typeof RecordDelivery];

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

export type RecordStatus = {
  supported: boolean;
  dynamic: boolean;
  lockState: "unlocked" | "locked" | "sealed" | "unknown";
  manual: boolean;
  deliveryState: RecordDelivery;
  deliveryReason: string;
  retired: string | null;
  inherited: boolean;
  ownerTable: string | null;
  ownerId: string | null;
  ownerRetired: boolean;
  revision: string;
  /** Columns that another record fills in. `table` is empty when this person may not read it. */
  lockedColumns: { column: string; table: string }[];
};

/** By column, the table that fills it in. */
export type LockedColumns = ReadonlyMap<string, string>;

export function lockedColumns(row: RecordStatus): LockedColumns {
  return new Map(row.lockedColumns.map(({ column, table }) => [column, table]));
}

export type RecordAction = "lock" | "unlock" | "retire" | "restore";

export function availableActions(row: RecordStatus): RecordAction[] {
  if (!row.supported || row.inherited || row.lockState === "sealed" || row.lockState === "unknown") return [];
  if (row.deliveryState !== RecordDelivery.None && row.deliveryState !== RecordDelivery.Refused
    && row.deliveryState !== RecordDelivery.NotSent && row.deliveryState !== RecordDelivery.Tested) return [];
  if (row.retired) return ["restore"];
  const actions: RecordAction[] = [];
  if (row.manual) actions.push("unlock");
  else if (row.lockState === "unlocked") actions.push("lock");
  actions.push("retire");
  return actions;
}

export function restricted(row?: RecordStatus) {
  return !!row?.supported && (row.lockState !== "unlocked" || row.inherited || !!row.retired);
}
