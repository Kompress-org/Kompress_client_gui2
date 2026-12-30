import { translate as tr } from "@/i18n";
import { hasInteractionRules } from "@/interactions/types";
import { recordsApi } from "@/records/api";
import { saveRecordWithReview } from "@/records/components/OwnerMoveReview";
import { runRecordInteractions } from "@/records/components/runRecordInteractions";
import { markManualValue, overrideWriteData, recordSaveInputs } from "@/records/lib/computedScripts";
import { hydrateLoadedRecord } from "@/records/lib/hydrateRecord";
import { fetchTableMetadata } from "@/records/lib/recordPrefetch";
import { recordSearchProfile } from "@/records/lib/searchProfile";
import { setFieldValue, type FormStateShape } from "@/records/lib/state";
import { useWorkspace } from "@/workspace/store";
import type { WorkspaceSession } from "@/workspace/workspaceCache";

export type ExistingLink = { profile: string; table: string; record: string; column: string; value: string };

/** What the record links to now, as its own page shows it. `other` is missing when the link is free and empty when what it links to has no name. */
export function linkedNow(form: Pick<FormStateShape, "fields" | "values" | "linkDisplayMap">, column: string, value: string) {
  const index = form.fields.findIndex(({ dataKey }) => dataKey === column);
  if (index < 0) return undefined;
  const id = form.values[index];
  return { index, same: id === value, other: id && id !== value ? form.linkDisplayMap[index] ?? "" : undefined };
}

/**
 * Writes one link into an existing record as its own page does, with the warnings of the table and the reviews before a save. `replace` is
 * asked before another link is given up. False when the person changed their mind.
 */
export async function linkExisting(session: WorkspaceSession | null | undefined, { profile, table, record, column, value }: ExistingLink,
  replace: (linked: string) => Promise<boolean>): Promise<boolean> {
  const { selectedProfile, schemaRevision } = useWorkspace.getState();
  const workspaceProfile = recordSearchProfile(profile, selectedProfile);
  const [metadata, loaded] = await Promise.all([
    fetchTableMetadata(session, schemaRevision, profile, workspaceProfile, table), recordsApi.getRecord(profile, table, record),
  ]);
  const { form } = hydrateLoadedRecord(profile, table, metadata, loaded, "id", record, {});
  const now = linkedNow(form, column, value);
  if (!now) throw new Error(tr("record-link-column-gone", { table, column }));
  if (now.same) return true;
  if (now.other !== undefined && !await replace(now.other)) return false;

  setFieldValue(form, now.index, value, true);
  markManualValue(form, now.index);
  if (hasInteractionRules(metadata.interactions)) {
    const at = (values: string[]) => (key: string) => values[form.fields.findIndex(({ dataKey }) => dataKey === key)] ?? "";
    const { status } = await runRecordInteractions({ rules: metadata.interactions, tableName: table, isNewRow: false, fields: form.fields,
      moneyCurrencies: metadata.moneyCurrencies, valueOf: at(form.values), baselineOf: at(form.baselineValues) });
    if (status === "cancel") return false;
  }
  const data = recordSaveInputs(form, form.baselineValues, index => form.quantityLedgerFields.has(index) || form.serverOwnedFields.has(index)
    || form.referenceDisplayFields.has(index));
  if (!await saveRecordWithReview(workspaceProfile, table, form.fields, form.id, overrideWriteData(data, form), form.rowRevision)) return false;
  // A page that shows the record reads it again.
  session?.invalidateCounts();
  useWorkspace.getState().bumpRecordDataRevision();
  return true;
}
