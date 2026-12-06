import { recordsApi } from "@/records/api";
import { POSTING_TEMPLATES_TABLE } from "@/modules/accounting/lib/postingTemplates";
import { AMOUNT_INPUT_KEY, editableTemplate, lineRow, needsAmountInput, type EditorTemplate, type StoredInput, type StoredLine } from "@/modules/accounting/lib/postingTemplateEditor";

const INPUTS = "post_inputs";
const LINES = "post_lines";
const VALUES = "post_values";
const ROWS = 200;

type Hit = { id: string; content_json?: unknown };

const text = (value: unknown) => value == null ? "" : String(value);

function rowOf(hit: Hit): Record<string, unknown> {
  return JSON.parse(text(hit.content_json) || "{}") as Record<string, unknown>;
}

async function rowsOf(profile: string, table: string, templateId: string): Promise<Record<string, unknown>[]> {
  const response = await recordsApi.searchTableByColumn(profile, table, "template_id", templateId, ROWS);
  return ((response.hits ?? []) as Hit[]).map(rowOf);
}

async function revisionOf(profile: string, table: string, id: string): Promise<number> {
  const response = await recordsApi.getRecord(profile, table, id);
  const row = response?.row ?? response;
  const revision = Number((row?.data ?? response?.data ?? {}).row_revision);
  if (!Number.isInteger(revision) || revision < 1) throw new Error(`Record ${table}/${id} has no revision`);
  return revision;
}

/** The template as the simple editor shows it, or null when copying it would drop a part. */
export async function loadEditableTemplate(profile: string, templateId: string): Promise<EditorTemplate | null> {
  const [header, inputRows, lineRows, valueRows] = await Promise.all([
    recordsApi.getRecord(profile, POSTING_TEMPLATES_TABLE, templateId),
    rowsOf(profile, INPUTS, templateId),
    rowsOf(profile, LINES, templateId),
    rowsOf(profile, VALUES, templateId),
  ]);
  const name = text(((header?.row ?? header)?.data ?? header?.data ?? {}).name);
  const inputs: StoredInput[] = inputRows.map((row) => ({ key: text(row.key).trim(), kind: text(row.kind).trim(), required: row.required === true || row.required === "true" || row.required === "t" }));
  const lines: StoredLine[] = lineRows
    .sort((left, right) => Number(left.ordinal) - Number(right.ordinal))
    .map((row) => ({
      account: text(row.account).trim(), accountInput: text(row.account_input).trim(), side: text(row.side).trim(), amountKind: text(row.amount_kind).trim(),
      amountInput: text(row.amount_input).trim(), amountRate: text(row.amount_rate).trim(), amountScript: text(row.amount_script).trim(), whenInput: text(row.when_input).trim(),
    }));
  return editableTemplate(name, inputs, lines, valueRows.length);
}

/**
 * Creates an inactive template, adds its input and lines, then activates it, so
 * the server checks the finished template as a whole. A failed save removes
 * what it created.
 */
export async function createTemplate(profile: string, tableId: string, template: EditorTemplate, inputLabel: string): Promise<string> {
  const created: Array<[string, string]> = [];
  const create = async (table: string, data: Record<string, string | boolean>) => {
    const id = text((await recordsApi.createRecord(profile, table, data))?.inserted_id);
    if (!id) throw new Error(`Record in ${table} was saved without an id`);
    created.push([table, id]);
    return id;
  };
  try {
    const name = template.name.trim();
    const templateId = await create(POSTING_TEMPLATES_TABLE, { name, target_table_id: tableId, active: false });
    if (needsAmountInput(template)) {
      await create(INPUTS, { template_id: templateId, ordinal: "0", key: AMOUNT_INPUT_KEY, label: inputLabel, kind: "money", required: true });
    }
    for (const [index, line] of template.lines.entries()) await create(LINES, lineRow(templateId, line, index));
    await recordsApi.updateRecord(profile, POSTING_TEMPLATES_TABLE, templateId, { name, target_table_id: tableId, active: true }, await revisionOf(profile, POSTING_TEMPLATES_TABLE, templateId));
    return templateId;
  } catch (cause) {
    for (const [table, id] of created.reverse()) {
      try { await recordsApi.deleteRecord(profile, table, id, await revisionOf(profile, table, id)); } catch { /* the original error is the one to report */ }
    }
    throw cause;
  }
}
