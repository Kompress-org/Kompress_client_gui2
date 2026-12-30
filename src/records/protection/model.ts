import type { ExactRecordTarget } from "../lib/openExactRecord.ts";
import type { RowRevision } from "../lib/rowRevision.ts";
import type { SaveOperation } from "../lib/saveOperation.ts";

// Values from kompress.tables_data, validated on the Rust side.
export const Outcome = { Open: 1, EditOnce: 2, CreateCopy: 3, ResolveFirst: 4, Final: 5 } as const;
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
export type Review = { outcome: Outcome; reasons: Reason[]; confirmation: Confirmation | null };
export type Edit =
  | { kind: "insert"; data: Record<string, unknown>; operation: SaveOperation }
  | { kind: "update"; id: string; revision: RowRevision; data: Record<string, unknown> }
  | { kind: "delete"; id: string; revision: RowRevision };

export function sameRecord(a: ProtectedRecord, b: ProtectedRecord) {
  return a.profile === b.profile && a.table === b.table && a.id === b.id;
}

export function relevant(reasons: readonly Reason[], columns: readonly string[], newLine = false) {
  if (newLine) return reasons.filter(reason => !reason.columns.length || reason.cause === Cause.SalesDocument);
  return reasons.filter(reason => !columns.length || !reason.columns.length ||
    reason.columns.some(column => columns.includes(column)));
}

export function outcomeFor(reasons: readonly Reason[], columns: readonly string[], newLine = false): Outcome {
  const outcomes = new Set(relevant(reasons, columns, newLine).map(reason => reason.outcome));
  for (const outcome of [Outcome.CreateCopy, Outcome.Final, Outcome.ResolveFirst, Outcome.EditOnce]) {
    if (outcomes.has(outcome)) return outcome;
  }
  return Outcome.Open;
}

export function matchesCode(input: string, confirmation: Confirmation | null) {
  return !!confirmation && /^[a-zA-Z0-9]{4}$/.test(input)
    && input.toUpperCase() === confirmation.code.toUpperCase();
}

export type Subject = { record: ProtectedRecord; kind: Edit["kind"] };
export const allowLabel = { update: "protection-allow", insert: "protection-allow-insert", delete: "protection-allow-delete" } as const;
export const activeLabel = { update: "protection-active", insert: "protection-active-insert", delete: "protection-active-delete" } as const;
export type Pass = Subject & { revision: string; confirmation: Confirmation; reasons: Reason[] };
export type Status = { record: ProtectedRecord; row?: { protections: Reason[] } };

export function statusFor<T extends Status>(record: ProtectedRecord, last: T | undefined) {
  return last && sameRecord(last.record, record) ? last : undefined;
}

// A new line may still move to another owner.
export function choosesOwner(subject: Subject | null, columns: readonly string[], ownerColumn: string | null | undefined) {
  return subject?.kind === "insert" && !!columns.length && columns.every(column => column === ownerColumn);
}

export function locked(subject: Subject, columns: string[], status: Status | undefined, pass: Pass | null) {
  const row = statusFor(subject.record, status)?.row;
  if (!row) return false;
  const requested = subject.kind === "update" ? columns : [];
  const outcome = outcomeFor(row.protections, requested, subject.kind === "insert");
  return outcome !== Outcome.Open && (outcome !== Outcome.EditOnce || !covers(pass, subject, requested));
}

export function covers(pass: Pass | null, subject: Subject, columns: readonly string[], refused = false) {
  if (!pass || pass.kind !== subject.kind || !sameRecord(pass.record, subject.record)) return false;
  if (subject.kind === "update" && !columns.length && !refused) return false;
  const outcome = outcomeFor(pass.reasons, columns, subject.kind === "insert");
  return outcome === Outcome.EditOnce || (refused && outcome === Outcome.Open);
}

export function lineOwner(profile: string, column: string | null | undefined,
  fields: readonly { dataKey: string; linkTargetTable?: string }[], values: Record<string, string>): ProtectedRecord | null {
  const table = column && fields.find(field => field.dataKey === column)?.linkTargetTable;
  const id = column && values[column];
  return table && id && /^[1-9]\d*$/.test(id) ? { profile, table, id } : null;
}
