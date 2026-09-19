import { useState } from "react";
import { useTranslation } from "@/i18n";
import { StatementClass, type FinancialReportBundle } from "@/lib/financialReports";
import { Placeholder } from "@/components/layout/Placeholder";
import { uiTable } from "@/lib/uiTable";
import { uiText } from "@/lib/uiText";
import { SectionSwitcher } from "@/components/layout/SectionSwitcher";
import { TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";

type ReportView = "balance" | "trial" | "profit";
const classLabels = {
  [StatementClass.Assets]: "financial-class-a",
  [StatementClass.Liabilities]: "financial-class-p",
  [StatementClass.Expenses]: "financial-class-n",
  [StatementClass.Revenue]: "financial-class-v",
} as const;
const trialFields = ["opening_debit", "opening_credit", "period_debit", "period_credit", "closing_debit", "closing_credit"] as const;
const trialLabels = ["accounting-opening-debit", "accounting-opening-credit", "accounting-period-debit", "accounting-period-credit", "accounting-closing-debit", "accounting-closing-credit"];

export function FinancialReportTables({ report }: { report: FinancialReportBundle }) {
  const { t } = useTranslation();
  const [view, setView] = useState<ReportView>("balance");
  const [query, setQuery] = useState("");
  const matches = (account: string) => account.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const amount = (value: string) => `${value} ${report.source.currency}`;
  const numeric = `${uiTable.numericCell} font-mono`;
  const summary = (label: string, value: string) => <div key={label} className="rounded-lg border bg-muted/20 p-4"><p className={uiText.help}>{t(label)}</p><p className="mt-1 break-all text-xl font-semibold tabular-nums">{amount(value)}</p></div>;
  const balance = report.balance_sheet, profit = report.profit_and_loss, trial = report.trial_balance;
  const statementRows = (view === "profit" ? profit.rows : balance.rows).filter((row) => matches(row.account));
  const trialRows = trial.rows.filter((row) => matches(row.account));
  const statementTable = <div className="rounded-md border"><Table>
    <TableHeader><TableRow><TableHead>{t("accounting-account")}</TableHead><TableHead>{t("financial-classification")}</TableHead><TableHead className="text-right">{t("financial-amount")}</TableHead></TableRow></TableHeader>
    <TableBody>{statementRows.map((row) => <TableRow key={row.account}><TableCell>{row.account}</TableCell><TableCell>{t(classLabels[row.statement_class])}</TableCell><TableCell className={numeric}>{amount(row.amount)}</TableCell></TableRow>)}
      {!statementRows.length && <TableRow><TableCell colSpan={3} className="text-center"><Placeholder>{t(query.trim() ? "financial-no-matches" : "financial-no-activity")}</Placeholder></TableCell></TableRow>}
    </TableBody>
  </Table></div>;

  return <SectionSwitcher value={view} onSwitch={setView} label={t("financial-choose-report")}
    sections={[{ value: "balance", label: t("financial-balance") }, { value: "trial", label: t("financial-trial") }, { value: "profit", label: t("financial-profit") }]}>
    <div className="my-3 flex flex-wrap items-end justify-between gap-3"><div className="grid gap-1"><Label htmlFor="financial-account-filter">{t("accounting-find-account")}</Label><Input id="financial-account-filter" value={query} onChange={(event) => setQuery(event.target.value)} /></div><p className={uiText.help}>{t("financial-totals-scope")}</p></div>
    <TabsContent value="balance" className="space-y-4">
      <p className={uiText.help}>{t("financial-balance-help")}</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{summary("financial-assets", balance.assets)}{summary("financial-liabilities", balance.equity_and_liabilities)}{summary("financial-untransferred", balance.untransferred_result)}{summary("financial-difference", balance.difference)}</div>
      <p className="text-sm">{t("financial-untransferred-help")}</p>
      {statementTable}
    </TabsContent>
    <TabsContent value="profit" className="space-y-4">
      <p className={uiText.help}>{t("financial-profit-help")}</p>
      <div className="grid gap-3 sm:grid-cols-3">{summary("financial-revenue", profit.revenue)}{summary("financial-expenses", profit.expenses)}{summary("financial-result", profit.result)}</div>
      {statementTable}
    </TabsContent>
    <TabsContent value="trial" className="space-y-4">
      <p className={uiText.help}>{t("financial-trial-help")}</p>
      <div className="rounded-md border"><Table>
        <TableHeader><TableRow><TableHead>{t("accounting-account")}</TableHead>{trialLabels.map((label) => <TableHead key={label} className="text-right">{t(label)}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{trialRows.map((row) => <TableRow key={row.account} className={row.is_summary ? "bg-muted/40 font-semibold" : undefined}>
          <TableCell style={{ paddingLeft: `${Math.max(1, row.depth) * 0.75}rem` }}>{row.account}</TableCell>
          {trialFields.map((field) => <TableCell key={field} className={numeric}>{amount(row[field])}</TableCell>)}
        </TableRow>)}{!trialRows.length && <TableRow><TableCell colSpan={7} className="text-center"><Placeholder>{t(query.trim() ? "financial-no-matches" : "financial-no-activity")}</Placeholder></TableCell></TableRow>}</TableBody>
        <TableFooter><TableRow><TableCell>{t("financial-all-accounts")}</TableCell>{trialFields.map((field) => <TableCell key={field} className={numeric}>{amount(trial.totals[field])}</TableCell>)}</TableRow></TableFooter>
      </Table></div>
    </TabsContent>
  </SectionSwitcher>;
}
