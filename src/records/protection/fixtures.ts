import { RecordDelivery, type RecordStatus } from "../lib/lifecycle.ts";
import { Cause, Outcome, type Reason } from "./model.ts";

export const order = { profile: "2026", table: "Orders", id: "9223372036854775807" };
export const line = { ...order, table: "Lines", id: "2" };
export const unlock = { record: order, unlockedBy: "Marta", byYou: true, locksAt: "2026-03-01T10:00:00Z" };

export function reason(values: Partial<Reason> = {}): Reason {
  return { cause: Cause.ManualLock, outcome: Outcome.Unlock, columns: [], coversLines: true,
    source: null, owner: null, sourceLabel: "", periodId: null, protectedAt: null, protectedBy: "",
    note: "", sourceReplaces: false, ...values };
}

export function status(values: Partial<RecordStatus> = {}): RecordStatus {
  return { supported: true, dynamic: true, state: "open", manual: false, retired: null, inherited: false,
    ownerTable: null, ownerId: null, ownerLinkColumn: null, protections: [], ownerRetired: false,
    unlock: null, deliveryState: RecordDelivery.None, deliveryReason: "", revision: "5", ...values };
}
