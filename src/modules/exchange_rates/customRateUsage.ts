import { permissionsPermit, tableCapabilities, type Permission } from "../../auth/authz.ts";
import { exactRecordTarget, normalizeRecordId } from "../../records/lib/openExactRecord.ts";

export const UsageState = { Editable: 1, Locked: 2, Sealed: 3, ReadOnly: 4 } as const;
export type UsageState = typeof UsageState[keyof typeof UsageState];

export type CustomRateUsageAmount = {
  amount_column: string;
  rate_group: string;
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
  return table === "custom_rates" && !!profile && profile !== "global" && normalizeRecordId(id) === id
    && tableCapabilities(permissions, profile, table).canRead
    && permissionsPermit(permissions, `exchange-rates:${profile}`, "read");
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
      || !row.amounts.length || row.amounts.some(amount => !amount.amount_column.trim()
        || normalizeRecordId(amount.custom_rate_version) !== amount.custom_rate_version)) throw staleUsage();
    seen.add(key);
  }
  return { ...page, rows: [...previous?.rows ?? [], ...page.rows] };
}

function staleUsage() {
  return Object.assign(new Error(), { i18n_key: "fx-usage-stale" });
}

export function usageRecords(profile: string, data: CustomRateUsage, permissions: Permission[]) {
  return data.rows.flatMap(row => {
    const target = exactRecordTarget(profile, row.table_name, row.record_id);
    const access = tableCapabilities(permissions, profile, row.table_name);
    if (!target || !access.canRead) return [];
    const state = row.state === UsageState.Editable && !access.canUpdate ? UsageState.ReadOnly : row.state;
    return [{ ...row, state, target, key: usageKey(row) }];
  });
}
