import { requireRowRevision, type RowRevision } from "../../records/lib/rowRevision.ts";

export const CASH_ROUNDING_RULES = "rounding_rules";
export const CASH_ROUNDING_ACCOUNTS = "rounding_accounts";

export type RoundingColumn = { id: string; name: string; type: string; currency: string; readOnly: boolean; quantityLedger: boolean };
export type RoundingTable = { id: string; name: string; accounting: boolean; columns: RoundingColumn[]; links: Array<{ columnId: string; targetId: string }> };
export type DueOption = { key: string; columnId: string; linkColumnId: string | null; label: string };
export type CashRoundingDraft = { paidColumnId: string; dueKey: string; methodColumnId: string; increment: string };
export type CashRoundingRecord = { id: string; revision: RowRevision; enabled: boolean; draft: CashRoundingDraft };
export type CashRoundingSetup = { table: RoundingTable; dueOptions: DueOption[]; record: CashRoundingRecord | null; accountsReady: boolean };

type ObjectValue = Record<string, unknown>;
function object(value: unknown): ObjectValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("cash-rounding-invalid-response");
  return value as ObjectValue;
}
function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error("cash-rounding-invalid-response");
  return value;
}
function string(value: unknown): string {
  if (typeof value !== "string") throw new Error("cash-rounding-invalid-response");
  return value;
}
export function roundingId(value: unknown): string {
  if (typeof value === "number" && (!Number.isSafeInteger(value) || value <= 0)) throw new Error("cash-rounding-invalid-response");
  const id = String(value);
  if (!/^[1-9][0-9]*$/.test(id) || BigInt(id) > 9223372036854775807n) throw new Error("cash-rounding-invalid-response");
  return id;
}
function boolean(value: unknown): boolean {
  if (value === true || value === "true" || value === "t") return true;
  if (value === false || value === "false" || value === "f") return false;
  throw new Error("cash-rounding-invalid-response");
}

export function roundingTables(details: unknown, catalog: unknown, profile: string): RoundingTable[] {
  const tables = list(object(details).tables).map(object).filter((table) => !table.global && table.profile_name === profile);
  const entries = list(object(catalog).tables).map(object).filter((table) => !table.global && table.profile_name === profile);
  const parsed = tables.map((table): RoundingTable => {
    const behaviors = object(table.column_behaviors);
    let accounting = false;
    const columns = list(table.columns).map(object).flatMap((column): RoundingColumn[] => {
      const name = string(column.name);
      const behavior = object(behaviors[name]);
      if (behavior.system) return [];
      accounting ||= behavior.generated_from === "accounting";
      return [{ id: roundingId(behavior.column_id), name, type: string(column.field_type).toLowerCase(),
        currency: string(column.currency), readOnly: boolean(behavior.read_only), quantityLedger: boolean(column.quantity_ledger) }];
    });
    if (new Set(columns.map((column) => column.id)).size !== columns.length) throw new Error("cash-rounding-invalid-response");
    return { id: roundingId(table.id), name: string(table.name), accounting, columns, links: [] };
  });
  for (const table of parsed) {
    const entry = entries.find((candidate) => roundingId(candidate.id) === table.id);
    if (!entry) throw new Error("cash-rounding-invalid-response");
    for (const dependency of list(entry.depends_on).map(object)) {
      const link = table.columns.find((column) => column.name === dependency.column_name);
      const target = parsed.find((candidate) => candidate.name === dependency.table_name);
      if (link && target && link.type.startsWith("link(")) table.links.push({ columnId: link.id, targetId: target.id });
    }
  }
  return parsed;
}

export function isEuroMoney(column: RoundingColumn): boolean {
  return column.type === "money" && column.currency === "EUR";
}
export function paidColumns(table: RoundingTable): RoundingColumn[] {
  return table.columns.filter((column) => isEuroMoney(column) && !column.readOnly && !column.quantityLedger);
}
export function dueOptions(table: RoundingTable, tables: RoundingTable[]): DueOption[] {
  const options: DueOption[] = table.columns.filter(isEuroMoney).map((column) => ({
    key: `local:${column.id}`, columnId: column.id, linkColumnId: null, label: column.name,
  }));
  for (const link of table.links) {
    const target = tables.find((candidate) => candidate.id === link.targetId);
    const local = table.columns.find((column) => column.id === link.columnId);
    if (!target || !local) continue;
    options.push(...target.columns.filter(isEuroMoney).map((column) => ({
      key: `${link.columnId}:${column.id}`, columnId: column.id, linkColumnId: link.columnId,
      label: `${local.name} → ${column.name}`,
    })));
  }
  return options;
}

export function roundingIncrement(value: string): string {
  const match = /^(0|1)?(?:\.([0-9]{1,2})0*)?$/.exec(value.trim());
  if (!match || (!match[1] && !match[2])) throw new Error("cash-rounding-invalid-increment");
  const cents = Number(match[1] ?? 0) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  if (cents <= 0 || cents > 100) throw new Error("cash-rounding-invalid-increment");
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

export function parseRoundingRecord(value: unknown, id: string, tableId: string): CashRoundingRecord {
  const row = object(value);
  const data = object(row.data);
  if (roundingId(data.table_id) !== tableId || roundingId(data.id) !== id) {
    throw new Error("cash-rounding-invalid-response");
  }
  let revision: RowRevision;
  try {
    revision = requireRowRevision(data.row_revision);
  } catch (cause) {
    throw new Error("cash-rounding-invalid-response", { cause });
  }
  const link = data.amount_due_link_column_id;
  const linkId = link === null || link === undefined || link === "" ? null : roundingId(link);
  return { id, revision, enabled: boolean(data.enabled), draft: {
    paidColumnId: roundingId(data.amount_paid_column_id),
    dueKey: `${linkId ?? "local"}:${roundingId(data.amount_due_column_id)}`,
    methodColumnId: roundingId(data.payment_method_column_id), increment: roundingIncrement(string(data.increment)),
  } };
}

export function sameRounding(left: CashRoundingDraft | null, right: CashRoundingDraft | null): boolean {
  if (!left || !right) return left === right;
  return left.paidColumnId === right.paidColumnId && left.dueKey === right.dueKey
    && left.methodColumnId === right.methodColumnId && left.increment === right.increment;
}

export function roundingSelection(setup: CashRoundingSetup, draft: CashRoundingDraft | null, paidColumnId: string | null) {
  const saved = setup.record?.enabled ? setup.record.draft : null;
  const initial = (id: string) => {
    if (setup.record?.draft.paidColumnId === id) return setup.record.draft;
    const methods = setup.table.columns.filter((column) => column.type === "accounting_payment_method");
    return { paidColumnId: id, dueKey: "", methodColumnId: methods.length === 1 ? methods[0].id : "", increment: "0.05" };
  };
  return {
    next: paidColumnId ? initial(paidColumnId) : null,
    discardsEdits: !!draft && !sameRounding(draft, initial(draft.paidColumnId)),
    removesSaved: !!saved && !paidColumnId,
    replacesSaved: !!saved && !!paidColumnId && draft?.paidColumnId === saved.paidColumnId && saved.paidColumnId !== paidColumnId,
  };
}

export function roundingData(setup: CashRoundingSetup, draft: CashRoundingDraft): Record<string, string | boolean | null> {
  const due = setup.dueOptions.find((option) => option.key === draft.dueKey);
  if (!setup.table.accounting || !paidColumns(setup.table).some((column) => column.id === draft.paidColumnId)
    || !due || due.columnId === draft.paidColumnId
    || !setup.table.columns.some((column) => column.id === draft.methodColumnId && column.type === "accounting_payment_method")) {
    throw new Error("cash-rounding-select-columns");
  }
  if (!setup.accountsReady) throw new Error("cash-rounding-accounts-required");
  return { table_id: setup.table.id, amount_paid_column_id: draft.paidColumnId,
    amount_due_column_id: due.columnId, amount_due_link_column_id: due.linkColumnId,
    payment_method_column_id: draft.methodColumnId, increment: roundingIncrement(draft.increment), enabled: true };
}

export type CashRoundingApi = {
  getProfileDetails(profile: string): Promise<unknown>;
  getTableCatalog(profile: string): Promise<unknown>;
  searchTableByColumn(profile: string, table: string, column: string, value: string, limit: number): Promise<unknown>;
  getRecord(profile: string, table: string, id: string): Promise<unknown>;
  getLastRecord(profile: string, table: string, mode: "id"): Promise<unknown>;
  createRecord(profile: string, table: string, data: Record<string, string | boolean | null>): Promise<unknown>;
  updateRecord(profile: string, table: string, id: string, data: Record<string, string | boolean | null>, revision: RowRevision): Promise<unknown>;
  deleteRecord(profile: string, table: string, id: string, revision: RowRevision): Promise<unknown>;
};

export async function loadCashRounding(api: CashRoundingApi, profile: string, tableName: string): Promise<CashRoundingSetup> {
  const [details, catalog] = await Promise.all([api.getProfileDetails(profile), api.getTableCatalog(profile)]);
  const tables = roundingTables(details, catalog, profile);
  const table = tables.find((candidate) => candidate.name === tableName);
  if (!table) throw new Error("cash-rounding-invalid-response");
  if (!table.accounting) return { table, dueOptions: [], record: null, accountsReady: false };
  const [search, accounts] = await Promise.all([
    api.searchTableByColumn(profile, CASH_ROUNDING_RULES, "table_id", table.id, 2),
    api.getLastRecord(profile, CASH_ROUNDING_ACCOUNTS, "id"),
  ]);
  const result = object(search);
  const hits = list(result.hits);
  if (hits.length > 1 || result.total_count !== hits.length) throw new Error("cash-rounding-invalid-response");
  const id = hits.length ? roundingId(object(hits[0]).id) : null;
  const record = id ? parseRoundingRecord(await api.getRecord(profile, CASH_ROUNDING_RULES, id), id, table.id) : null;
  return { table, dueOptions: dueOptions(table, tables), record, accountsReady: object(accounts).row != null };
}

export async function saveCashRounding(api: CashRoundingApi, profile: string, setup: CashRoundingSetup, draft: CashRoundingDraft | null): Promise<void> {
  let result: unknown;
  if (!draft) {
    if (!setup.record) return;
    result = await api.deleteRecord(profile, CASH_ROUNDING_RULES, setup.record.id, setup.record.revision);
  } else {
    const data = roundingData(setup, draft);
    result = setup.record
      ? await api.updateRecord(profile, CASH_ROUNDING_RULES, setup.record.id, data, setup.record.revision)
      : await api.createRecord(profile, CASH_ROUNDING_RULES, data);
  }
  if (object(result).success !== true) throw new Error("cash-rounding-save-refused");
}
