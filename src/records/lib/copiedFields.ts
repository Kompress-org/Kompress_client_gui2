import type { LedgerTargetChange } from "../components/LedgerChanges";

export type CopiedField = {
  column: string;
  field_type: string;
  source_table: string;
  source_id: string;
  source_version: string;
  latest_version: string;
  source_entry_id: string | null;
  latest_entry_id: string | null;
  copied: string | null;
  manual: string | null;
  latest: string | null;
  after: string | null;
};

export type CopiedSelection = {
  column: string;
  action: "refresh" | "reset_override" | "refresh_replace_override";
};

export type CopiedPreview = {
  fields: CopiedField[];
  preview_token: string;
  changes: LedgerTargetChange["changes"];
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
