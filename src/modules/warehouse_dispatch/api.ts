import type { RowRevision } from "@/records/lib/rowRevision";
import { invoke } from "@/shared/api/transport";

export type Order = { profile: string; table: string; id: string; revision: RowRevision };
export type DispatchState = "Unavailable" | "Disabled" | "Ready" | "Issued";
export type Discrepancy = {
  cardId: string;
  card: string;
  product: string;
  required: string;
  available: string;
  missing: string;
};
export type Refusal = { outcome: "Shortage" | "Mismatch"; discrepancies: Discrepancy[] };
type Result = Refusal | { outcome: "Issued" } | { outcome: "AlreadyIssued" };

export const warehouseDispatch = {
  status: (order: Order) => invoke<DispatchState>("warehouse_dispatch_status", { order }),
  issue: (order: Order) => invoke<Result>("warehouse_dispatch", { order }),
};
