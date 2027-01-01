import { requireRowRevision } from "@/records/lib/rowRevision";
import { invoke } from "@tauri-apps/api/core";
import { recordsApi } from "@/records/api";
import { CARRY_FORWARD_CONDITIONS, CARRY_FORWARD_LINES } from "@/modules/accounting/lib/accounting";
import { accountSuggestionsFromResponse } from "@/records/lib/accountSuggestions";
import { recordResolvedLinks } from "@/records/lib/linkVersions";
import { conditionChanges, lineConditions, lineRecord, lineShape, type CarryConditionRow, type CarryLine, type CarryLineRow, type SimpleLine, type TypedLine } from "@/modules/accounting/lib/carryForwardStreams";

type Loaded = { data: Record<string, string>; response: any };

function text(value: unknown): string {
  return value == null ? "" : String(value);
}

async function loadTable(profile: string, table: string): Promise<Loaded[]> {
  const count = Number(await recordsApi.getRecordCount(profile, table));
  const responses = await Promise.all(Array.from({ length: count }, (_, index) => recordsApi.getRecordAtPosition(profile, table, index + 1)));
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
    id: data.id, revision: requireRowRevision(data.row_revision), lineId: data.line_id,
    attribute: data.attribute.trim(), operator: data.operator.trim(), value: data.value,
  }));
  return lineRows.map(({ data, response }) => {
    const links = recordResolvedLinks(response);
    const target = links.target_account;
    const counter = links.counter_account;
    const row: CarryLineRow = {
      id: data.id, revision: requireRowRevision(data.row_revision), transferId: data.transfer_id, label: data.label,
      kind: data.kind.trim(), groupBy: data.group_by.trim(), take: data.take.trim(), takeAmount: data.take_amount, takeQuantity: data.take_quantity,
      whenSign: data.when_sign.trim(), targetMode: data.target_mode.trim(), targetAccountId: data.target_account,
      counterAccountId: data.counter_account, counterNumber: data.counter_account ? text(counter?.effective?.row_display_values?.[0]).trim() : "",
      targetNumber: data.target_account ? text(target?.effective?.row_display_values?.[0]).trim() : "", rewriteFrom: data.rewrite_from,
    };
    const own = conditions.filter((condition) => condition.lineId === row.id);
    return { row, conditions: own, shape: lineShape(row, own) };
  });
}

/** The id of the account with exactly this number. */
export async function accountId(profile: string, accountNumber: string): Promise<string> {
  accountNumber = await invoke<string>("normalize_account_number", { value: accountNumber });
  const response = await recordsApi.searchTable(profile, "ledger_accounts", accountNumber, 50);
  const found = accountSuggestionsFromResponse(response).find((suggestion) => suggestion.number === accountNumber);
  if (!found?.id) throw { i18n_key: "accounting-carry-account-missing", args: { account: accountNumber } };
  return found.id;
}

/** Saves a stream line and its conditions; `existing` is replaced in place. */
export async function saveCarryLine(profile: string, transferId: string, line: SimpleLine | TypedLine, existing?: CarryLine): Promise<void> {
  if (line.kind === "simple") {
    const normalize = (value: string) => invoke<string>("normalize_account_number", { value });
    line = { ...line,
      source: line.source.kind === "accounts" ? { kind: "accounts", accounts: await Promise.all(line.source.accounts.map(normalize)) } : line.source,
      except: await Promise.all(line.except.map(normalize)),
    };
  }
  const targetNumber = line.kind === "typed" ? line.target : line.target.kind === "account" ? line.target.number : "";
  const targetId = targetNumber ? await accountId(profile, targetNumber) : "";
  const counterId = line.counterAccount ? await accountId(profile, line.counterAccount) : "";
  const data = lineRecord(transferId, line, targetId, counterId);
  let lineId = existing?.row.id ?? "";
  if (existing) await recordsApi.updateRecord(profile, CARRY_FORWARD_LINES, existing.row.id, data, existing.row.revision);
  else lineId = text((await recordsApi.createRecord(profile, CARRY_FORWARD_LINES, data))?.inserted_id);
  if (!lineId) throw new Error("Carry-forward line was saved without an id");
  const changes = conditionChanges(existing?.conditions ?? [], line.kind === "typed" ? [] : lineConditions(line));
  for (const condition of changes.remove) await recordsApi.deleteRecord(profile, CARRY_FORWARD_CONDITIONS, condition.id, condition.revision);
  for (const condition of changes.create) await recordsApi.createRecord(profile, CARRY_FORWARD_CONDITIONS, { line_id: lineId, ...condition });
}

export async function deleteCarryLine(profile: string, line: CarryLine): Promise<void> {
  for (const condition of line.conditions) await recordsApi.deleteRecord(profile, CARRY_FORWARD_CONDITIONS, condition.id, condition.revision);
  await recordsApi.deleteRecord(profile, CARRY_FORWARD_LINES, line.row.id, line.row.revision);
}
