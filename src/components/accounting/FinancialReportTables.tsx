import type { ReactNode } from "react";
import { useTranslation } from "@/i18n";
import { BalanceSheetSection } from "./BalanceSheetSection";
import { TrialBalanceSection } from "./TrialBalanceSection";
import { ReportIssue, StatementClass, isZeroReportAmount, type FinancialReportBundle } from "@/lib/financialReports";
import { uiTable } from "@/lib/uiTable";
import { amountOf, type Money } from "@/lib/money";
import { uiText } from "@/lib/uiText";
import { SectionSwitcher } from "@/components/layout/SectionSwitcher";
import { TabsContent } from "@/components/ui/tabs";
import { TableCell, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type ReportView = "balance" | "trial" | "profit";
type Props = {
  report: FinancialReportBundle;
  view: ReportView;
  onViewChange: (view: ReportView) => void;
  query: string;
  onQueryChange: (query: string) => void;
  onAccount?: (account: string) => void;
};

export function FinancialReportTables({ report, view, onViewChange, query, onQueryChange, onAccount }: Props) {
  const { t } = useTranslation();
  const amount = (value: Money | null) => `${amountOf(value)} ${report.source.currency}`;
  const numeric = `${uiTable.numericCell} font-mono`;
  const summaryBar = (items: [string, Money | null][], warning: boolean, note?: string) => <dl className={`sticky top-0 z-20 flex flex-wrap gap-x-8 gap-y-1 rounded-lg border p-3 text-sm ${warning ? "border-destructive/40 bg-destructive-surface" : "bg-muted"}`}>
    {items.map(([label, value]) => <div key={label}><dt className={uiText.help} title={label === "financial-untransferred" ? t("financial-untransferred-help") : undefined}>{t(label)}</dt><dd className={`${numeric} font-semibold`}>{amount(value)}</dd></div>)}
    {note && <div className={`${uiText.help} w-full`}>{note}</div>}
  </dl>;
  const balance = report.balance_sheet, profit = report.profit_and_loss, trial = report.trial_balance;
  // Group subtotals are the server's trial-balance closing balances, shown on the side the statement expects.
  const trialByAccount = new Map(trial.rows.map((row) => [row.account, row]));
  const groupTotal = (natural: "debit" | "credit") => (path: string) => {
    const row = trialByAccount.get(path);
    if (!row) return undefined;
    const own = natural === "debit" ? row.closing_debit : row.closing_credit, other = natural === "debit" ? row.closing_credit : row.closing_debit;
    return isZeroReportAmount(own) && !isZeroReportAmount(other) ? `${amount(other)} (${t(natural === "debit" ? "financial-credit" : "financial-debit")})` : amount(own);
  };
  const section = (statementClass: StatementClass, label: string, total: Money | null, natural: "debit" | "credit", extra?: ReactNode) => <BalanceSheetSection groupTotal={groupTotal(natural)} label={label} rows={balance.rows.filter((row) => row.statement_class === statementClass)} total={total} currency={report.source.currency} query={query} extra={extra} onAccount={onAccount} />;
  const filter = <div className="flex flex-wrap items-end justify-between gap-3"><div className="grid gap-1"><Label htmlFor="financial-account-filter">{t("accounting-find-account")}</Label><Input id="financial-account-filter" type="search" value={query} onChange={(event) => onQueryChange(event.target.value)} aria-describedby="report-filter-help" /></div><p id="report-filter-help" className={uiText.help}>{t("financial-totals-scope")}</p></div>;

  return <SectionSwitcher value={view} onSwitch={onViewChange} label={t("financial-choose-report")}
    sections={[{ value: "balance", label: t("financial-balance") }, { value: "trial", label: t("financial-trial") }, { value: "profit", label: t("financial-profit") }]}>
    <TabsContent value="balance" className="space-y-4 pt-2">
      {summaryBar([["financial-assets", balance.assets], ["financial-equity-and-liabilities", balance.equity_and_liabilities], ["financial-untransferred", balance.untransferred_result], ["financial-difference", balance.difference]], !isZeroReportAmount(balance.difference), t("financial-balance-formula"))}
      {filter}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {section(StatementClass.Assets, "financial-assets", balance.assets, "debit")}
        {section(StatementClass.Liabilities, "financial-equity-and-liabilities", balance.equity_and_liabilities, "credit", !isZeroReportAmount(balance.untransferred_result) ? <TableRow><TableCell>{t("financial-untransferred")}</TableCell><TableCell className={numeric}>{amount(balance.untransferred_result)}</TableCell></TableRow> : undefined)}
      </div>
    </TabsContent>
    <TabsContent value="profit" className="space-y-4 pt-2">
      {summaryBar([["financial-revenue", profit.revenue], ["financial-expenses", profit.expenses], ["financial-result", profit.result]], false)}
      {filter}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <BalanceSheetSection groupTotal={groupTotal("credit")} label="financial-revenue" rows={profit.rows.filter((row) => row.statement_class === StatementClass.Revenue)} total={profit.revenue} currency={report.source.currency} query={query} onAccount={onAccount} />
        <BalanceSheetSection groupTotal={groupTotal("debit")} label="financial-expenses" rows={profit.rows.filter((row) => row.statement_class === StatementClass.Expenses)} total={profit.expenses} currency={report.source.currency} query={query} onAccount={onAccount} />
      </div>
    </TabsContent>
    <TabsContent value="trial" className="space-y-4 pt-2">
      {filter}
      <TrialBalanceSection rows={trial.rows} totals={trial.totals} currency={report.source.currency} query={query} onAccount={onAccount} unbalanced={{ opening: report.issues.some((issue) => issue.kind === ReportIssue.Opening), period: report.issues.some((issue) => issue.kind === ReportIssue.Movement), closing: report.issues.some((issue) => issue.kind === ReportIssue.Closing) }} />
    </TabsContent>
  </SectionSwitcher>;
}
