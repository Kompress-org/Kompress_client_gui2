import type { TemplateDeletionTable, TemplateRetainedTable } from "../api.ts";
import { normalizeRecordId } from "../../records/lib/openExactRecord.ts";
import type { InvoiceTemplateSummary } from "./invoiceTemplates.ts";

export type TemplateDeletionReview = {
  deleting: TemplateDeletionTable[];
  retained: TemplateRetainedTable[];
  hasData: boolean;
};

function exactId(value: unknown): value is string {
  return typeof value === "string" && normalizeRecordId(value) === value;
}

// A table can supply several profiles. Each mapping is identified by its attachment and collection path.
export function templateDeletionReview(response: unknown, deleting: TemplateDeletionTable[], template: InvoiceTemplateSummary,
  active: InvoiceTemplateSummary | undefined, profile: string): TemplateDeletionReview | undefined {
  if (!response || typeof response !== "object" || !("retained_tables" in response) || !Array.isArray(response.retained_tables)) return;
  if (template.profileLocal && (deleting.length || active !== template || !template.existingTables)) return;
  const generated = new Set(deleting.map(table => table.table_definition_id));
  const installations = new Set(deleting.map(table => table.profile_name));
  const sources = new Map<string, TemplateRetainedTable>();
  const attachments = new Map<string, { first: TemplateRetainedTable; paths: Map<string, string> }>();
  const retained: TemplateRetainedTable[] = [];
  for (const table of response.retained_tables) {
    if (!table || typeof table !== "object") return;
    const { table_definition_id, schema_id, profile_name, table_name, table_revision, applied_template_version_id,
      attachment_id, attachment_schema_id, attachment_profile_name, has_rows, collection_path, parent_link_column_id } = table;
    if (![table_definition_id, schema_id, table_revision, applied_template_version_id, attachment_id, attachment_schema_id].every(exactId)
      || [profile_name, table_name, attachment_profile_name].some(name => typeof name !== "string" || !name.trim())
      || typeof has_rows !== "boolean" || typeof collection_path !== "string"
      || (collection_path === "" ? parent_link_column_id !== null || table_name !== template.inputTableName
        : !collection_path.trim() || !exactId(parent_link_column_id))
      || generated.has(table_definition_id) || installations.has(attachment_profile_name)) return;
    const source = sources.get(table_definition_id);
    if (source && (source.schema_id !== schema_id || source.table_revision !== table_revision || source.has_rows !== has_rows
      || source.profile_name !== profile_name || source.table_name !== table_name)) return;
    const attachment = attachments.get(attachment_id) ?? { first: table, paths: new Map<string, string>() };
    if (attachment.first.attachment_profile_name !== attachment_profile_name || attachment.first.attachment_schema_id !== attachment_schema_id
      || attachment.first.applied_template_version_id !== applied_template_version_id || attachment.paths.has(collection_path)) return;
    attachment.paths.set(collection_path, table_name);
    attachments.set(attachment_id, attachment);
    const row = { table_definition_id, schema_id, profile_name, table_name, table_revision, applied_template_version_id,
      attachment_id, attachment_schema_id, attachment_profile_name, has_rows, collection_path, parent_link_column_id };
    sources.set(table_definition_id, row);
    retained.push(row);
  }
  for (const { first, paths } of attachments.values()) {
    if (!paths.has("") || installations.has(first.attachment_profile_name)) return;
    if (template.profileLocal && first.attachment_profile_name !== profile) return;
    installations.add(first.attachment_profile_name);
    if (active && first.attachment_profile_name === profile) {
      if (!active.existingTables || active.templateVersionId !== first.applied_template_version_id
        || active.existingTables.root_table !== paths.get("")
        || active.existingTables.lists.some(list => paths.get(list.collection_path) !== list.table_name)) return;
    }
  }
  if (active?.existingTables && !retained.some(table => table.attachment_profile_name === profile)) return;
  return { deleting, retained, hasData: retained.some(table => table.has_rows) };
}

export async function approveTemplateDeletion(
  current: () => boolean,
  review: () => Promise<TemplateDeletionReview | undefined>,
  confirm: (plan: TemplateDeletionReview) => Promise<boolean>,
) {
  if (!current()) return;
  const plan = await review();
  if (!current()) return;
  if (!plan) throw { i18n_key: "template-workspace-delete-stale" };
  if (await confirm(plan) && current()) return plan;
}
