import { ConnectionErrorCode, grpcErrorCode } from "../../connection_management/recovery.ts";
import { normalizeRecordId } from "../../records/lib/openExactRecord.ts";
import type { TemplateDeletionResponse, TemplateDeletionTable, TemplateRetainedTable } from "../api.ts";

export type TemplateDeletionReview = {
  deleting: TemplateDeletionTable[];
  retained: TemplateRetainedTable[];
  previewSnapshotIds: string[];
  hasData: boolean;
};

function exactId(value: unknown): value is string {
  return typeof value === "string" && normalizeRecordId(value) === value;
}

function completeTable(table: TemplateDeletionTable | TemplateRetainedTable) {
  return table && [table.table_definition_id, table.schema_id, table.table_revision, table.applied_template_revision_id].every(exactId)
    && typeof table.profile_name === "string" && !!table.profile_name.trim()
    && typeof table.table_name === "string" && !!table.table_name.trim();
}

// Only the server preview determines scope. Never filter or rebuild the reviewed arrays from the catalogue.
export function templateDeletionReview(response: TemplateDeletionResponse, profile?: string): TemplateDeletionReview {
  const deleting = response?.deletion_tables;
  const retained = response?.retained_tables;
  const previewSnapshotIds = response?.preview_snapshot_ids;
  if (!Array.isArray(previewSnapshotIds) || !previewSnapshotIds.every(exactId)
    || new Set(previewSnapshotIds).size !== previewSnapshotIds.length || (profile === undefined && previewSnapshotIds.length)
    || !Array.isArray(deleting) || !deleting.every(table => completeTable(table) && typeof table.review_token === "string" && !!table.review_token)
    || !Array.isArray(retained)
    || !retained.every(table => completeTable(table) && exactId(table.attachment_id) && exactId(table.attachment_schema_id)
      && typeof table.attachment_profile_name === "string" && !!table.attachment_profile_name.trim()
      && typeof table.has_rows === "boolean" && typeof table.collection_path === "string"
      && (table.collection_path ? exactId(table.parent_link_column_id) : table.parent_link_column_id === null))) {
    throw { i18n_key: "template-workspace-delete-stale" };
  }
  const ids = new Set(deleting.map(table => table.table_definition_id));
  const mappings = new Set(retained.map(table => table.attachment_id + "/" + table.collection_path));
  if ((profile !== undefined && (deleting.length || retained.some(table => table.attachment_profile_name !== profile)))
    || ids.size !== deleting.length || mappings.size !== retained.length || retained.some(table => ids.has(table.table_definition_id))) {
    throw { i18n_key: "template-workspace-delete-stale" };
  }
  return { deleting, retained, previewSnapshotIds, hasData: retained.some(table => table.has_rows) };
}

/** The first other profile the deletion would change, which Tauri refuses. Told before the person is asked to confirm. */
export function profileOutside({ deleting, retained }: TemplateDeletionReview, inScope: (profile: string) => boolean): string | undefined {
  return [...deleting.map(table => table.profile_name), ...retained.flatMap(table => [table.profile_name, table.attachment_profile_name])]
    .find(profile => !inScope(profile));
}

export async function deleteAfterReview(
  current: () => boolean,
  review: () => Promise<TemplateDeletionReview>,
  confirm: (plan: TemplateDeletionReview, changed: boolean) => Promise<boolean>,
  remove: (plan: TemplateDeletionReview) => Promise<void>,
) {
  let changed = false;
  while (current()) {
    const plan = await review();
    if (!current() || !await confirm(plan, changed) || !current()) return;
    try {
      await remove(plan);
      return plan;
    } catch (error) {
      // Only a stale commit warrants a new preview. Each attempt needs its own explicit approval.
      if (grpcErrorCode(error) !== ConnectionErrorCode.Aborted) throw error;
      changed = true;
    }
  }
}
