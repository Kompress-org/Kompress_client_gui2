import type { RecordCell } from "./recordCell.ts";
import type { DuplicateMovement, DuplicatePreview } from "./recordDuplicate.ts";

export type LedgerSelection = { table_name: string; id: string; link_column: string; expected_revision: string };
export type Posting = { source: LedgerSelection; movements: DuplicateMovement[] };
export type Correction = {
  preview_token: string;
  rows: DuplicatePreview["rows"];
  balances: { id: string; column: string; before: RecordCell | null; after: RecordCell | null; blocked: boolean }[];
};

export const correctionLimit = 100;

export function samePosting(a: LedgerSelection, b: Pick<LedgerSelection, "id" | "table_name">) {
  return a.id === b.id && a.table_name === b.table_name;
}

// Selecting a second link on the same row must never silently move both.
export function togglePosting(selected: Posting[], item: Posting, checked: boolean): Posting[] {
  const match = selected.find(row => samePosting(row.source, item.source));
  if (checked) return match || selected.length >= correctionLimit ? selected : [...selected, item];
  return selected.filter(row => row !== match);
}

export function canConfirmCorrection(preview: Correction): boolean {
  return !!preview.preview_token && preview.balances.length > 0 && !preview.balances.some(entry => entry.blocked);
}
