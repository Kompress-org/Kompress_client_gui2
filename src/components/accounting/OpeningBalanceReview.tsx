import { useTranslation } from "@/i18n";
import type { AccountingPeriod, CarryForward, PeriodBalance } from "@/lib/accounting";
import { CARRY_FORWARD_TABLES, PERIOD_OPEN } from "@/lib/accounting";
import { periodLabel } from "@/lib/accountingWorkspace";
import { amountOf } from "@/lib/money";
import { CarryForwardStreams } from "@/components/accounting/CarryForwardStreams";
import { FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { uiText } from "@/lib/uiText";
import { uiTable } from "@/lib/uiTable";

const TABLE_LABELS = {
  accounting_carry_forward_transfers: "accounting-carry-table-transfers",
  accounting_carry_forward_lines: "accounting-carry-table-lines",
  accounting_carry_forward_conditions: "accounting-carry-table-conditions",
} as const;

export function OpeningBalanceReview({ profile, period, previous, opening, balances, canEdit, canChange, onEdit, onOpenLine }: {
  profile: string;
  period: AccountingPeriod;
  previous?: AccountingPeriod;
  opening?: CarryForward;
  balances: PeriodBalance[];
  canEdit: boolean;
  /** Lines and conditions may be added, changed and deleted. */
  canChange: boolean;
  onEdit: (table: string) => void;
  onOpenLine: (lineId: string) => void;
}) {
  const { t } = useTranslation();
  const hasPrevious = !!period.previous_period_id && period.previous_period_id !== "0";
  return <div className="space-y-4">
    <div><h2 className="text-lg font-semibold">{t("accounting-opening-balances")}</h2><p className={uiText.help}>{t("accounting-opening-review-help")}</p></div>
    {hasPrevious ? <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted p-3 text-sm"><span>{previous ? periodLabel(previous) : t("accounting-source-unavailable")}</span><span aria-hidden="true">→</span><span>{periodLabel(period)}</span></div>
      : <FeedbackAlert tone="info">{t("accounting-root-no-opening")}</FeedbackAlert>}
    {previous?.status === PERIOD_OPEN && <FeedbackAlert tone="info">{t("accounting-opening-provisional-help")}</FeedbackAlert>}
    {balances.length > 0 && <div className="overflow-x-auto rounded-lg border"><Table><TableHeader><TableRow><TableHead>{t("accounting-account")}</TableHead><TableHead className="text-right">{t("accounting-opening")}</TableHead></TableRow></TableHeader><TableBody>
      {balances.map((row) => <TableRow key={`${row.account}:${row.currency}`}><TableCell>{row.account}</TableCell><TableCell className={uiTable.numericCell}>{amountOf(row.opening_balance)} {row.currency}</TableCell></TableRow>)}
    </TableBody></Table></div>}
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">{t("accounting-mappings")}</h3>
        {canEdit && <div className="flex flex-wrap gap-2">{CARRY_FORWARD_TABLES.map((table) => <Button key={table} variant="outline" size="sm" onClick={() => onEdit(table)}>{t(TABLE_LABELS[table])}</Button>)}</div>}
      </div>
      {opening && <CarryForwardStreams profile={profile} periodId={period.id} opening={opening} canEdit={canEdit && canChange} onOpenLine={onOpenLine} />}
      {!canEdit && <p className={uiText.help}>{t("accounting-catalog-unavailable")}</p>}
    </section>
  </div>;
}
