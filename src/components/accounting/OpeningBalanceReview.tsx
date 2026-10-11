import { useTranslation } from "@/i18n";
import type { AccountingPeriod, CarryForward, CarryForwardLine, PeriodBalance } from "@/lib/accounting";
import { CARRY_BALANCE, CARRY_FORWARD_TABLES, CARRY_RESULT, OPENING_FINAL, PERIOD_OPEN, SHARE_FIXED, SHARE_PERCENT, SHARE_REST, STATEMENT_CLASSES } from "@/lib/accounting";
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
  accounting_carry_forward_values: "accounting-carry-table-values",
  accounting_carry_forward_destinations: "accounting-carry-table-destinations",
} as const;

export function CarryValue({ line }: { line: CarryForwardLine }) {
  const { t } = useTranslation();
  const value = line.kind === CARRY_BALANCE ? t("accounting-carry-kind-balance", { account: line.source_account })
    : line.kind === CARRY_RESULT ? t("accounting-carry-kind-result", { selection: line.result_classes.map((value) => STATEMENT_CLASSES.find((statementClass) => statementClass.value === value)?.code ?? "?").join(" + ") })
      : `${t("accounting-carry-kind-manual")}: ${line.manual_amount} ${line.currency}${line.manual_quantity ? ` · ${line.manual_quantity} ${line.denomination_currency}` : ""}`;
  const share = line.share === SHARE_FIXED ? ` · ${line.share_amount} ${line.currency}`
    : line.share === SHARE_PERCENT ? ` · ${line.share_amount} %`
      : line.share === SHARE_REST ? ` · ${t("accounting-carry-share-rest")}` : "";
  return <>{value}{share}</>;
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
        const lines = opening.lines.filter((line) => line.transfer_id === source.transfer_id);
        return <div key={source.transfer_id} className="space-y-3 rounded-lg border p-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{source.source_profile_name || t("accounting-carry-first-year")}</span>
            <Badge variant="outline">{t(source.status === OPENING_FINAL ? "accounting-final" : "accounting-provisional")}</Badge>
            {source.conversion_rate && <span className={uiText.hint}>{t("accounting-carry-rate", { rate: source.conversion_rate })}</span>}
          </div>
          {lines.length > 0 ? <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>{t("accounting-carry-value")}</TableHead><TableHead>{t("accounting-target-account")}</TableHead><TableHead className="text-right">{t("accounting-opening")}</TableHead></TableRow></TableHeader><TableBody>
            {lines.map((line) => <TableRow key={line.destination_id}><TableCell><CarryValue line={line} /></TableCell><TableCell>{line.target_account}</TableCell><TableCell className={uiTable.numericCell}>{line.amount} {line.currency}{line.quantity && ` · ${line.quantity} ${line.denomination_currency}`}</TableCell></TableRow>)}
          </TableBody></Table></div> : <p className={uiText.help}>{t("accounting-no-explicit-assignments")}</p>}
          {source.accounts_used_twice.length > 0 && <FeedbackAlert tone="warning">{t("accounting-carry-used-twice", { accounts: source.accounts_used_twice.join(", ") })}</FeedbackAlert>}
          {(source.left_behind_balances.length > 0 || source.left_behind_quantities.length > 0) && <div className="space-y-2">
            <h4 className="text-sm font-medium">{t("accounting-unassigned-balances")}</h4>
            <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>{t("accounting-source-account")}</TableHead><TableHead className="text-right">{t("accounting-amount")}</TableHead></TableRow></TableHeader><TableBody>
              {source.left_behind_balances.map((row) => <TableRow key={`${row.source_account}:${row.currency}`}><TableCell>{row.source_account}</TableCell><TableCell className={uiTable.numericCell}>{row.balance} {row.currency}</TableCell></TableRow>)}
              {source.left_behind_quantities.map((row) => <TableRow key={`${row.source_account}:${row.denomination_currency}`}><TableCell>{row.source_account}</TableCell><TableCell className={uiTable.numericCell}>{row.quantity} {row.denomination_currency}</TableCell></TableRow>)}
            </TableBody></Table></div>
          </div>}
        </div>;
      })}
      {opening?.split_issues.map((issue) => <FeedbackAlert key={issue.value_id} tone="warning">{t("accounting-carry-split-issue", { value: issue.value, unassigned: issue.unassigned, currency: opening.currency })}</FeedbackAlert>)}
      {opening && !isBalanced(opening.opening_total) && <FeedbackAlert tone="warning">{t("accounting-carry-not-balanced", { amount: opening.opening_total, currency: opening.currency })}</FeedbackAlert>}
      {!canEdit && <p className={uiText.help}>{t("accounting-catalog-unavailable")}</p>}
    </section>
  </div>;
}
