import type { RecordVersion } from "./openExactRecord.ts";
import type { RecordChange, ValueChange } from "./recordCell.ts";
import { parseRecordCommandError } from "./recordCommandError.ts";

export type OwnerMovePreview = {
  preview_token: string; changes: ValueChange[]; underlying_copies: ValueChange[]; records: RecordChange[];
  owner: { table_name: string; old_id: string; new_id: string } | null;
  hidden_records: number;
  refreshed_sources: {
    column: string; source_id: string; before_version: RecordVersion; after_version: RecordVersion;
    before_entry_id: string | null; after_entry_id: string | null;
  }[];
};

export async function saveWithReview<T>(actions: {
  save: (profiles: string[] | null, token: string | null) => Promise<T>;
  preview: (profiles: string[] | null) => Promise<OwnerMovePreview>;
  confirm: (preview: OwnerMovePreview) => Promise<boolean>;
  confirmProfiles: (profiles: string[]) => Promise<boolean>;
}, expectedProfiles: string[] | null = null): Promise<T | null> {
  async function attempt(profiles: string[] | null) {
    try {
      return await actions.save(profiles, null);
    } catch (error) {
      if (parseRecordCommandError(error)?.kind !== "review-required") throw error;
    }
    const preview = await actions.preview(profiles);
    if (!await actions.confirm(preview) || !preview.preview_token) return null;
    return actions.save(profiles, preview.preview_token);
  }

  try {
    return await attempt(expectedProfiles);
  } catch (error) {
    const details = parseRecordCommandError(error);
    if (expectedProfiles !== null || details?.kind !== "versioned-update-confirmation") throw error;
    const profiles = details.affected_profiles ?? [];
    return await actions.confirmProfiles(profiles) ? attempt(profiles) : null;
  }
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
