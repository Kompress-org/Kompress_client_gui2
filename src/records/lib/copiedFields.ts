import { normalizeRecordId, normalizeRecordVersion } from "./openExactRecord.ts";
import type { SourceRecordTarget } from "../history/sourceRecord.ts";
import type { RecordCell, RecordFieldKind } from "./recordCell.ts";
import type { LedgerTargetChange, ValueChange } from "../components/LedgerChanges";

export type CopiedField = {
  column: string;
  field_type: RecordFieldKind;
  source_table: string;
  source_id: string;
  source_version: string;
  latest_version: string;
  source_entry_id: string | null;
  latest_entry_id: string | null;
  copied: RecordCell | null;
  manual: RecordCell | null;
  latest: RecordCell | null;
  after: RecordCell | null;
};

export type CopiedSelection = {
  column: string;
  action: "refresh" | "reset_override" | "refresh_replace_override";
};

export type CopiedPreview = {
  fields: CopiedField[];
  preview_token: string;
  changes: ValueChange[];
  ledgers: LedgerTargetChange[];
};

export type CopiedChoice = "keep" | CopiedSelection["action"];

export function chooseCopiedField(
  selections: CopiedSelection[], field: CopiedField, choice: CopiedChoice,
): CopiedSelection[] {
  const others = selections.filter(item => item.column !== field.column);
  if (choice === "keep" || (field.manual == null && choice !== "refresh")) return others;
  return [...others, { column: field.column, action: choice }];
}

export function canApplyCopiedFields(review: CopiedPreview, selections: CopiedSelection[]) {
  return !!review.preview_token && selections.length > 0
    && !review.ledgers.some(ledger => ledger.blocked_columns.length > 0)
    && selections.every(selection => review.fields.some(field => field.column === selection.column
      && (selection.action === "refresh" || field.manual != null)));
}

export function copiedSourceTarget(
  profile: string, table: string, id: string, revision: string, field: CopiedField,
): SourceRecordTarget | null {
  const version = normalizeRecordVersion(field.source_version);
  const sourceId = normalizeRecordId(field.source_id);
  if (!version || !sourceId || !field.source_table || !normalizeRecordId(revision)
    || (field.source_entry_id !== null && !normalizeRecordId(field.source_entry_id))) return null;
  return {
    profile, table: field.source_table, id: sourceId, version,
    copy: { table, id, revision, field },
  };
}

export function sameCopiedMovement(entry: string | null, movements: readonly { entryId: string | null }[]) {
  return movements.length === 0 ? entry === null : movements.length === 1 && movements[0].entryId === entry;
}
