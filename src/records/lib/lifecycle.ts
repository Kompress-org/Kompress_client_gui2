export type RecordStatus = {
  supported: boolean;
  dynamic: boolean;
  state: "open" | "locked" | "sealed" | "unknown";
  manual: boolean;
  retired: string | null;
  inherited: boolean;
  ownerTable: string | null;
  ownerId: string | null;
  ownerRetired: boolean;
  ownerColumn: string | null;
  reviewLinkColumns: string[];
  revision: string;
};

export type RecordAction = "lock" | "unlock" | "seal" | "retire" | "restore";

export function availableActions(row: RecordStatus): RecordAction[] {
  if (!row.supported || row.inherited || row.state === "sealed" || row.state === "unknown") return [];
  if (row.retired) return ["restore"];
  const actions: RecordAction[] = [];
  if (row.manual) actions.push("unlock");
  else if (row.state === "open") actions.push("lock");
  actions.push("retire", "seal");
  return actions;
}

export function restricted(row?: RecordStatus) {
  return !!row?.supported && (row.state !== "open" || row.inherited || !!row.retired);
}
