import type { RecordCell, RecordFieldKind } from "../lib/recordCell.ts";
import type { RowRevision } from "../lib/rowRevision.ts";
import type { TimelineField } from "./timelineFields.ts";

export type KeepCurrent = {
  tableId: string; rowId: string; version: string; rowRevision: RowRevision; schemaRevision: RowRevision; columnId: string;
};

export type RestoreConflict = {
  keep: KeepCurrent;
  resolved: boolean;
  saved: TimelineField;
} & (
  | { kind: "removed"; current: null }
  | { kind: "definition_changed" | "currency_changed" | "ledger_input"; current: TimelineField }
);

export type RestoreCopy = {
  id: string; version: string; entry: string | null; overridden: boolean; underlying: RecordCell | null;
};

export type RestoreChange = {
  copyBefore: RestoreCopy | null; copyAfter: RestoreCopy | null;
  manualBefore: boolean | null; manualAfter: boolean | null;
  column: string; fieldType: RecordFieldKind; before: RecordCell | null; after: RecordCell | null; sourceChanged: boolean;
};

export type RestoreAction = "keep" | "recreate" | "move_back" | "delete_extra";
export type ItemDecision = { key: string; action: RestoreAction };

export type RestoreItem = {
  decisionKey: string; choices: RestoreAction[]; selected: RestoreAction | null;
  originalOwner: string | null; currentOwner: string | null;
  table: string; id: string; version: string; changes: RestoreChange[];
  conflicts: RestoreConflict[];
  issue: "missing" | "moved" | "extra" | "restricted" | "unavailable" | "ledger" | "incompatible" | null;
};

export type RestorePreview = {
  previewToken: string; changes: RestoreChange[]; conflicts: RestoreConflict[]; items: RestoreItem[];
};

export function restoreConflicts(preview: RestorePreview) {
  return [...preview.conflicts, ...preview.items.flatMap(item => item.conflicts)];
}

// Always submit in the preview's order, even when the user selected items in
// reverse. Match the exact choice objects from this preview, never field names.
export function restoreDecisions(preview: RestorePreview, selected: ReadonlySet<KeepCurrent>) {
  return restoreConflicts(preview)
    .filter(conflict => conflict.resolved || selected.has(conflict.keep))
    .map(conflict => conflict.keep);
}

export function itemDecisions(preview: RestorePreview, selected: ReadonlyMap<string, RestoreAction>): ItemDecision[] {
  return preview.items.flatMap(item => {
    const action = item.selected ?? selected.get(item.decisionKey);
    return action && item.decisionKey && item.choices.includes(action)
      ? [{ key: item.decisionKey, action }] : [];
  });
}

export function canRestore(preview: RestorePreview | undefined, includeOwned: boolean) {
  if (!preview?.previewToken || (!includeOwned && preview.items.length)) return false;
  if (preview.items.some(item => item.issue !== null
    && (!item.selected || !item.decisionKey || !item.choices.includes(item.selected)))) return false;
  if (restoreConflicts(preview).some(conflict => !conflict.resolved)) return false;
  return preview.changes.length > 0 || preview.items.some(item =>
    item.changes.length > 0 || (item.selected !== null && item.selected !== "keep"));
}
