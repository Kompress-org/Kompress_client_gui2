/** As declared in tables_data.proto. */
export const RecordDelivery = {
  None: 0, Waiting: 1, Delivered: 2, ReceiverRefused: 3, Refused: 4, Tested: 5, Unknown: 6, Undelivered: 7, Accepted: 8,
} as const;
export type RecordDelivery = typeof RecordDelivery[keyof typeof RecordDelivery];

export const deliveryLabels: Record<RecordDelivery, string> = {
  [RecordDelivery.None]: "",
  [RecordDelivery.Waiting]: "einvoicing-waiting",
  [RecordDelivery.Delivered]: "einvoicing-delivered",
  [RecordDelivery.ReceiverRefused]: "einvoicing-receiver-refused",
  [RecordDelivery.Refused]: "einvoicing-rejected",
  [RecordDelivery.Tested]: "einvoicing-tested",
  [RecordDelivery.Unknown]: "einvoicing-unknown",
  [RecordDelivery.Undelivered]: "einvoicing-undelivered",
  [RecordDelivery.Accepted]: "einvoicing-accepted",
};

export type RecordStatus = {
  supported: boolean;
  dynamic: boolean;
  state: "open" | "locked" | "sealed" | "unknown";
  manual: boolean;
  deliveryState: RecordDelivery;
  deliveryReason: string;
  retired: string | null;
  inherited: boolean;
  ownerTable: string | null;
  ownerId: string | null;
  ownerRetired: boolean;
  revision: string;
};

export type RecordAction = "lock" | "unlock" | "retire" | "restore";

export function availableActions(row: RecordStatus): RecordAction[] {
  if (!row.supported || row.inherited || row.state === "sealed" || row.state === "unknown") return [];
  if (row.deliveryState !== RecordDelivery.None && row.deliveryState !== RecordDelivery.Refused
    && row.deliveryState !== RecordDelivery.Tested) return [];
  if (row.retired) return ["restore"];
  const actions: RecordAction[] = [];
  if (row.manual) actions.push("unlock");
  else if (row.state === "open") actions.push("lock");
  actions.push("retire");
  return actions;
}

export function restricted(row?: RecordStatus) {
  return !!row?.supported && (row.state !== "open" || row.inherited || !!row.retired);
}
