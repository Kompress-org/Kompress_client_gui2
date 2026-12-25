import { tablesApi } from "@/tables/api";
import { workspaceApi } from "@/workspace/api";
import { scriptsApi } from "@/scripts/api";
import { recordsApi } from "@/records/api";
import { buildRecordFieldDefinitions } from "../../records/lib/recordFields";
import { formScriptsFromResponse } from "../../records/lib/scripts";
import { createEmptyFormState, syncBaseline, type FormStateShape } from "../../records/lib/state";
import { normalizeRecordId } from "../../records/lib/openExactRecord";
import { effectiveTableSetup } from "./effectiveTableSetup";

const snapshots = new Map<string, FormStateShape>();
const key = (server: string, user: string, profile: string, table: string) => JSON.stringify([server, user, profile, table]);

export function cloneCarryForm(form: FormStateShape): FormStateShape {
  return structuredClone(form);
}

/** Runs on every keystroke, so it keeps the form itself. Shown forms are replaced, never changed, and readers get a copy. */
export function rememberCarryForm(server: string, user: string, form: FormStateShape): void {
  snapshots.set(key(server, user, form.profileName, form.tableName), form);
}

export function rememberedCarryForm(server: string, user: string, profile: string, table: string): FormStateShape | undefined {
  const form = snapshots.get(key(server, user, profile, table));
  return form ? cloneCarryForm(form) : undefined;
}

export async function loadCarryForm(profile: string, table: string, timezone?: string, recordId?: string) {
  const navigation = await tablesApi.getRecordNavigation(`${profile}/${table}`);
  const [structure, details, scripts, loaded, carry] = await Promise.all([
    tablesApi.getTableStructure(profile, table), workspaceApi.getProfileDetails(profile), scriptsApi.getTableScripts(profile, table),
    recordId ? recordsApi.getRecord(profile, table, recordId) : recordsApi.getLastRecord(profile, table, navigation.effective),
    tablesApi.getCarryRules(profile, table),
  ]);
  const setup = effectiveTableSetup({ tableName: table, selectedProfile: profile, structure, profileDetails: details });
  if (setup.sources.structure !== "available" || setup.sources.profileDetails !== "available") throw new Error("Carry metadata is unavailable");
  const fields = buildRecordFieldDefinitions(structure.columns ?? structure.table_structure?.columns ?? [], details, table, formScriptsFromResponse(scripts));
  const state = createEmptyFormState(profile, table, fields, { userTimezone: timezone });
  state.ownerProfile = setup.ownerProfile ?? profile;
  state.carry = { effective: carry.effective, defaults_changed: carry.defaults_changed };
  const row = loaded.row ?? loaded.data ?? loaded;
  const data = row?.data ?? row ?? {};
  state.id = normalizeRecordId(data.id ?? row?.id ?? loaded.last_id ?? loaded.lastId) ?? "";
  state.values = fields.map((field) => field.childReference || data[field.dataKey] == null ? "" : String(data[field.dataKey]));
  fields.forEach((field, index) => {
    if (field.childReference) state.childReferenceFields.add(index);
    if (field.dataKey.startsWith("__link_display_")) state.referenceDisplayFields.add(index);
    if (field.linkedValue) state.serverOwnedFields.add(index);
    if (setup.columns.find((column) => column.name === field.dataKey)?.quantityLedger) state.quantityLedgerFields.add(index);
  });
  syncBaseline(state);
  return { form: state, carry };
}
