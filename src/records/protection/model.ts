import type { ExactRecordTarget } from "../lib/openExactRecord.ts";
// Values from kompress.tables_data, validated on the Rust side.
export const Outcome = { Unlock: 1, CreateCopy: 2, ResolveFirst: 3, Final: 4 } as const;
export type Outcome = typeof Outcome[keyof typeof Outcome];
export const Cause = {
  Unspecified: 0, ManualLock: 1, Retired: 2, TakenByRecord: 3, FilledFromRecord: 4,
  ConnectedDocumentIssued: 5, SalesDocument: 6, DocumentIssued: 7, InvoiceIssued: 8,
  DeliveryPending: 9, PeriodClosed: 10, SingleEntryPeriodClosed: 11, BankMatch: 12,
  InventoryResult: 13, ProfileApproved: 14,
} as const;
export type Cause = typeof Cause[keyof typeof Cause];
export type ProtectedRecord = Pick<ExactRecordTarget, "profile" | "table" | "id">;
export type Reason = {
  cause: Cause;
  outcome: Outcome;
  columns: string[];
  coversLines: boolean;
  source: ProtectedRecord | null;
  sourceLabel: string;
  periodId: string | null;
  owner: ProtectedRecord | null;
  protectedAt: string | null;
  protectedBy: string;
  note: string;
  sourceReplaces: boolean;
};
export type Confirmation = { challenge: string; code: string };
export type RecordUnlock = { id: string; record: ProtectedRecord | null; unlockedBy: string; byYou: boolean; locksAt: string };
export type Review = { reasons: Reason[]; confirmation: Confirmation | null };
export function sameRecord(a: ProtectedRecord, b: ProtectedRecord) {
  return a.profile === b.profile && a.table === b.table && a.id === b.id;
}

export type Intent = { kind: "update"; columns: string[] } | { kind: "insert" } | { kind: "delete" };

export function applies(reason: Reason, intent: Intent) {
  switch (intent.kind) {
    case "insert": return reason.coversLines;
    // Column locks can still refuse the delete. The server knows which ones do.
    case "delete": return !reason.columns.length;
    case "update": return !intent.columns.length || !reason.columns.length ||
      reason.columns.some(column => intent.columns.includes(column));
  }
}

export function matchesCode(input: string, confirmation: Confirmation | null) {
  return !!confirmation && /^[a-zA-Z0-9]{4}$/.test(input)
    && input.toUpperCase() === confirmation.code.toUpperCase();
}

export function lineOwner(profile: string, column: string | null | undefined,
  fields: readonly { dataKey: string; linkTargetTable?: string }[], values: Record<string, string> | string[]): ProtectedRecord | null {
  if (!column) return null;
  const index = fields.findIndex(field => field.dataKey === column);
  const table = fields[index]?.linkTargetTable;
  const id = Array.isArray(values) ? values[index] : values[column];
  return table && typeof id === "string" && /^[1-9]\d*$/.test(id) ? { profile, table, id } : null;
}
