import type { RowRevision } from "./rowRevision.ts";
import type { RecordChange, ValueChange } from "./recordCell.ts";
import { parseRecordCommandError } from "./recordCommandError.ts";

export type OwnerMovePreview = {
  preview_token: string; changes: ValueChange[]; underlying_copies: ValueChange[]; records: RecordChange[];
  owner: { table_name: string; old_id: string; new_id: string } | null;
  hidden_records: number;
  refreshed_sources: {
    column: string; source_id: string; before_revision: RowRevision; after_revision: RowRevision;
    before_entry_id: string | null; after_entry_id: string | null;
  }[];
};

export async function saveWithReview<T>(actions: {
  save: (token: string | null) => Promise<T>;
  preview: () => Promise<OwnerMovePreview>;
  confirm: (preview: OwnerMovePreview) => Promise<boolean>;
}): Promise<T | null> {
  try {
    return await actions.save(null);
  } catch (error) {
    if (parseRecordCommandError(error)?.kind !== "review-required") throw error;
  }
  const preview = await actions.preview();
  if (!await actions.confirm(preview) || !preview.preview_token) return null;
  return actions.save(preview.preview_token);
}

export function moveReviewStatus(previews: readonly OwnerMovePreview[]) {
  const targets = new Set<string>();
  let overlap = false;
  for (const preview of previews) {
    for (const target of preview.records) {
      const key = JSON.stringify([target.table_name, target.id]);
      if (targets.has(key)) overlap = true;
      targets.add(key);
    }
  }
  // Independent writes cannot promise a combined result for a shared record.
  const blocked = overlap || previews.some(move => !move.preview_token || move.records.some(row => row.blocked_columns.length));
  return { overlap, blocked };
}
