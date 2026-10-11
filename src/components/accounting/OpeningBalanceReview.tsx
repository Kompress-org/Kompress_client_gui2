import { useTranslation } from "@/i18n";
import type { AccountingPeriod, CarryForward, CarryForwardAllocation, CarryForwardIssue, PeriodBalance } from "@/lib/accounting";
import { CARRY_FORWARD_TABLES, CARRY_ISSUE_FIXED_FROM_ZERO, CARRY_ISSUE_LEFT_BEHIND, CARRY_ISSUE_MATCHES_NOTHING, CARRY_ISSUE_MISSING_TARGET, CARRY_ISSUE_QUANTITY_NOT_CARRIED, CARRY_ISSUE_REST_CONFLICT, CARRY_ISSUE_USED_TWICE, OPENING_FINAL, PERIOD_OPEN } from "@/lib/accounting";
import { isBalanced, periodLabel } from "@/lib/accountingWorkspace";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { uiText } from "@/lib/uiText";
import { uiTable } from "@/lib/uiTable";

const TABLE_LABELS = {
  accounting_carry_forward_transfers: "accounting-carry-table-transfers",
  accounting_carry_forward_lines: "accounting-carry-table-lines",
  accounting_carry_forward_conditions: "accounting-carry-table-conditions",
} as const;

/** Issues that name a predecessor account and say what of it is affected. */
const ACCOUNT_ISSUES = {
  [CARRY_ISSUE_USED_TWICE]: "accounting-carry-issue-used-twice",
  [CARRY_ISSUE_REST_CONFLICT]: "accounting-carry-issue-rest-conflict",
  [CARRY_ISSUE_MISSING_TARGET]: "accounting-carry-issue-missing-target",
  [CARRY_ISSUE_QUANTITY_NOT_CARRIED]: "accounting-carry-issue-quantity",
  [CARRY_ISSUE_FIXED_FROM_ZERO]: "accounting-carry-issue-fixed-from-zero",
  [CARRY_ISSUE_MATCHES_NOTHING]: "accounting-carry-issue-matches-nothing",
} as const;

function lineName(allocation: CarryForwardAllocation): string {
  return allocation.line_label || `#${allocation.line_id}`;
}

function CarryIssue({ issue }: { issue: CarryForwardIssue }) {
  const { t } = useTranslation();
  const key = ACCOUNT_ISSUES[issue.kind as keyof typeof ACCOUNT_ISSUES];
  if (!key) return null;
  return <FeedbackAlert tone="warning">{t(key, {
    account: issue.account,
    lines: issue.line_ids.map((id) => `#${id}`).join(", "),
    amount: issue.amount,
    currency: issue.currency,
    quantity: issue.quantity,
    denomination: issue.denomination_currency,
  })}</FeedbackAlert>;
}

export function OpeningBalanceReview({ period, previous, opening, balances, canEdit, onEdit }: {
  period: AccountingPeriod;
  previous?: AccountingPeriod;
  opening?: CarryForward;
  balances: PeriodBalance[];
  canEdit: boolean;
  onEdit: (table: string) => void;
}) {
  const { t } = useTranslation();
  const hasPrevious = !!period.previous_period_id && period.previous_period_id !== "0";
  return <div className="space-y-4">
    <div><h2 className="text-lg font-semibold">{t("accounting-opening-balances")}</h2><p className={uiText.help}>{t("accounting-opening-review-help")}</p></div>
    {hasPrevious ? <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted p-3 text-sm"><span>{previous ? periodLabel(previous) : t("accounting-source-unavailable")}</span><span aria-hidden="true">→</span><span>{periodLabel(period)}</span></div>
      : <FeedbackAlert tone="info">{t("accounting-root-no-opening")}</FeedbackAlert>}
    {previous?.status === PERIOD_OPEN && <FeedbackAlert tone="info">{t("accounting-opening-provisional-help")}</FeedbackAlert>}
    {balances.length > 0 && <div className="overflow-x-auto rounded-lg border"><Table><TableHeader><TableRow><TableHead>{t("accounting-account")}</TableHead><TableHead className="text-right">{t("accounting-opening")}</TableHead></TableRow></TableHeader><TableBody>
      {balances.map((row) => <TableRow key={`${row.account}:${row.currency}`}><TableCell>{row.account}</TableCell><TableCell className={uiTable.numericCell}>{row.opening_balance} {row.currency}</TableCell></TableRow>)}
    </TableBody></Table></div>}
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">{t("accounting-mappings")}</h3>
        {canEdit && <div className="flex flex-wrap gap-2">{CARRY_FORWARD_TABLES.map((table) => <Button key={table} variant="outline" onClick={() => onEdit(table)}>{t(TABLE_LABELS[table])}</Button>)}</div>}
      </div>
      <p className={uiText.help}>{t("accounting-record-assignments-help")}</p>
      {opening && opening.sources.length === 0 && <p className={uiText.help}>{t("accounting-no-explicit-assignments")}</p>}
      {opening?.sources.map((source) => {
        const allocations = opening.allocations.filter((allocation) => allocation.transfer_id === source.transfer_id);
        const issues = opening.issues.filter((issue) => issue.transfer_id === source.transfer_id);
        const leftBehind = issues.filter((issue) => issue.kind === CARRY_ISSUE_LEFT_BEHIND);
        return <div key={source.transfer_id} className="space-y-3 rounded-lg border p-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{source.source_profile_name || t("accounting-carry-first-year")}</span>
            <Badge variant="outline">{t(source.status === OPENING_FINAL ? "accounting-final" : "accounting-provisional")}</Badge>
            {source.conversion_rate && <span className={uiText.hint}>{t("accounting-carry-rate", { rate: source.conversion_rate })}</span>}
          </div>
          {allocations.length > 0 ? <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>{t("accounting-source-account")}</TableHead><TableHead>{t("accounting-carry-line")}</TableHead><TableHead>{t("accounting-target-account")}</TableHead><TableHead className="text-right">{t("accounting-opening")}</TableHead></TableRow></TableHeader><TableBody>
            {allocations.map((allocation, index) => <TableRow key={`${allocation.line_id}:${allocation.source_account}:${allocation.target_account}:${index}`}><TableCell>{allocation.source_account || t("accounting-carry-typed")}</TableCell><TableCell>{lineName(allocation)}</TableCell><TableCell>{allocation.target_account}</TableCell><TableCell className={uiTable.numericCell}>{allocation.amount} {opening.currency}{allocation.quantity && ` · ${allocation.quantity} ${allocation.denomination_currency}`}</TableCell></TableRow>)}
          </TableBody></Table></div> : <p className={uiText.help}>{t("accounting-no-explicit-assignments")}</p>}
          {issues.filter((issue) => issue.kind !== CARRY_ISSUE_LEFT_BEHIND).map((issue, index) => <CarryIssue key={`${issue.kind}:${issue.account}:${index}`} issue={issue} />)}
          {leftBehind.length > 0 && <div className="space-y-2">
            <h4 className="text-sm font-medium">{t("accounting-unassigned-balances")}</h4>
            <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>{t("accounting-source-account")}</TableHead><TableHead className="text-right">{t("accounting-amount")}</TableHead></TableRow></TableHeader><TableBody>
              {leftBehind.map((issue) => <TableRow key={issue.account}><TableCell>{issue.account}</TableCell><TableCell className={uiTable.numericCell}>{issue.amount} {issue.currency}{issue.quantity && ` · ${issue.quantity} ${issue.denomination_currency}`}</TableCell></TableRow>)}
            </TableBody></Table></div>
          </div>}
        </div>;
      })}
      {opening && !isBalanced(opening.opening_total) && <FeedbackAlert tone="warning">{t("accounting-carry-not-balanced", { amount: opening.opening_total, currency: opening.currency })}</FeedbackAlert>}
      {!canEdit && <p className={uiText.help}>{t("accounting-catalog-unavailable")}</p>}
    </section>
  </div>;
}
