import { useTranslation } from "@/i18n";
import { StatementClass, isZeroReportAmount, type FinancialReportBundle } from "@/lib/financialReports";
import { Placeholder } from "@/components/layout/Placeholder";
import { uiTable } from "@/lib/uiTable";
import { amountOf, type Money } from "@/lib/money";
import { uiText } from "@/lib/uiText";
import { SectionSwitcher } from "@/components/layout/SectionSwitcher";
import { TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";

export type ReportView = "balance" | "trial" | "profit";
type Props = {
  report: FinancialReportBundle;
  view: ReportView;
  onViewChange: (view: ReportView) => void;
  query: string;
  onQueryChange: (query: string) => void;
};
const classLabels = {
  [StatementClass.Assets]: "financial-assets",
  [StatementClass.Liabilities]: "financial-liabilities",
  [StatementClass.Expenses]: "financial-expenses",
  [StatementClass.Revenue]: "financial-revenue",
} as const;
const trialFields = ["opening_debit", "opening_credit", "period_debit", "period_credit", "closing_debit", "closing_credit"] as const;
const trialLabels = ["accounting-opening-debit", "accounting-opening-credit", "accounting-period-debit", "accounting-period-credit", "accounting-closing-debit", "accounting-closing-credit"];

export function FinancialReportTables({ report, view, onViewChange, query, onQueryChange }: Props) {
  const { t } = useTranslation();
  const matches = (account: string) => account.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const amount = (value: Money | null) => `${amountOf(value)} ${report.source.currency}`;
  const numeric = `${uiTable.numericCell} font-mono`;
  const summary = (label: string, value: Money | null, warning = false) => <div key={label} className={`rounded-lg border p-4 ${warning ? "border-destructive/40 bg-destructive-surface" : "bg-muted"}`}><p className={uiText.help}>{t(label)}</p><p className={`mt-1 break-all text-xl font-semibold tabular-nums ${warning ? "text-destructive-surface-foreground" : ""}`}>{amount(value)}</p>{warning && <p className="mt-1 text-sm text-destructive-surface-foreground">{t("financial-unbalanced-short")}</p>}</div>;
  const movementSummary = (label: string, debit: Money | null, credit: Money | null) => <div key={label} className="space-y-2 rounded-lg border bg-muted p-4"><p className="text-sm font-medium">{t(label)}</p><dl className="space-y-1 text-sm"><div className="flex flex-wrap justify-between gap-x-3"><dt className="text-muted-foreground">{t("financial-debit")}</dt><dd className="break-all font-semibold tabular-nums">{amount(debit)}</dd></div><div className="flex flex-wrap justify-between gap-x-3"><dt className="text-muted-foreground">{t("financial-credit")}</dt><dd className="break-all font-semibold tabular-nums">{amount(credit)}</dd></div></dl></div>;
  const balance = report.balance_sheet, profit = report.profit_and_loss, trial = report.trial_balance;
  const statementRows = (view === "profit" ? profit.rows : balance.rows).filter((row) => matches(row.account));
  const trialRows = trial.rows.filter((row) => matches(row.account));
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
      <div className="layout-cards grid gap-3">{summary("financial-assets", balance.assets)}{summary("financial-liabilities", balance.equity_and_liabilities)}{summary("financial-untransferred", balance.untransferred_result)}{summary("financial-difference", balance.difference, !isZeroReportAmount(balance.difference))}</div>
      {filter}
      {statementTable}
    </TabsContent>
    <TabsContent value="profit" className="space-y-4 pt-2">
      <div className="layout-cards grid gap-3">{summary("financial-revenue", profit.revenue)}{summary("financial-expenses", profit.expenses)}{summary("financial-result", profit.result)}</div>
      {filter}
      {statementTable}
    </TabsContent>
    <TabsContent value="trial" className="space-y-4 pt-2">
      <div className="layout-cards grid gap-3">{movementSummary("accounting-opening", trial.totals.opening_debit, trial.totals.opening_credit)}{movementSummary("financial-period-movements", trial.totals.period_debit, trial.totals.period_credit)}{movementSummary("accounting-closing", trial.totals.closing_debit, trial.totals.closing_credit)}</div>
      {filter}
      <div className="rounded-md border"><Table>
        <TableHeader><TableRow><TableHead>{t("accounting-account")}</TableHead>{trialLabels.map((label) => <TableHead key={label} className="text-right">{t(label)}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{trialRows.map((row) => <TableRow key={row.account} className={row.is_summary ? "bg-muted font-semibold" : undefined}>
          <TableCell style={{ paddingLeft: `${Math.max(1, row.depth) * 0.75}rem` }}>{row.account}</TableCell>
          {trialFields.map((field) => <TableCell key={field} className={numeric}>{amount(row[field])}</TableCell>)}
        </TableRow>)}{!trialRows.length && <TableRow><TableCell colSpan={7} className="text-center"><Placeholder>{t(query.trim() ? "financial-no-matches" : "financial-no-activity")}</Placeholder></TableCell></TableRow>}</TableBody>
        <TableFooter><TableRow><TableCell>{t("financial-all-accounts")}</TableCell>{trialFields.map((field) => <TableCell key={field} className={numeric}>{amount(trial.totals[field])}</TableCell>)}</TableRow></TableFooter>
      </Table></div>
    </TabsContent>
  </SectionSwitcher>;
}
