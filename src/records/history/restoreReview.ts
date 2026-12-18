import type { RecordCell, RecordFieldKind } from "../lib/recordCell.ts";

export type RestoreCopy = {
  id: string; version: string; entry: string | null; overridden: boolean; underlying: RecordCell | null;
};

export type RestoreChange = {
  copyBefore: RestoreCopy | null; copyAfter: RestoreCopy | null;
  column: string; fieldType: RecordFieldKind; before: RecordCell | null; after: RecordCell | null; sourceChanged: boolean;
};

type RestoreItem = {
  table: string; id: string; version: string; changes: RestoreChange[];
  incompatibleColumns: string[];
  issue: "missing" | "moved" | "extra" | "restricted" | "unavailable" | "ledger" | "incompatible" | null;
};

export type RestorePreview = {
  previewToken: string; changes: RestoreChange[]; items: RestoreItem[];
};

export function canRestore(preview: RestorePreview | undefined, includeOwned: boolean) {
  if (!preview?.previewToken || (!includeOwned && preview.items.length)) return false;
  if (preview.items.some(item => item.issue !== null)) return false;
  return preview.changes.length > 0 || preview.items.some(item => item.changes.length > 0);
}
