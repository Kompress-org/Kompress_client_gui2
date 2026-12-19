import { tableCapabilities, type Permission } from "../../auth/authz.ts";
import { exactRecordTarget, type ExactRecordTarget } from "../../records/lib/openExactRecord.ts";
import type { Money } from "../../shared/utils/money.ts";

export const WaitingReason = { Publication: 1, Coverage: 2, Unsupported: 3, MissingCustomRate: 4, Ready: 5, Owner: 6 } as const;
export type WaitingReason = typeof WaitingReason[keyof typeof WaitingReason];

export type WaitingConversion = {
  table_name: string;
  record_id: string;
  amount_column_name: string;
  amount: Money | null;
  rate_column: string;
  source_currency: string;
  target_currency: string;
  date: string;
  reason: WaitingReason;
};

export type WaitingConversionsResponse = { rows: WaitingConversion[]; has_more: boolean };

export function waitingRecords(profile: string, rows: WaitingConversion[], permissions: Permission[]) {
  const records = new Map<string, { target: ExactRecordTarget; amounts: WaitingConversion[] }>();
  for (const row of rows) {
    const target = exactRecordTarget(profile, row.table_name, row.record_id);
    if (!target) continue;
    const { canRead, canUpdate } = tableCapabilities(permissions, profile, target.table);
    if (!canRead || !canUpdate) continue;
    const key = JSON.stringify([target.table, target.id]);
    const record = records.get(key);
    if (record) record.amounts.push(row);
    else records.set(key, { target, amounts: [row] });
  }
  return [...records.values()];
}
