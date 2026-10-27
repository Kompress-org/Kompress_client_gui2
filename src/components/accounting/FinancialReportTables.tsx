import type { ReactNode } from "react";
import { useTranslation } from "@/i18n";
import { BalanceSheetSection } from "./BalanceSheetSection";
import { TrialBalanceSection } from "./TrialBalanceSection";
import { ReportIssue, StatementClass, isZeroReportAmount, type FinancialReportBundle } from "@/lib/financialReports";
import { Placeholder } from "@/components/layout/Placeholder";
import { uiTable } from "@/lib/uiTable";
import { amountOf, type Money } from "@/lib/money";
import { uiText } from "@/lib/uiText";
import { SectionSwitcher } from "@/components/layout/SectionSwitcher";
import { TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type ReportView = "balance" | "trial" | "profit";
type Props = {
  report: FinancialReportBundle;
  view: ReportView;
  onViewChange: (view: ReportView) => void;
  query: string;
  onQueryChange: (query: string) => void;
  onAccount?: (account: string) => void;
};
const classLabels = {
  [StatementClass.Assets]: "financial-assets",
  [StatementClass.Liabilities]: "financial-liabilities",
  [StatementClass.Expenses]: "financial-expenses",
  [StatementClass.Revenue]: "financial-revenue",
} as const;

export function FinancialReportTables({ report, view, onViewChange, query, onQueryChange, onAccount }: Props) {
  const { t } = useTranslation();
  const matches = (account: string) => account.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const amount = (value: Money | null) => `${amountOf(value)} ${report.source.currency}`;
  const numeric = `${uiTable.numericCell} font-mono`;
  const summary = (label: string, value: Money | null, warning = false) => <div key={label} className={`rounded-lg border p-4 ${warning ? "border-destructive/40 bg-destructive-surface" : "bg-muted"}`}><p className={uiText.help}>{t(label)}</p><p className={`mt-1 break-all text-xl font-semibold tabular-nums ${warning ? "text-destructive-surface-foreground" : ""}`}>{amount(value)}</p>{warning && <p className="mt-1 text-sm text-destructive-surface-foreground">{t("financial-unbalanced-short")}</p>}</div>;
  const balance = report.balance_sheet, profit = report.profit_and_loss, trial = report.trial_balance;
  const section = (statementClass: StatementClass, label: string, total: Money | null, extra?: ReactNode) => <BalanceSheetSection label={label} rows={balance.rows.filter((row) => row.statement_class === statementClass)} total={total} currency={report.source.currency} query={query} extra={extra} onAccount={onAccount} />;
  const statementRows = (view === "profit" ? profit.rows : balance.rows).filter((row) => matches(row.account));
  const filter = <div className="flex flex-wrap items-end justify-between gap-3"><div className="grid gap-1"><Label htmlFor="financial-account-filter">{t("accounting-find-account")}</Label><Input id="financial-account-filter" type="search" value={query} onChange={(event) => onQueryChange(event.target.value)} aria-describedby="report-filter-help" /></div><p id="report-filter-help" className={uiText.help}>{t("financial-totals-scope")}</p></div>;
  const statementTable = <div className="rounded-md border"><Table>
    <TableHeader><TableRow><TableHead>{t("accounting-account")}</TableHead><TableHead>{t("financial-classification")}</TableHead><TableHead className="text-right">{t("financial-amount")}</TableHead></TableRow></TableHeader>
    <TableBody>{statementRows.map((row) => <TableRow key={row.account}><TableCell>{row.account}</TableCell><TableCell>{t(classLabels[row.statement_class])}</TableCell><TableCell className={numeric}>{amount(row.amount)}</TableCell></TableRow>)}
      {!statementRows.length && <TableRow><TableCell colSpan={3} className="text-center"><Placeholder>{t(query.trim() ? "financial-no-matches" : "financial-no-activity")}</Placeholder></TableCell></TableRow>}
    </TableBody>
  </Table></div>;

  return <SectionSwitcher value={view} onSwitch={onViewChange} label={t("financial-choose-report")}
    sections={[{ value: "balance", label: t("financial-balance") }, { value: "trial", label: t("financial-trial") }, { value: "profit", label: t("financial-profit") }]}>
    <TabsContent value="balance" className="space-y-4 pt-2">
      <dl className={`sticky top-0 z-20 flex flex-wrap gap-x-8 gap-y-1 rounded-lg border p-3 text-sm ${isZeroReportAmount(balance.difference) ? "bg-muted" : "border-destructive/40 bg-destructive-surface"}`}>
        {[["financial-assets", balance.assets], ["financial-equity-and-liabilities", balance.equity_and_liabilities], ["financial-untransferred", balance.untransferred_result], ["financial-difference", balance.difference]].map(([label, value]) => <div key={label as string}><dt className={uiText.help} title={label === "financial-untransferred" ? t("financial-untransferred-help") : undefined}>{t(label as string)}</dt><dd className={`${numeric} font-semibold`}>{amount(value as Money)}</dd></div>)}
        <div className={`${uiText.help} w-full`}>{t("financial-balance-formula")}</div>
      </dl>
      {filter}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {section(StatementClass.Assets, "financial-assets", balance.assets)}
        {section(StatementClass.Liabilities, "financial-equity-and-liabilities", balance.equity_and_liabilities, !isZeroReportAmount(balance.untransferred_result) ? <TableRow><TableCell>{t("financial-untransferred")}</TableCell><TableCell className={numeric}>{amount(balance.untransferred_result)}</TableCell></TableRow> : undefined)}
      </div>
    </TabsContent>
    <TabsContent value="profit" className="space-y-4 pt-2">
      <div className="layout-cards grid gap-3">{summary("financial-revenue", profit.revenue)}{summary("financial-expenses", profit.expenses)}{summary("financial-result", profit.result)}</div>
      {filter}
      {statementTable}
    </TabsContent>
    <TabsContent value="trial" className="space-y-4 pt-2">
      {filter}
      <TrialBalanceSection rows={trial.rows} totals={trial.totals} currency={report.source.currency} query={query} onAccount={onAccount} unbalanced={{ opening: report.issues.some((issue) => issue.kind === ReportIssue.Opening), period: report.issues.some((issue) => issue.kind === ReportIssue.Movement), closing: report.issues.some((issue) => issue.kind === ReportIssue.Closing) }} />
    </TabsContent>
  </SectionSwitcher>;
}
