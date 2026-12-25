import type { ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { useTranslation } from "@/i18n";
import { BalanceSheetSection } from "./BalanceSheetSection";
import { TrialBalanceSection } from "./TrialBalanceSection";
import { ReportIssue, StatementClass, isZeroReportAmount, type FinancialReportBundle } from "@/modules/accounting/lib/financialReports";
import { uiTable } from "@/shared/utils/uiTable";
import { amountOf, type Money } from "@/shared/utils/money";
import { uiText } from "@/shared/utils/uiText";
import { SectionSwitcher } from "@/shared/layout/SectionSwitcher";
import { TabsContent } from "@/shared/ui/tabs";
import { TableCell, TableRow } from "@/shared/ui/table";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Hint } from "@/shared/ui/hint";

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
  const summaryBar = (items: [string, Money | null][]) => <dl className={`sticky top-0 z-20 grid gap-2 overflow-x-auto rounded-lg border bg-muted p-2 text-sm max-sm:static ${items.length === 4
    ? "@xl/statement:grid-cols-[repeat(2,minmax(min-content,1fr))] @5xl/statement:grid-cols-[repeat(4,minmax(min-content,1fr))]"
    : "@3xl/statement:grid-cols-[repeat(3,minmax(min-content,1fr))]"}`}>
    {items.map(([label, value]) => {
      const difference = label === "financial-difference";
      const warning = difference && !isZeroReportAmount(value);
      return <div key={label} className={`flex flex-col justify-end px-3 py-1 text-right ${warning ? "rounded-md border-s-[3px] border-s-(--destructive-marker) bg-destructive-surface text-destructive-surface-foreground" : ""}`}>
        <dt className={`${uiText.help} flex items-center justify-end gap-1.5`}>
          {warning && <TriangleAlert className="size-4 text-(--destructive-marker)" role="img" aria-label={t("financial-unbalanced-short")} />}
          {t(label)}
          {label === "financial-untransferred" && <Hint id="financial-untransferred-help" />}
          {difference && <Hint id="financial-balance-formula" />}
        </dt>
        <dd className={`${numeric} font-semibold`}>{amount(value)}</dd>
      </div>;
    })}
  </dl>;
  const balance = report.balance_sheet, profit = report.profit_and_loss, trial = report.trial_balance;
  const section = (statementClass: StatementClass, label: string, total: Money | null, natural: "debit" | "credit", extra?: ReactNode) => <BalanceSheetSection natural={natural} label={label} rows={balance.rows.filter((row) => row.statement_class === statementClass)} total={total} currency={report.source.currency} query={query} extra={extra} onAccount={onAccount} />;
  const filter = <div className="flex flex-wrap items-end justify-between gap-3"><div className="grid gap-1 max-sm:w-full"><div className="flex items-center gap-1.5"><Label htmlFor="financial-account-filter">{t("accounting-find-account")}</Label><Hint id="financial-totals-scope" /></div><Input id="financial-account-filter" type="search" value={query} onChange={(event) => onQueryChange(event.target.value)} aria-describedby="report-filter-help" /><p id="report-filter-help" className="sr-only">{t("financial-totals-scope")}</p></div></div>;

  return <SectionSwitcher value={view} onSwitch={onViewChange} label={t("financial-choose-report")}
    sections={[{ value: "balance", label: t("financial-balance") }, { value: "trial", label: t("financial-trial") }, { value: "profit", label: t("financial-profit") }]}>
    <TabsContent value="balance" className="@container/statement space-y-4 pt-2">
      {summaryBar([["financial-assets", balance.assets], ["financial-equity-and-liabilities", balance.equity_and_liabilities], ["financial-untransferred", balance.untransferred_result], ["financial-difference", balance.difference]])}
      {filter}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {section(StatementClass.Assets, "financial-assets", balance.assets, "debit")}
        {section(StatementClass.Liabilities, "financial-equity-and-liabilities", balance.equity_and_liabilities, "credit", !isZeroReportAmount(balance.untransferred_result) ? <TableRow><TableCell>{t("financial-untransferred")}</TableCell><TableCell className={numeric}>{amount(balance.untransferred_result)}</TableCell></TableRow> : undefined)}
      </div>
    </TabsContent>
    <TabsContent value="profit" className="@container/statement space-y-4 pt-2">
      {summaryBar([["financial-revenue", profit.revenue], ["financial-expenses", profit.expenses], ["financial-result", profit.result]])}
      {filter}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <BalanceSheetSection natural="credit" label="financial-revenue" rows={profit.rows.filter((row) => row.statement_class === StatementClass.Revenue)} total={profit.revenue} currency={report.source.currency} query={query} onAccount={onAccount} />
        <BalanceSheetSection natural="debit" label="financial-expenses" rows={profit.rows.filter((row) => row.statement_class === StatementClass.Expenses)} total={profit.expenses} currency={report.source.currency} query={query} onAccount={onAccount} />
      </div>
    </TabsContent>
    <TabsContent value="trial" className="space-y-4 pt-2">
      {filter}
      <TrialBalanceSection rows={trial.rows} totals={trial.totals} currency={report.source.currency} query={query} onAccount={onAccount} unbalanced={{ opening: report.issues.some((issue) => issue.kind === ReportIssue.Opening), period: report.issues.some((issue) => issue.kind === ReportIssue.Movement), closing: report.issues.some((issue) => issue.kind === ReportIssue.Closing) }} />
    </TabsContent>
  </SectionSwitcher>;
}
