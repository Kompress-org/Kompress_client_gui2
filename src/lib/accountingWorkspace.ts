import { formatTemporal } from "./temporal.ts";
import { PERIOD_CLOSED, PERIOD_OPEN, PERIOD_YEAR, PERIOD_MONTH, PERIOD_PARTIAL, type AccountingPeriod } from "./accounting.ts";
import { normalizeRecordId } from "./forms/openExactRecord.ts";

export type AccountingView = "balances" | "reports" | "journal" | "opening" | "periods";
export type AccountingTableKind = "catalog" | "posting" | "transfer";
export type AccountingTable = {
  name: string;
  profile: string;
  kind: AccountingTableKind;
  accountColumn?: string;
  accountingDateColumn?: string;
  targetPeriodColumn?: string;
  sourcePeriodColumn?: string;
};
export type AccountingSourceRecord = { table: string; id: string };
export type AccountingRecordContext = {
  returnProfile: string;
  periodId: string;
  view: AccountingView;
  account?: string;
  closing?: boolean;
} & (
  | { kind: "journal"; journalId: string; sources: AccountingSourceRecord[] }
  | { kind: "transfer" }
  | { kind: "assignments"; sourceAccount?: string }
  | { kind: "catalog" }
);

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function accountingView(value: unknown): AccountingView {
  if (value === "reports" || value === "journal" || value === "opening" || value === "periods") return value;
  return "balances";
}

export function accountingLocation(profile: string, periodId: string, view: AccountingView, account = "", closing = false, journalId = ""): string {
  const params = new URLSearchParams({ profile, view });
  if (periodId) params.set("period", periodId);
  if (account) params.set("account", account);
  if (closing) params.set("closing", "1");
  if (journalId) params.set("journal", journalId);
  return `/accounting?${params}`;
}

/** Discover roles at the metadata boundary, never from user-assigned table names. */
export function accountingTables(details: unknown, profile: string): AccountingTable[] {
  const tables = object(details).tables;
  if (!Array.isArray(tables)) return [];
  return tables.flatMap((raw): AccountingTable[] => {
    const table = object(raw);
    if (typeof table.name !== "string" || (table.profile_name ?? table.profileName ?? profile) !== profile) return [];
    const columns = Array.isArray(table.columns) ? table.columns.map(object) : [];
    const behaviors = object(table.column_behaviors ?? table.columnBehaviors);
    const type = (column: Record<string, unknown>) => String(column.field_type ?? column.fieldType ?? "").toLowerCase();
    const generated = (column: Record<string, unknown>) => {
      const behavior = object(behaviors[String(column.name)]);
      return String(behavior.generated_from ?? behavior.generatedFrom ?? column.generated_from ?? column.generatedFrom ?? "").toLowerCase();
    };
    const account = columns.find((column) => type(column) === "account");
    if (account) return [{ name: table.name, profile, kind: "catalog", accountColumn: String(account.name) }];
    if (columns.some((column) => type(column) === "accounting_transfer" || type(column).startsWith("accounting_transfer_") || generated(column) === "accounting_transfer")) {
      const target = columns.find((column) => type(column) === "accounting_transfer_target_period");
      const source = columns.find((column) => type(column) === "accounting_transfer_source_period");
      return [{ name: table.name, profile, kind: "transfer", targetPeriodColumn: target ? String(target.name) : undefined, ...(source ? { sourcePeriodColumn: String(source.name) } : {}) }];
    }
    if (columns.some((column) => type(column) === "accounting" || generated(column) === "accounting")) {
      const account = columns.find((column) => type(column) === "link(ledger_accounts)" && generated(column) === "accounting");
      const date = columns.find((column) => type(column) === "date" && generated(column) === "accounting");
      return [{ name: table.name, profile, kind: "posting", accountColumn: account ? String(account.name) : undefined, ...(date ? { accountingDateColumn: String(date.name) } : {}) }];
    }
    return [];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export function journalSources(lines: readonly { sourceTableName: string; sourceRecordId: string }[]): AccountingSourceRecord[] {
  const seen = new Set<string>();
  return lines.flatMap((line) => {
    const id = normalizeRecordId(line.sourceRecordId);
    if (!line.sourceTableName || !id) return [];
    const key = JSON.stringify([line.sourceTableName, id]);
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ table: line.sourceTableName, id }];
  });
}

export function accountContains(parent: string, account: string): boolean {
  return !parent || account === parent || account.startsWith(`${parent}/`);
}

export function isBalanced(value: string): boolean {
  return /^-?0(?:\.0+)?$/.test(value.trim());
}

export type TransferBlock = "no-predecessor" | "target-closed" | "source-unavailable" | "source-open" | "already-generated" | "permission" | null;
export function transferBlock(target: AccountingPeriod | undefined, source: AccountingPeriod | undefined, generated: boolean, canGenerate: boolean): TransferBlock {
  if (!target?.previous_period_id || target.previous_period_id === "0") return "no-predecessor";
  if (target.status !== PERIOD_OPEN) return "target-closed";
  if (!source || source.id !== target.previous_period_id) return "source-unavailable";
  if (source.status !== PERIOD_CLOSED) return "source-open";
  if (generated) return "already-generated";
  if (!canGenerate) return "permission";
  return null;
}

export function periodLabel(period: AccountingPeriod): string {
  return `${period.profile_name} · ${formatTemporal(period.period_start)} – ${formatTemporal(period.period_end)}`;
}

export function accountingRecordScope(context?: AccountingRecordContext): string {
  return context ? JSON.stringify([context.kind, context.returnProfile, context.periodId, context.kind === "journal" ? context.journalId : ""]) : "";
}

export type ProfilePeriodState = { kind: "missing" } | { kind: "configured"; period: AccountingPeriod } | { kind: "conflict" };
export function profilePeriod(periods: readonly AccountingPeriod[]): ProfilePeriodState {
  if (periods.length === 0) return { kind: "missing" };
  if (periods.length !== 1) return { kind: "conflict" };
  return { kind: "configured", period: periods[0] };
}

export type PostingDateIssue = "required" | "invalid" | "outside" | null;
export function postingDateIssue(value: string, period: AccountingPeriod): PostingDateIssue {
  if (!value.trim()) return "required";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "invalid";
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return "invalid";
  return value < period.period_start || value > period.period_end ? "outside" : null;
}

/** Mirrors the server's whole-month spans without using today's date. */
export function accountingPeriodEnd(type: number, start: string, explicitEnd = ""): string | null {
  const validDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  if (!validDate(start)) return null;
  if (type === PERIOD_PARTIAL) return validDate(explicitEnd) && explicitEnd >= start ? explicitEnd : null;
  if ((type !== PERIOD_YEAR && type !== PERIOD_MONTH) || !start.endsWith("-01")) return null;
  const date = new Date(`${start}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + (type === PERIOD_YEAR ? 12 : 1), 0);
  const end = date.toISOString().slice(0, 10);
  return validDate(end) ? end : null;
}

export function accountingRangeLabel(start: string, end: string, locale: string): string {
  const format = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime())
      ? formatTemporal(value)
      : value;
  };
  return `${format(start)} – ${format(end)}`;
}


export async function loadAccountingPredecessors(
  profile: string,
  readableProfiles: readonly string[],
  load: (profile: string) => Promise<{ periods?: AccountingPeriod[] }>,
  current?: AccountingPeriod,
): Promise<{ periods: AccountingPeriod[]; unavailable: string[] }> {
  const profiles = [...new Set(readableProfiles)].filter((candidate) => candidate !== profile);
  const results = await Promise.allSettled(profiles.map(async (candidate) => load(candidate)));
  const periods: AccountingPeriod[] = [];
  const unavailable: string[] = [];
  results.forEach((result, index) => {
    if (result.status === "fulfilled") periods.push(...(result.value.periods ?? []));
    else unavailable.push(profiles[index]);
  });
  const referenced = new Set(periods.map((period) => period.previous_period_id));
  const candidates = periods.filter((period) => !referenced.has(period.id));
  if (current && !candidates.some((period) => period.id === current.id)) candidates.push(current);
  return { periods: candidates.sort((a, b) => b.period_end.localeCompare(a.period_end)), unavailable };
}
