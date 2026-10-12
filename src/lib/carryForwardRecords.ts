import { api } from "@/api/tauri";
import { CARRY_FORWARD_CONDITIONS, CARRY_FORWARD_LINES } from "@/lib/accounting";
import { accountSuggestionsFromResponse } from "@/lib/forms/accountSuggestions";
import { recordResolvedLinks } from "@/lib/forms/linkVersions";
import { conditionChanges, lineConditions, lineRecord, lineShape, type CarryConditionRow, type CarryLine, type CarryLineRow, type SimpleLine, type TypedLine } from "@/lib/carryForwardStreams";

type Loaded = { data: Record<string, string>; response: any };

function text(value: unknown): string {
  return value == null ? "" : String(value);
}

async function loadTable(profile: string, table: string): Promise<Loaded[]> {
  const count = Number(await api.getRecordCount(profile, table));
  const responses = await Promise.all(Array.from({ length: count }, (_, index) => api.getRecordAtPosition(profile, table, index + 1)));
  return responses.map((response) => {
    const row = response?.row ?? response;
    const raw: Record<string, unknown> = row?.data ?? response?.data ?? {};
    return { data: Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, text(value)])), response };
  }).filter((loaded) => loaded.data.id);
}

/** Every carry-forward line of the profile with its conditions. */
export async function loadCarryLines(profile: string): Promise<CarryLine[]> {
  const [lineRows, conditionRows] = await Promise.all([loadTable(profile, CARRY_FORWARD_LINES), loadTable(profile, CARRY_FORWARD_CONDITIONS)]);
  const conditions: CarryConditionRow[] = conditionRows.map(({ data }) => ({
    id: data.id, revision: Number(data.row_revision || 0), lineId: data.line_id,
    attribute: data.attribute.trim(), operator: data.operator.trim(), value: data.value,
  }));
  return lineRows.map(({ data, response }) => {
    const target = recordResolvedLinks(response).target_account;
    const row: CarryLineRow = {
      id: data.id, revision: Number(data.row_revision || 0), transferId: data.transfer_id, label: data.label,
      kind: data.kind.trim(), groupBy: data.group_by.trim(), take: data.take.trim(), takeAmount: data.take_amount, takeQuantity: data.take_quantity,
      whenSign: data.when_sign.trim(), targetMode: data.target_mode.trim(), targetAccountId: data.target_account,
      targetPath: data.target_account ? text(target?.saved?.row_display_values?.[0]).trim() : "", rewriteFrom: data.rewrite_from,
    };
    const own = conditions.filter((condition) => condition.lineId === row.id);
    return { row, conditions: own, shape: lineShape(row, own) };
  });
}

/** The id of the account with exactly this path. */
export async function accountId(profile: string, path: string): Promise<string> {
  const response = await api.searchTable(profile, "ledger_accounts", path, 50);
  const found = accountSuggestionsFromResponse(response).find((suggestion) => suggestion.path === path);
  if (!found?.id) throw { i18n_key: "accounting-carry-account-missing", args: { account: path } };
  return found.id;
}

/** Saves a stream line and its conditions; `existing` is replaced in place. */
export async function saveCarryLine(profile: string, transferId: string, line: SimpleLine | TypedLine, existing?: CarryLine): Promise<void> {
  const targetPath = line.kind === "typed" ? line.target : line.target.kind === "account" ? line.target.path : "";
  const targetId = targetPath ? await accountId(profile, targetPath) : "";
  const data = lineRecord(transferId, line, targetId);
  let lineId = existing?.row.id ?? "";
  if (existing) await api.updateRecord(profile, CARRY_FORWARD_LINES, existing.row.id, data, existing.row.revision);
  else lineId = text((await api.createRecord(profile, CARRY_FORWARD_LINES, data))?.inserted_id);
  if (!lineId) throw new Error("Carry-forward line was saved without an id");
  const changes = conditionChanges(existing?.conditions ?? [], line.kind === "typed" ? [] : lineConditions(line));
  for (const condition of changes.remove) await api.deleteRecord(profile, CARRY_FORWARD_CONDITIONS, condition.id, condition.revision);
  for (const condition of changes.create) await api.createRecord(profile, CARRY_FORWARD_CONDITIONS, { line_id: lineId, ...condition });
}

export async function deleteCarryLine(profile: string, line: CarryLine): Promise<void> {
  for (const condition of line.conditions) await api.deleteRecord(profile, CARRY_FORWARD_CONDITIONS, condition.id, condition.revision);
  await api.deleteRecord(profile, CARRY_FORWARD_LINES, line.row.id, line.row.revision);
}
