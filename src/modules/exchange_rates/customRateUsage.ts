import { permissionsPermit, type Permission } from "../../auth/authz.ts";
import { exactRecordTarget, normalizeRecordId } from "../../records/lib/openExactRecord.ts";
import type { RecordChangeGuard, RecordChangePreview, RecordChangeRequest } from "../../records/lib/recordChanges.ts";
import { hasRecordDraft } from "../../records/lib/rowKey.ts";
import { requireRowRevision } from "../../records/lib/rowRevision.ts";
import type { RecordBuffer } from "../../workspace/store.ts";

export const UsageState = { Editable: 1, Locked: 2, Sealed: 3, ReadOnly: 4 } as const;
export type UsageState = typeof UsageState[keyof typeof UsageState];

export type CustomRateUsageAmount = {
  amount_column: string;
  rate_column: string;
  custom_rate_version: string;
  inherit_owner_rate: boolean;
  refreshable: boolean;
};

export type CustomRateUsageRow = {
  table_name: string;
  record_id: string;
  row_revision: string;
  state: UsageState;
  amounts: CustomRateUsageAmount[];
};

export type CustomRateUsage = {
  current_rate_version: string;
  rows: CustomRateUsageRow[];
  has_more: boolean;
};

export function canViewRateUsage(profile: string, table: string, id: string, permissions: Permission[]) {
  return table === "custom_rates" && !!profile.trim() && profile !== "global" && normalizeRecordId(id) === id
    && [`data:${profile}/${table}`, `exchange-rates:${profile}`].every(object =>
      permissionsPermit(permissions, object, "read") && !permissionsPermit(permissions, object, "deny_read"));
}

export function usageCursor(data?: CustomRateUsage) {
  const last = data?.rows.at(-1);
  return { afterTable: last?.table_name ?? "", afterId: last?.record_id ?? "0" };
}

export function usageKey(row: CustomRateUsageRow) {
  return JSON.stringify([row.table_name, row.record_id]);
}

/** A new rate generation or a repeated record invalidates the combined selection. */
export function appendUsagePage(previous: CustomRateUsage | undefined, page: CustomRateUsage): CustomRateUsage {
  const seen = new Set(previous?.rows.map(usageKey));
  if (normalizeRecordId(page.current_rate_version) !== page.current_rate_version
    || previous && previous.current_rate_version !== page.current_rate_version
    || page.has_more && !page.rows.length) throw staleUsage();
  for (const row of page.rows) {
    const key = usageKey(row);
    if (seen.has(key) || !row.table_name.trim() || normalizeRecordId(row.record_id) !== row.record_id
      || normalizeRecordId(row.row_revision) !== row.row_revision || !Object.values(UsageState).includes(row.state)
      || !row.amounts.length || row.amounts.some(amount => (!amount.rate_column.trim() && (!amount.amount_column.trim() || amount.refreshable))
        || normalizeRecordId(amount.custom_rate_version) !== amount.custom_rate_version)) throw staleUsage();
    seen.add(key);
  }
  return { ...page, rows: [...(previous?.rows ?? []), ...page.rows] };
}

function staleUsage() {
  return Object.assign(new Error(), { i18n_key: "fx-usage-stale" });
}

/** The server checks the family root grant. Child names need not appear in the login snapshot. */
export function usageRecords(profile: string, data: CustomRateUsage) {
  return data.rows.flatMap(row => {
    const target = exactRecordTarget(profile, row.table_name, row.record_id);
    if (!target) return [];
    const refresh = row.amounts.filter(amount => row.state === UsageState.Editable && amount.refreshable
      && !amount.inherit_owner_rate && BigInt(amount.custom_rate_version) < BigInt(data.current_rate_version));
    return [{ ...row, row_revision: requireRowRevision(row.row_revision), target, key: usageKey(row), refresh }];
  });
}

export type UsageRecord = ReturnType<typeof usageRecords>[number];

/** Each rate refreshes once, even when several amounts have accepted it. */
export function refreshRequest(row: UsageRecord): RecordChangeRequest {
  const refreshRateColumns = [...new Set(row.refresh.map(item => item.rate_column))];
  if (!refreshRateColumns.length) throw staleUsage();
  return { owner: null, refreshRateColumns, previewToken: null };
}

export function refreshDraft(buffers: readonly RecordBuffer[], row: UsageRecord, rateId: string, preview?: RecordChangePreview) {
  return [
    { table_name: "custom_rates", id: rateId },
    { table_name: row.table_name, id: row.record_id },
    ...(preview?.conversions ?? []),
    ...(preview?.ledgers ?? []),
    ...(preview?.affected_records ?? []),
  ].find(target => hasRecordDraft(buffers, row.target.profile, target.table_name, target.id));
}

/** Verify all selected members against both proofs, including members sharing the requested alias. */
export function approvedRefresh(row: UsageRecord, rateId: string, version: string, preview: RecordChangePreview): RecordChangeGuard | null {
  if (!preview.preview_token || !row.refresh.length || preview.ledgers.some(ledger => ledger.blocked_columns.length)) return null;
  for (const amount of row.refresh) {
    const change = preview.conversions.find(item => item.table_name === row.table_name && item.id === row.record_id
      && item.amount_column === amount.amount_column && item.rate_column === amount.rate_column);
    if (!change || change.waiting || change.before_waiting) return null;
    const before = amount.amount_column ? change.before : change.before_rate;
    const after = amount.amount_column ? change.after : change.after_rate;
    if (before?.custom_rate_record_id !== rateId || before.custom_rate_version !== amount.custom_rate_version
      || after?.custom_rate_record_id !== rateId || after.custom_rate_version !== version) return null;
  }
  return { ...refreshRequest(row), previewToken: preview.preview_token };
}
