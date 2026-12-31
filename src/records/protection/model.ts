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
  wholeRecord: boolean;
  source: ProtectedRecord | null;
  sourceLabel: string;
  periodId: string | null;
  periodStart: string;
  periodEnd: string;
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
    case "delete": return reason.wholeRecord;
    case "update": return !intent.columns.length || reason.wholeRecord ||
      reason.columns.some(column => intent.columns.includes(column));
  }
}

export function matchesCode(input: string, confirmation: Confirmation | null) {
  return !!confirmation && /^[a-zA-Z0-9]{4}$/.test(input)
    && input.toUpperCase() === confirmation.code.toUpperCase();
}

/** The record a change belongs to. A line without an id belongs to the record that will own it. */
export type Target = { record: ProtectedRecord; ownerColumn?: string };

export function targetOf(profile: string, table: string, id: string, ownerColumn: string | null | undefined,
  fields: readonly { dataKey: string; linkTargetTable?: string }[], values: Record<string, string> | string[]): Target | null {
  if (id) return { record: { profile, table, id } };
  const index = fields.findIndex(field => field.dataKey === ownerColumn);
  const owner = fields[index]?.linkTargetTable;
  const link = Array.isArray(values) ? values[index] : values[ownerColumn ?? ""];
  return ownerColumn && owner && link && /^[1-9]\d*$/.test(link)
    ? { record: { profile, table: owner, id: link }, ownerColumn } : null;
}

/** Choosing another owner is how a new line leaves a protected record. */
export function intentOf(target: Target, columns: string[]): Intent | null {
  if (!target.ownerColumn) return { kind: "update", columns };
  return columns.every(column => column === target.ownerColumn) ? null : { kind: "insert" };
}
