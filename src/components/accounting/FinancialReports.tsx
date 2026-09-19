import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import { api } from "@/api/tauri";
import { translateError, useTranslation } from "@/i18n";
import type { AccountingPeriod, JournalSummary } from "@/lib/accounting";
import { PERIOD_CLOSED } from "@/lib/accounting";
import { ClosingKind, ReportBasis, ReportIssue, SavedPeriodState, defaultReportBasis, finalizationBlock, financialRequestKey, validFinancialRequest, type ClosingSelection, type FinancialReportBundle, type FinancialReportRequest, type FinancialReportSummary, type SavedFinancialReport } from "@/lib/financialReports";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/lib/temporal";
import { FINANCIAL_REPORTS_MODULE } from "@/lib/modules";
import type { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { ModuleNotice, moduleUnavailable } from "@/components/modules/ModuleNotice";
import { RefreshButton } from "@/components/layout/RefreshButton";
import { Placeholder } from "@/components/layout/Placeholder";
import { LoadingStatus } from "@/components/layout/LoadingStatus";
import { uiText } from "@/lib/uiText";
import { FinancialReportTables } from "./FinancialReportTables";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Displayed = { kind: "preview"; key: string; report: FinancialReportBundle } | { kind: "saved"; saved: SavedFinancialReport; report: FinancialReportBundle };
type Operation = "preview" | "save" | "open";
type Props = {
  profile: string;
  period?: AccountingPeriod;
  journals: JournalSummary[];
  modules: ReturnType<typeof useModuleConfiguration>;
  onCatalogue?: () => void;
  onPeriods: () => void;
  onTrial: () => void;
  onSettings: () => void;
};
const issueLabels = { [ReportIssue.UnexpectedSide]: "financial-issue-side", [ReportIssue.Opening]: "financial-issue-opening", [ReportIssue.Movement]: "financial-issue-movement", [ReportIssue.Closing]: "financial-issue-closing", [ReportIssue.OpenPeriod]: "financial-issue-open" } as const;

export function FinancialReports({ profile, period, journals, modules, onCatalogue, onPeriods, onTrial, onSettings }: Props) {
  const { t } = useTranslation();
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const [basis, setBasis] = useState<ReportBasis>(() => defaultReportBasis(period));
  const [selections, setSelections] = useState<(ClosingSelection & { key: number })[]>([]);
  const selectionId = useRef(0);
  const resultElement = useRef<HTMLDivElement>(null);
  const [displayed, setDisplayed] = useState<Displayed | null>(null);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<FinancialReportSummary[]>([]);
  const [nextBefore, setNextBefore] = useState("0");
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [historyRevision, setHistoryRevision] = useState(0);
  const sequence = useRef(0), historySequence = useRef(0), busy = useRef(false);
  const blocked = moduleUnavailable(modules, FINANCIAL_REPORTS_MODULE);
  const missingAccess = modules.configuration?.data_access_requests.some((entry) => entry.requesting_module === FINANCIAL_REPORTS_MODULE && !entry.granted && ["period_balances", "report_account_metadata"].includes(entry.data_export.id.name)) ?? false;
  const closingAccessMissing = modules.configuration?.data_access_requests.some((entry) => entry.requesting_module === FINANCIAL_REPORTS_MODULE && !entry.granted && entry.data_export.id.name === "report_closing_activity") ?? false;
  const available = !blocked && !missingAccess;
  const request: FinancialReportRequest = { profile_name: profile, period_id: period?.id ?? "", first_period_id: "0", basis, closing_journals: basis !== ReportBasis.BeforeClosing ? [] : selections.map(({ key, ...selection }) => selection) };
  const requestKey = financialRequestKey(request);
  const valid = validFinancialRequest(request) && !(basis === ReportBasis.BeforeClosing && closingAccessMissing);
  const stale = displayed?.kind === "preview" && displayed.key !== requestKey;
  const saveBlock = displayed ? finalizationBlock(displayed.report) : null;
  const closedJournals = journals.filter((journal) => journal.closed && journal.accounting_period_id === period?.id);
  const openJournals = journals.filter((journal) => !journal.closed && journal.accounting_period_id === period?.id);

  useEffect(() => { setBasis(defaultReportBasis(period)); }, [period?.id, period?.status]);
  useEffect(() => () => { sequence.current++; historySequence.current++; }, []);
  useEffect(() => { if (displayed) resultElement.current?.focus(); }, [displayed]);
  useEffect(() => {
    setHistory([]); setNextBefore("0"); setHistoryError(""); setHistoryBusy(false);
    if (!available) return;
    void loadHistory("0");
    return () => { historySequence.current++; };
  }, [profile, available, historyRevision]);

  async function loadHistory(cursor: string) {
    const token = ++historySequence.current;
    setHistoryBusy(true); setHistoryError("");
    try {
      const page = await api.listFinancialReports(profile, cursor);
      if (token !== historySequence.current) return;
      setHistory((previous) => cursor === "0" ? page.reports : [...previous, ...page.reports.filter((report) => !previous.some((item) => item.id === report.id))]);
      setNextBefore(page.next_before_id);
    } catch (cause) { if (token === historySequence.current) setHistoryError(translateError(cause)); }
    finally { if (token === historySequence.current) setHistoryBusy(false); }
  }

  async function loadReport(kind: Operation, reportId?: string, previewBasis: ReportBasis = basis) {
    const reportRequest = kind === "preview" ? { ...request, basis: previewBasis, closing_journals: previewBasis === ReportBasis.BeforeClosing ? request.closing_journals : [] } : request;
    const requestValid = validFinancialRequest(reportRequest) && !(reportRequest.basis === ReportBasis.BeforeClosing && closingAccessMissing);
    if (busy.current || !available || (kind !== "open" && !requestValid)) return;
    if (kind === "save" && (displayed?.kind !== "preview" || stale || saveBlock)) return;
    busy.current = true;
    if (kind === "preview") setBasis(previewBasis);
    const token = ++sequence.current;
    setOperation(kind); setError("");
    if (kind !== "save") setDisplayed(null);
    try {
      let result: Displayed;
      if (kind === "preview") result = { kind: "preview", key: financialRequestKey(reportRequest), report: await api.previewFinancialReports(reportRequest) };
      else {
        const saved = kind === "save" ? await api.finalizeFinancialReports(request) : await api.getFinancialReport(profile, reportId!);
        result = { kind: "saved", saved, report: saved.report };
      }
      if (result.report.source.period.profile_name !== profile || result.report.source.periods.some((source) => source.profile_name !== profile)) throw new Error("Invalid financial report profile");
      if (kind !== "open" && result.report.source.period.id !== request.period_id) throw new Error("Invalid financial report period");
      if (kind === "open" && result.kind === "saved" && result.saved.id !== reportId) throw new Error("Invalid saved financial report identity");
      if (token !== sequence.current) return;
      setDisplayed(result);
      if (kind === "save") setHistoryRevision((value) => value + 1);
    } catch (cause) { if (token === sequence.current) setError(translateError(cause)); }
    finally { if (token === sequence.current) { busy.current = false; setOperation(null); } }
  }

  function updateSelection(key: number, update: Partial<ClosingSelection>) {
    setSelections((rows) => rows.map((row) => row.key === key ? { ...row, ...update } : row));
  }

  const excludedDraftsNotice = openJournals.length > 0 && <FeedbackAlert tone="warning">
    <p>{t(closedJournals.length ? "financial-open-journals-excluded" : "financial-only-open-journals", { count: openJournals.length })}</p>
    <Button variant="outline" className="mt-2" disabled={!!operation || !available || !period} onClick={() => void loadReport("preview", undefined, ReportBasis.IncludeOpen)}>{t("financial-preview-with-open")}</Button>
  </FeedbackAlert>;

  if (blocked) return <ModuleNotice state={modules} module={FINANCIAL_REPORTS_MODULE} />;
  return <div className="space-y-5">
    <div><h2 className="text-lg font-semibold">{t("financial-title")}</h2><p className={uiText.help}>{t("financial-intro")}</p></div>
    <Card>
      <CardHeader><CardTitle>{t("financial-start-title")}</CardTitle><CardDescription>{t("financial-start-help")}</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{["financial-class-a", "financial-class-p", "financial-class-n", "financial-class-v"].map((label) => <div key={label} className="rounded-md border px-3 py-2 text-sm font-medium">{t(label)}</div>)}</div>
        <p className={uiText.help}>{t("financial-class-help")}</p>
        <p className={uiText.help}>{t("financial-setup-help")}</p>
        <div className="flex flex-wrap gap-2">{onCatalogue && <Button variant="outline" onClick={onCatalogue}>{t("accounting-open-catalog-records")}</Button>}<Button variant="outline" onClick={onTrial}>{t("financial-trial-only")}</Button></div>
      </CardContent>
    </Card>
    {missingAccess && <FeedbackAlert tone="warning"><p>{t("financial-access-help")}</p>{modules.canInspect && <Button variant="link" className="h-auto p-0" onClick={onSettings}>{t("modules-open-settings")}</Button>}</FeedbackAlert>}
    <Card>
      <CardHeader><CardTitle>{t("financial-preview-title")}</CardTitle><CardDescription>{t("financial-period-help")}</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        {period ? <div className="flex flex-wrap items-center gap-3"><span className="font-medium">{formatTemporal(period.period_start)} – {formatTemporal(period.period_end)}</span><Badge variant="outline">{t(period.status === PERIOD_CLOSED ? "accounting-closed" : "accounting-open")}</Badge><span className={uiText.help}>{t(period.status === PERIOD_CLOSED ? "financial-closed-help" : basis === ReportBasis.IncludeOpen ? "financial-issue-open-drafts" : "financial-open-help")}</span></div>
          : <FeedbackAlert><p>{t("accounting-no-periods")}</p><Button variant="link" className="h-auto p-0" onClick={onPeriods}>{t("accounting-periods-closing")}</Button></FeedbackAlert>}
        {basis === ReportBasis.Posted && !displayed && excludedDraftsNotice}
        <fieldset disabled={!!operation || !available || !period} className="space-y-3 disabled:opacity-60">
          <div className="grid max-w-xl gap-1"><Label htmlFor="financial-basis">{t("financial-basis")}</Label><Select value={String(basis)} onValueChange={(value) => { if (value === "1" || value === "2" || value === "3") setBasis(value === "1" ? ReportBasis.Posted : value === "2" ? ReportBasis.BeforeClosing : ReportBasis.IncludeOpen); }} disabled={!!operation || !available || !period}><SelectTrigger id="financial-basis"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="1">{t("financial-posted")}</SelectItem><SelectItem value="3">{t("financial-include-open")}</SelectItem><SelectItem value="2">{t("financial-before-closing")}</SelectItem></SelectContent></Select></div>
          <p className={uiText.help}>{t(basis === ReportBasis.IncludeOpen ? "financial-include-open-help" : basis === ReportBasis.Posted ? "financial-posted-help" : "financial-before-help")}</p>
          {basis === ReportBasis.BeforeClosing && <div className="space-y-3 rounded-md border p-3">
            <p className="text-sm">{t("financial-closing-help")}</p>
            {closingAccessMissing && <FeedbackAlert tone="warning">{t("financial-closing-access")}{modules.canInspect && <Button variant="link" onClick={onSettings}>{t("modules-open-settings")}</Button>}</FeedbackAlert>}
            {!closedJournals.length && <p className="text-sm">{t("financial-no-closing-journals")}</p>}
            {selections.map((selection) => <div key={selection.key} className="grid items-end gap-3 rounded-md border p-3 lg:grid-cols-[1fr_1fr_1fr_auto]">
              <div className="grid min-w-0 gap-1"><Label htmlFor={`closing-journal-${selection.key}`}>{t("financial-journal")}</Label><Select value={selection.journal_id} disabled={!!operation} onValueChange={(journal_id) => updateSelection(selection.key, { journal_id })}><SelectTrigger id={`closing-journal-${selection.key}`}><SelectValue placeholder={t("financial-select-journal")} /></SelectTrigger><SelectContent>{closedJournals.map((journal) => <SelectItem key={journal.journal_id} value={journal.journal_id} disabled={selections.some((other) => other.key !== selection.key && other.journal_id === journal.journal_id)}>{journal.journal_name} · #{journal.journal_id}</SelectItem>)}</SelectContent></Select></div>
              <div className="grid gap-1"><Label htmlFor={`closing-kind-${selection.key}`}>{t("financial-closing-kind")}</Label><Select value={String(selection.kind)} disabled={!!operation} onValueChange={(value) => { if (value === "1" || value === "2") updateSelection(selection.key, { kind: value === "1" ? ClosingKind.Income : ClosingKind.Balance }); }}><SelectTrigger id={`closing-kind-${selection.key}`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="1">{t("financial-income-transfer")}</SelectItem><SelectItem value="2">{t("financial-balance-transfer")}</SelectItem></SelectContent></Select></div>
              <div className="grid gap-1"><Label htmlFor={`closing-account-${selection.key}`}>{t("financial-closing-account")}</Label><Input id={`closing-account-${selection.key}`} value={selection.closing_account} onChange={(event) => updateSelection(selection.key, { closing_account: event.target.value })} placeholder={t("financial-account-placeholder")} /></div>
              <Button size="icon" variant="ghost" aria-label={t("financial-remove-journal")} onClick={() => setSelections((rows) => rows.filter((row) => row.key !== selection.key))}><Trash2 className="h-4 w-4" /></Button>
            </div>)}
            <Button variant="outline" disabled={!closedJournals.length} onClick={() => setSelections((rows) => [...rows, { key: ++selectionId.current, journal_id: "", kind: ClosingKind.Income, closing_account: "" }])}><Plus className="h-4 w-4" />{t("financial-add-journal")}</Button>
            {!valid && <p className={uiText.help}>{t("financial-complete-closing")}</p>}
          </div>}
        </fieldset>
        <Button disabled={!!operation || !available || !valid} onClick={() => void loadReport("preview")}>{operation === "preview" && <Loader2 className="h-4 w-4 animate-spin" />}{t("financial-preview")}</Button>
      </CardContent>
    </Card>
    {error && <ErrorAlert>{error}<p className="mt-2">{t("financial-error-help")}</p></ErrorAlert>}
    {operation && <LoadingStatus label={t(operation === "save" ? "financial-saving" : "financial-loading")} />}
    {displayed && <Card ref={resultElement} tabIndex={-1} aria-label={t(displayed.kind === "saved" ? "financial-saved-title" : "financial-preview-result")}>
      <CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><CardTitle>{t(displayed.kind === "saved" ? "financial-saved-title" : "financial-preview-result")}</CardTitle><Badge variant={displayed.kind === "saved" ? "default" : "outline"}>{displayed.kind === "saved" ? `#${displayed.saved.id}` : t("financial-not-saved")}</Badge></div>
        <CardDescription>{formatTemporal(displayed.report.source.period.period_start)} – {formatTemporal(displayed.report.source.period.period_end)} · {displayed.report.source.currency} · {t(displayed.report.source.basis === ReportBasis.IncludeOpen ? "financial-include-open" : displayed.report.source.basis === ReportBasis.Posted ? "financial-posted" : "financial-before-closing")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {displayed.report.source.basis === ReportBasis.IncludeOpen && <FeedbackAlert tone="warning">{t("financial-include-open-help")}</FeedbackAlert>}
        {displayed.kind === "preview" && displayed.report.source.basis === ReportBasis.Posted && excludedDraftsNotice}
        {stale && <FeedbackAlert tone="warning">{t("financial-stale")}</FeedbackAlert>}
        {displayed.kind === "saved" && <FeedbackAlert tone={displayed.saved.period_state === SavedPeriodState.Same ? "success" : "warning"}>
          <p>{t("financial-saved-by", { date: formatTemporal(displayed.saved.created_at), user: displayed.saved.created_by_user_id })}</p>
          <p>{t(displayed.saved.period_state === SavedPeriodState.Same ? "financial-saved-unchanged" : displayed.saved.period_state === SavedPeriodState.Changed ? "financial-saved-changed" : "financial-saved-removed")}</p>
        </FeedbackAlert>}
        {displayed.report.issues.map((issue, index) => <FeedbackAlert key={index} tone={issue.kind === ReportIssue.UnexpectedSide || issue.kind === ReportIssue.OpenPeriod ? "warning" : "error"}>
          <p>{issue.account && <strong>{issue.account}: </strong>}{t(issue.kind === ReportIssue.OpenPeriod && displayed.report.source.basis === ReportBasis.IncludeOpen ? "financial-issue-open-drafts" : issueLabels[issue.kind])}</p><details className="mt-1"><summary className="cursor-pointer">{t("financial-issue-details")}</summary><p className="mt-1">{issue.message}</p></details>
        </FeedbackAlert>)}
        <FinancialReportTables report={displayed.report} />
        <details className="rounded-md border p-3 text-sm"><summary className="cursor-pointer font-medium">{t("financial-source")}</summary><div className="mt-2 space-y-2"><p>{t("financial-source-catalogue", { table: displayed.report.source.account_catalogue })}</p>
          {displayed.report.source.periods.map((source) => <p key={source.id}>{formatTemporal(source.period_start)} – {formatTemporal(source.period_end)} · {t(source.status === PERIOD_CLOSED ? "accounting-closed" : "accounting-open")}</p>)}
          {displayed.report.source.closing_journals.map((selection) => <p key={selection.journal_id}>#{selection.journal_id} · {t(selection.kind === ClosingKind.Income ? "financial-income-transfer" : "financial-balance-transfer")} · {selection.closing_account}</p>)}
        </div></details>
        {displayed.kind === "preview" && <div className="space-y-2 border-t pt-4"><p className="text-sm">{t("financial-save-help")}</p>
          {(stale || saveBlock) && <p className={uiText.help}>{t(stale ? "financial-stale" : saveBlock === "drafts" ? "financial-save-drafts" : saveBlock === "open" ? "financial-save-open" : "financial-save-issues")}</p>}
          <div className="flex flex-wrap gap-2"><Button disabled={!!operation || !available || !valid || stale || !!saveBlock} onClick={() => void loadReport("save")}><Save className="h-4 w-4" />{t("financial-save")}</Button>{saveBlock === "open" && <Button variant="outline" disabled={!!operation} onClick={onPeriods}>{t("accounting-periods-closing")}</Button>}</div>
        </div>}
      </CardContent>
    </Card>}
    <Card><CardHeader><div className="flex items-center justify-between gap-3"><CardTitle>{t("financial-history")}</CardTitle><RefreshButton label={t("common-refresh")} loading={historyBusy} disabled={!!operation || !available} onRefresh={() => loadHistory("0")} /></div><CardDescription>{t("financial-history-help")}</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        {historyError && <ErrorAlert>{historyError}</ErrorAlert>}
        {history.length > 0 && <Table><TableHeader><TableRow><TableHead>{t("financial-period")}</TableHead><TableHead>{t("financial-created")}</TableHead><TableHead>{t("financial-author")}</TableHead><TableHead><span className="sr-only">{t("financial-open-saved")}</span></TableHead></TableRow></TableHeader><TableBody>{history.map((item) => <TableRow key={item.id}>
          <TableCell>{formatTemporal(item.period_start)} – {formatTemporal(item.period_end)}</TableCell><TableCell>{formatTemporal(item.created_at)}</TableCell><TableCell className="max-w-40 truncate" title={item.created_by_user_id}>{item.created_by_user_id}</TableCell><TableCell><Button variant="outline" size="sm" disabled={!!operation || !available} onClick={() => void loadReport("open", item.id)}>{t("financial-open-saved")} #{item.id}</Button></TableCell>
        </TableRow>)}</TableBody></Table>}
        {historyBusy ? <LoadingStatus label={t("financial-loading")} /> : !history.length && !historyError && available && <Placeholder>{t(nextBefore === "0" ? "financial-no-saved" : "financial-history-page-empty")}</Placeholder>}
        {nextBefore !== "0" && <Button variant="outline" disabled={historyBusy || !!operation || !available} onClick={() => void loadHistory(nextBefore)}>{t("financial-more-saved")}</Button>}
      </CardContent>
    </Card>
  </div>;
}
