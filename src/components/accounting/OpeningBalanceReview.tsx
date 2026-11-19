import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useTranslation } from "@/i18n";
import type { AccountingPeriod, CarryForward, PeriodBalance } from "@/lib/accounting";
import { CARRY_FORWARD_TABLES, PERIOD_OPEN } from "@/lib/accounting";
import { isBalanced, periodLabel } from "@/lib/accountingWorkspace";
import { isZeroReportAmount } from "@/lib/financialReports";
import { amountOf } from "@/lib/money";
import { CarryForwardStreams } from "@/components/accounting/CarryForwardStreams";
import { FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/hint";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/components/layout/Disclosure";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BalanceSheetSection, type AmountRow } from "@/components/accounting/BalanceSheetSection";
import { uiText } from "@/lib/uiText";
import { uiTable } from "@/lib/uiTable";
import { Badge } from "@/components/ui/badge";

const TABLE_LABELS = {
  carryovers: "accounting-carry-table-transfers",
  carryover_lines: "accounting-carry-table-lines",
  carryover_conditions: "accounting-carry-table-conditions",
} as const;

export function OpeningBalanceReview({ carryManual, profile, period, previous, opening, balances, canEdit, canChange, onEdit, onOpenLine }: {
  carryManual: boolean;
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
  const [query, setQuery] = useState("");
  const rows: AmountRow[] = balances.flatMap((row) => row.opening_balance && !isZeroReportAmount(row.opening_balance) ? [{ account: row.account, amount: row.opening_balance }] : []);
  const balanced = !opening || isBalanced(amountOf(opening.opening_total));
  const hasPrevious = !!period.previous_period_id && period.previous_period_id !== "0";
  return <div className="space-y-4">
    <div><h2 className="flex items-center gap-1.5 text-lg font-semibold">{t("accounting-opening-balances")}<Hint id="accounting-opening-review-help" />{!hasPrevious && <Hint id="accounting-root-no-opening" />}</h2></div>
    {hasPrevious ? <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted p-3 text-sm"><span>{previous ? periodLabel(previous) : t("accounting-source-unavailable")}</span><span aria-hidden="true">→</span><span>{periodLabel(period)}</span></div>
      : null}
    {previous?.status === PERIOD_OPEN && <FeedbackAlert tone="info">{t("accounting-opening-provisional-help")}</FeedbackAlert>}
    {opening && <dl className={`sticky top-0 z-20 flex flex-wrap items-center gap-x-8 gap-y-1 rounded-lg border p-3 text-sm ${balanced ? "bg-muted" : "border-destructive-text bg-destructive-surface text-destructive-surface-foreground"}`}>
      <div><dt className={uiText.help}>{t("accounting-opening")}</dt><dd className={`${uiTable.numericCell} font-mono font-semibold`}>{amountOf(opening.opening_total)} {opening.currency}</dd></div>
      {hasPrevious && <div><dt className={uiText.help}>{t("accounting-status")}</dt><dd><Badge variant="outline">{t(previous?.status === PERIOD_OPEN ? "accounting-provisional" : "accounting-final")}</Badge></dd></div>}
      {opening.issues.length > 0 && <div><dt className={uiText.help}>{t("accounting-opening-issues")}</dt><dd className="font-semibold">{opening.issues.length}</dd></div>}
      {balanced && <CheckCircle2 aria-label={t("accounting-opening-balanced")} className="size-4 text-success-text" />}
    </dl>}
    {balances.length > 0 && <>
      <div className="grid max-w-sm gap-1"><Label htmlFor="opening-account-search">{t("accounting-find-account")}</Label><Input id="opening-account-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></div>
      <BalanceSheetSection label="accounting-opening" rows={rows} total={opening?.opening_total ?? null} currency={opening?.currency ?? balances[0]?.currency ?? ""} query={query} />
    </>}
    {carryManual && <Disclosure className="rounded-lg border p-3" defaultOpen={!!opening && (opening.issues.length > 0 || !balanced)}>
      <DisclosureTrigger className="cursor-pointer font-semibold">{t("accounting-mappings")}</DisclosureTrigger><DisclosureContent className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-3">
        {canEdit && <div className="flex flex-wrap gap-2">{CARRY_FORWARD_TABLES.map((table) => <Button key={table} variant="outline" size="sm" onClick={() => onEdit(table)}>{t(TABLE_LABELS[table])}</Button>)}</div>}
      </div>
      {opening && <CarryForwardStreams profile={profile} periodId={period.id} opening={opening} canEdit={canEdit && canChange} onOpenLine={onOpenLine} />}
      {!canEdit && <p className={uiText.help}>{t("accounting-catalog-unavailable")}</p>}
    </DisclosureContent>
    </Disclosure>}
  </div>;
}
