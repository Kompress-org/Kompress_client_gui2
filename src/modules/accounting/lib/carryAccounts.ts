import type { RowRevision } from "@/records/lib/rowRevision";
import type { AccountingPeriod } from "./accounting";
import type { Money } from "@/shared/utils/money";

export type CarryRecord = { id: string; revision: RowRevision; data: Record<string, string> };
export const CarryStatus = { Closed: 1, LeftOut: 2, NotCovered: 3, ProfitLoss: 4, Conflict: 5, CarriedDirectly: 6 } as const;
export type CarrySelectionStatus = typeof CarryStatus[keyof typeof CarryStatus];
export const CarryAction = { Include: 1, LeaveOut: 2, CarryDirect: 3 } as const;
export type CarrySelection = { account: string; root: string; balance: Money | null; status: CarrySelectionStatus; deciding_rule_id: string };
export type CarryRow = { root: string; account: string; target_account: string; amount: Money | null; opening_amount: Money | null; closing_journal_id: string; opening_journal_id: string; direct: boolean };
export type CarryAccounts = {
  settings: { target_period_id: string; source_period_id: string; closing_account: string; opening_account: string; root_level: number; allow_partial_roots: boolean } | null;
  source: AccountingPeriod | null;
  records: Record<"carry_account_settings" | "carry_account_rules" | "carry_account_closing_rules", CarryRecord[]>;
  closing_rules: { id: string; label: string; action: typeof CarryAction[keyof typeof CarryAction] }[];
  accounts: CarrySelection[];
  partial_roots: { root: string; closed: Money | null; kept: Money | null }[];
  not_covered_count: number;
  not_covered_total: Money | null;
  closing_account_balance: Money | null;
  balanced: boolean | null;
  problems: { kind: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11; root: string; account: string; amount: Money | null }[];
  visible_rows: CarryRow[];
  internal_rows: CarryRow[];
  closing_journal_ids: string[];
  opening_journal_ids: string[];
};
