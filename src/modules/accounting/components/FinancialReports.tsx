import { AccountNumber } from "@/modules/accounting/components/AccountNumber";
import { AccountNumberInput } from "@/records/components/AccountNumberInput";
import { translateSystemMessage } from "@/i18n";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/shared/layout/Disclosure";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeft, History, Plus, Save, Trash2 } from "lucide-react";
import { accountingApi } from "@/modules/accounting/api";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { snapshotReview } from "@/modules/accounting/lib/ledgerConfirmation";
import { translateError, useTranslation } from "@/i18n";
import type { AccountingPeriod, JournalSummary } from "@/modules/accounting/lib/accounting";
import { PERIOD_CLOSED } from "@/modules/accounting/lib/accounting";
import { ClosingKind, ReportBasis, ReportIssue, SavedPeriodState, defaultReportBasis, finalizationBlock, financialRequestKey, reportHasActivity, validFinancialRequest, type ClosingSelection, type FinancialReportBundle, type FinancialReportRequest, type FinancialReportSummary, type SavedFinancialReport } from "@/modules/accounting/lib/financialReports";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { FINANCIAL_REPORTS_MODULE } from "@/modules/shared/modules";
import type { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Placeholder } from "@/shared/layout/Placeholder";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { uiText } from "@/shared/utils/uiText";
import { AccountBookPanel } from "./AccountBookPanel";
import { FinancialReportTables, type ReportView } from "./FinancialReportTables";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent } from "@/shared/ui/card";
import { Hint } from "@/shared/ui/hint";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Switch } from "@/shared/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

type Screen = "current" | "history" | "saved";
type Preview = { key: string; attempt: string } & ({ state: "ready"; report: FinancialReportBundle } | { state: "error"; message: string });
type Props = {
  revision: number;
  profile: string;
  period?: AccountingPeriod;
  journals: JournalSummary[];
  modules: ReturnType<typeof useModuleConfiguration>;
  onCatalogue?: () => void;
  onPeriods: () => void;
  onJournals: () => void;
  onAccount: (account: string) => void;
  onAccountRecords?: (account: string) => void;
  initialView?: ReportView;
  onSettings: () => void;
};
const issueLabels = { [ReportIssue.UnexpectedSide]: "financial-issue-side", [ReportIssue.Opening]: "financial-issue-opening", [ReportIssue.Movement]: "financial-issue-movement", [ReportIssue.Closing]: "financial-issue-closing", [ReportIssue.OpenPeriod]: "financial-issue-open" } as const;

export function FinancialReports({ revision, profile, period, journals, modules, onCatalogue, onPeriods, onJournals, initialView, onSettings, onAccount, onAccountRecords }: Props) {
  const { t } = useTranslation();
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const [screen, setScreen] = useState<Screen>("current");
  const [basis, setBasis] = useState<ReportBasis>(() => defaultReportBasis(period));
  const [selections, setSelections] = useState<(ClosingSelection & { key: number })[]>([]);
  const selectionId = useRef(0);
  const regularBasis = useRef(defaultReportBasis(period));
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewRevision, setPreviewRevision] = useState(0);
  const [saved, setSaved] = useState<SavedFinancialReport | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [operation, setOperation] = useState<"save" | "open" | null>(null);
  const [actionError, setActionError] = useState("");
  const [reportView, setReportView] = useState<ReportView>(initialView ?? "balance");
  const [query, setQuery] = useState("");
  const [bookAccount, setBookAccount] = useState("");
  const [history, setHistory] = useState<FinancialReportSummary[]>([]);
  const [nextBefore, setNextBefore] = useState("0");
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const actionSequence = useRef(0), historySequence = useRef(0), actionBusy = useRef(false);
  const blocked = moduleUnavailable(modules, FINANCIAL_REPORTS_MODULE);
  const missingAccess = modules.configuration?.data_access_requests.some((entry) => entry.requesting_module === FINANCIAL_REPORTS_MODULE && !entry.granted && ["period_balances", "report_account_metadata"].includes(entry.data_export.id.name)) ?? false;
  const closingAccessMissing = modules.configuration?.data_access_requests.some((entry) => entry.requesting_module === FINANCIAL_REPORTS_MODULE && !entry.granted && entry.data_export.id.name === "report_closing_activity") ?? false;
  const available = !blocked && !missingAccess;
  const request: FinancialReportRequest = { profile_name: profile, period_id: period?.id ?? "", first_period_id: "0", basis, closing_journals: basis !== ReportBasis.BeforeClosing ? [] : selections.map(({ key, ...selection }) => selection) };
  // The full request key keeps unrelated renders from triggering another calculation.
  const requestKey = financialRequestKey(request);
  const closedJournals = journals.filter((journal) => journal.closed && journal.accounting_period_id === period?.id);
  const valid = validFinancialRequest(request) && !(basis === ReportBasis.BeforeClosing && closingAccessMissing)
    && request.closing_journals.every((entry) => closedJournals.some((journal) => journal.journal_id === entry.journal_id));
  const attempt = `${revision}:${previewRevision}`;
  const currentPreview = valid && preview?.key === requestKey ? preview : null;
  const report = screen === "saved" ? saved?.report : screen === "current" && currentPreview?.state === "ready" ? currentPreview.report : undefined;
  const previewLoading = screen === "current" && available && valid && currentPreview?.attempt !== attempt;
  const previewError = screen === "current" && !previewLoading && currentPreview?.state === "error" ? currentPreview.message : "";
  const saving = operation === "save";
  const saveBlock = report ? finalizationBlock(report) : null;
  const guard = useGuardedAction(screen, available, valid, requestKey, attempt, currentPreview, saveBlock, operation);
  const hasOpenPeriods = report ? report.source.period.status !== PERIOD_CLOSED || report.source.periods.some((source) => source.status !== PERIOD_CLOSED) : period?.status !== PERIOD_CLOSED;
  const provisional = basis === ReportBasis.IncludeOpen || hasOpenPeriods;
  const openJournals = journals.filter((journal) => !journal.closed && journal.accounting_period_id === period?.id);
  const shownPeriod = screen === "saved" ? saved?.report.source.period : screen === "current" ? period : undefined;
  const reconciliationIssues = report?.issues.filter((issue) => issue.kind !== ReportIssue.UnexpectedSide && issue.kind !== ReportIssue.OpenPeriod) ?? [];
  // Same period rule as the Journal tab; memoised so the panel does not reload on every render.
  const bookJournals = useMemo(() => report ? journals.filter((journal) => journal.period_start <= report.source.period.period_end && journal.period_end >= report.source.period.period_start) : [], [journals, report]);
  const accountWarnings = report?.issues.filter((issue) => issue.kind === ReportIssue.UnexpectedSide) ?? [];

  useEffect(() => { regularBasis.current = defaultReportBasis(period); setBasis(regularBasis.current); setSelections([]); }, [period?.id, period?.status]);
  useEffect(() => () => { actionSequence.current++; historySequence.current++; }, []);
  useEffect(() => {
    if (screen !== "current" || !available || !valid) { setPreview(null); return; }
    let cancelled = false;
    setPreview((previous) => previous?.key === requestKey ? previous : null);
    setActionError("");
    const timer = setTimeout(() => {
      void accountingApi.previewFinancialReports(request).then((result) => {
        validateSource(result, request.period_id);
        if (result.source.basis !== request.basis) throw new Error("Invalid financial report basis");
        if (!cancelled) setPreview({ key: requestKey, attempt, state: "ready", report: result });
      }).catch((cause) => {
        if (!cancelled) setPreview({ key: requestKey, attempt, state: "error", message: translateError(cause) });
      });
    }, basis === ReportBasis.BeforeClosing ? 300 : 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [requestKey, available, valid, screen, attempt]);
  useEffect(() => {
    if (!available) { setHistory([]); setHistoryLoaded(false); setNextBefore("0"); return; }
    if (screen !== "history") return;
    void loadHistory("0");
    return () => { historySequence.current++; };
  }, [screen, profile, available, revision]);
  const lastRevision = useRef(revision);
  useEffect(() => {
    if (lastRevision.current === revision || operation || !available) return;
    lastRevision.current = revision;
    if (screen === "saved" && savedId) void openSaved(savedId);
  }, [revision, screen, savedId, operation, available]);

  function validateSource(result: FinancialReportBundle, periodId?: string) {
    if (result.source.period.profile_name !== profile || result.source.periods.some((source) => source.profile_name !== profile)) throw new Error("Invalid financial report profile");
    if (periodId && result.source.period.id !== periodId) throw new Error("Invalid financial report period");
  }

  function showScreen(next: Screen) {
    if (actionBusy.current && saving) return;
    actionSequence.current++;
    actionBusy.current = false;
    setOperation(null); setActionError(""); setQuery(""); setBookAccount("");
    setScreen(next);
  }

  async function loadHistory(cursor: string) {
    const token = ++historySequence.current;
    setHistoryBusy(true); setHistoryError("");
    try {
      const page = await accountingApi.listFinancialReports(profile, cursor);
      if (token !== historySequence.current) return;
      setHistory((previous) => cursor === "0" ? page.reports : [...previous, ...page.reports.filter((item) => !previous.some((existing) => existing.id === item.id))]);
      setNextBefore(page.next_before_id); setHistoryLoaded(true);
    } catch (cause) {
      if (token !== historySequence.current) return;
      if (cursor === "0") { setHistory([]); setNextBefore("0"); setHistoryLoaded(false); }
      setHistoryError(translateError(cause));
    }
    finally { if (token === historySequence.current) setHistoryBusy(false); }
  }

  async function openSaved(id: string) {
    if (actionBusy.current || !available) return;
    const token = ++actionSequence.current;
    actionBusy.current = true;
    if (screen !== "saved" || savedId !== id) { setSaved(null); setQuery(""); }
    setScreen("saved"); setSavedId(id); setActionError(""); setOperation("open");
    try {
      const result = await accountingApi.getFinancialReport(profile, id);
      validateSource(result.report);
      if (result.id !== id) throw new Error("Invalid saved financial report identity");
      if (token === actionSequence.current) setSaved(result);
    } catch (cause) {
      if (token === actionSequence.current) { setSaved(null); setActionError(translateError(cause)); }
    }
    finally { if (token === actionSequence.current) { actionBusy.current = false; setOperation(null); } }
  }

  async function saveSnapshot() {
    if (actionBusy.current || screen !== "current" || !available || !valid || previewLoading || currentPreview?.state !== "ready" || saveBlock) return;
    await guard(snapshotReview(currentPreview.report.source), () => finalizeSnapshot());
  }

  async function finalizeSnapshot() {
    const token = ++actionSequence.current;
    actionBusy.current = true;
    setOperation("save"); setActionError("");
    try {
      const result = await accountingApi.finalizeFinancialReports(request);
      validateSource(result.report, request.period_id);
      if (token !== actionSequence.current) return;
      setSaved(result); setSavedId(result.id); setScreen("saved");
    } catch (cause) { if (token === actionSequence.current) setActionError(translateError(cause)); }
    finally { if (token === actionSequence.current) { actionBusy.current = false; setOperation(null); } }
  }

  function changeBasis(next: ReportBasis) {
    if (next !== ReportBasis.BeforeClosing) regularBasis.current = next;
    setBasis(next);
  }

  function updateSelection(key: number, update: Partial<ClosingSelection>) {
    setSelections((rows) => rows.map((row) => row.key === key ? { ...row, ...update } : row));
  }

  function refresh() {
    if (screen === "history") return loadHistory("0");
    if (screen === "saved" && savedId) return openSaved(savedId);
    setPreviewRevision((value) => value + 1);
  }

  if (blocked) return <ModuleNotice state={modules} module={FINANCIAL_REPORTS_MODULE} />;
  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      {screen !== "current" && <div>
        <h2 className="flex items-center gap-1.5 text-lg font-semibold">{t(screen === "history" ? "financial-history" : screen === "saved" ? "financial-saved-title" : "financial-title")}{screen === "history" && <Hint id="financial-history-help" />}</h2>
        <p className={uiText.help}>{profile}{shownPeriod && <> · {formatTemporal(shownPeriod.period_start)} – {formatTemporal(shownPeriod.period_end)}</>}{report && <> · {report.source.currency}</>}</p>
      </div>}
      <div className="ml-auto flex flex-wrap gap-2">
        {screen !== "current" && <Button variant="outline" disabled={saving} onClick={() => showScreen("current")}><ArrowLeft aria-hidden className="size-4" />{t("financial-current")}</Button>}
        {screen !== "history" && <Button variant="outline" disabled={saving} onClick={() => showScreen("history")}><History aria-hidden className="size-4" />{t("financial-history")}</Button>}
        <RefreshButton label={t("common-refresh")} loading={previewLoading || !!operation || (screen === "history" && historyBusy)} disabled={!available || (screen === "current" && !valid)} onRefresh={refresh} />
      </div>
    </div>

    {missingAccess && <FeedbackAlert tone="warning"><p>{t("financial-access-help")}</p>{modules.canInspect && <Button variant="link" className="h-auto p-0" onClick={onSettings}>{t("modules-open-settings")}</Button>}</FeedbackAlert>}

    {screen === "current" && period && <>
      <div className="space-y-2 rounded-lg border bg-muted p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2" role="status">
            <Badge variant="outline">{t(provisional ? "financial-provisional" : "financial-closed-period")}</Badge>
            <span className="text-sm">{t(basis === ReportBasis.IncludeOpen ? "financial-open-included" : basis === ReportBasis.BeforeClosing ? "financial-before-closing" : "financial-posted-only", { count: openJournals.length })}</span>
            <Hint id={basis === ReportBasis.BeforeClosing ? "financial-reconstruction-scope" : provisional ? "financial-provisional-help" : "financial-closed-help"} />
            <span aria-hidden className="text-muted-foreground">·</span><span className={uiText.help}>{t("financial-not-saved")}</span>
          </div>
          {period.status !== PERIOD_CLOSED && <div className="flex items-center gap-2">
            <Switch id="report-include-open" checked={basis === ReportBasis.IncludeOpen} disabled={saving || !available || basis === ReportBasis.BeforeClosing} onCheckedChange={(checked) => changeBasis(checked ? ReportBasis.IncludeOpen : ReportBasis.Posted)} aria-describedby="report-scope-help" />
            <Label htmlFor="report-include-open">{t("financial-include-open")}</Label>
            <p id="report-scope-help" className="sr-only">{t(basis === ReportBasis.BeforeClosing ? "financial-reconstruction-scope" : provisional ? "financial-provisional-help" : "financial-closed-help")}</p>
          </div>}
        </div>
        {basis === ReportBasis.Posted && openJournals.length > 0 && <p className="text-sm font-medium">{t("financial-open-excluded", { count: openJournals.length })}</p>}
      </div>
      <Disclosure className="rounded-lg border px-4 py-3">
        <DisclosureTrigger className="cursor-pointer text-sm font-medium">{t("financial-options")}</DisclosureTrigger><DisclosureContent>
        <fieldset disabled={saving || !available} className="mt-3 space-y-3 disabled:opacity-60">
          <div className="flex items-center gap-2"><Switch id="report-before-closing" checked={basis === ReportBasis.BeforeClosing} disabled={saving || !available} onCheckedChange={(checked) => changeBasis(checked ? ReportBasis.BeforeClosing : regularBasis.current)} /><Label htmlFor="report-before-closing">{t("financial-before-closing")}</Label><Hint id="financial-before-help" /></div>
          {basis === ReportBasis.BeforeClosing && <div className="space-y-3">
            {closingAccessMissing && <FeedbackAlert tone="warning">{t("financial-closing-access")}{modules.canInspect && <Button variant="link" onClick={onSettings}>{t("modules-open-settings")}</Button>}</FeedbackAlert>}
            {!closedJournals.length && <p className="text-sm">{t("financial-no-closing-journals")}</p>}
            {selections.map((selection) => <div key={selection.key} className="layout-cards grid items-end gap-3 rounded-md border p-3">
              <div className="grid min-w-0 gap-1"><Label htmlFor={`closing-journal-${selection.key}`}>{t("financial-journal")}</Label><Select value={selection.journal_id} disabled={saving} onValueChange={(journal_id) => updateSelection(selection.key, { journal_id })}><SelectTrigger id={`closing-journal-${selection.key}`}><SelectValue placeholder={t("financial-select-journal")} /></SelectTrigger><SelectContent>{closedJournals.map((journal) => <SelectItem key={journal.journal_id} value={journal.journal_id} disabled={selections.some((other) => other.key !== selection.key && other.journal_id === journal.journal_id)}>{journal.journal_name} · #{journal.journal_id}</SelectItem>)}</SelectContent></Select></div>
              <div className="grid gap-1"><Label htmlFor={`closing-kind-${selection.key}`}>{t("financial-closing-kind")}</Label><Select value={String(selection.kind)} disabled={saving} onValueChange={(value) => { if (value === "1" || value === "2") updateSelection(selection.key, { kind: value === "1" ? ClosingKind.Income : ClosingKind.Balance }); }}><SelectTrigger id={`closing-kind-${selection.key}`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="1">{t("financial-income-transfer")}</SelectItem><SelectItem value="2">{t("financial-balance-transfer")}</SelectItem></SelectContent></Select></div>
              <div className="grid gap-1"><Label htmlFor={`closing-account-${selection.key}`}>{t("financial-closing-account")}</Label><AccountNumberInput id={`closing-account-${selection.key}`} profile={profile} value={selection.closing_account} onChange={(closing_account) => updateSelection(selection.key, { closing_account })} placeholder={t("financial-account-placeholder")} /></div>
              <Button size="icon" variant="ghost" aria-label={t("financial-remove-journal")} onClick={() => setSelections((rows) => rows.filter((row) => row.key !== selection.key))}><Trash2 aria-hidden className="size-4" /></Button>
            </div>)}
            <div className="flex items-center gap-1.5"><Button variant="outline" disabled={!closedJournals.length} onClick={() => setSelections((rows) => [...rows, { key: ++selectionId.current, journal_id: "", kind: ClosingKind.Income, closing_account: "" }])}><Plus aria-hidden className="size-4" />{t("financial-add-journal")}</Button><Hint id="financial-closing-help" /></div>
          </div>}
        </fieldset>
      </DisclosureContent></Disclosure>
    </>}
    {screen === "current" && !period && <FeedbackAlert><p>{t("accounting-no-periods")}</p><Button variant="link" className="h-auto p-0" onClick={onPeriods}>{t("accounting-tab-closing")}</Button></FeedbackAlert>}
    {screen === "current" && available && period && !valid && <FeedbackAlert>{t(closingAccessMissing && basis === ReportBasis.BeforeClosing ? "financial-closing-access" : "financial-complete-closing")}</FeedbackAlert>}

    {(previewError || actionError) && <ErrorAlert>
      <p className="font-medium">{t(previewError ? "financial-calculation-failed" : saving || screen === "current" ? "financial-save-failed" : "financial-open-failed")}</p>
      <p>{previewError || actionError}</p>
      {(previewError || screen === "saved") && <RefreshButton label={t("common-retry")} loading={previewLoading || !!operation} disabled={!available} onRefresh={refresh} />}
      <Disclosure className="mt-2"><DisclosureTrigger className="cursor-pointer">{t("financial-help")}<Hint id="financial-class-help" /></DisclosureTrigger><DisclosureContent><div className="mt-2 space-y-2">
        <div className="flex flex-wrap gap-2">{onCatalogue && <Button variant="outline" onClick={onCatalogue}>{t("accounting-open-catalog-records")}</Button>}{modules.canInspect && <Button variant="outline" onClick={onSettings}>{t("modules-open-settings")}</Button>}</div>
      </div></DisclosureContent></Disclosure>
    </ErrorAlert>}
    {(previewLoading || operation) && <LoadingStatus className={report ? "sr-only" : "py-6"} label={t(saving ? "financial-saving" : "financial-loading")} />}

    {screen === "saved" && available && saved && <div className="space-y-2 rounded-lg border border-ring bg-primary-surface text-primary-surface-foreground p-4">
      <div className="flex flex-wrap items-center gap-2"><Badge>{t("financial-saved-title")} #{saved.id}</Badge>{saved.period_state === SavedPeriodState.Same && <Hint id="financial-saved-unchanged" />}<span className="text-sm">{t("financial-saved-by", { date: formatTemporal(saved.created_at), user: saved.created_by_user_id })}</span></div>
      {saved.period_state !== SavedPeriodState.Same && <p className={uiText.help}>{t(saved.period_state === SavedPeriodState.Changed ? "financial-saved-changed" : "financial-saved-removed")}</p>}
      <p className={uiText.help}>{t(saved.report.source.basis === ReportBasis.BeforeClosing ? "financial-before-closing" : "financial-posted-only")}</p>
    </div>}

    {report && available && <div className="space-y-4" inert={previewLoading || operation === "open"}>
      {reconciliationIssues.length > 0 && <FeedbackAlert tone="error"><p className="font-medium">{t("financial-unbalanced")}</p>{reconciliationIssues.map((issue, index) => <p key={index}>{t(issueLabels[issue.kind])}</p>)}{screen === "current" && <Button variant="outline" disabled={saving} onClick={onJournals}>{t("accounting-view-journals")}</Button>}</FeedbackAlert>}
      {accountWarnings.length > 0 && <FeedbackAlert tone="warning">{t("financial-account-warnings", { count: accountWarnings.length })}</FeedbackAlert>}
      {!reportHasActivity(report) && <FeedbackAlert><p>{t("financial-empty-scope")}</p>{screen === "current" && basis === ReportBasis.Posted && openJournals.length > 0 && <Button variant="outline" disabled={saving} onClick={() => changeBasis(ReportBasis.IncludeOpen)}>{t("financial-include-open")}</Button>}</FeedbackAlert>}
      <div className={bookAccount ? "grid items-start gap-4 max-md:grid-cols-1 lg:grid-cols-[minmax(0,1fr)_32rem]" : undefined}>
      <div className="min-w-0">
      <FinancialReportTables report={report} view={reportView} onViewChange={setReportView} query={query} onQueryChange={setQuery} onAccount={setBookAccount} />
      </div>
      {bookAccount && <AccountBookPanel key={bookAccount} profile={profile} account={bookAccount} currency={report.source.currency} journals={bookJournals} summary={report.trial_balance.rows.find((row) => row.account === bookAccount)} onClose={() => setBookAccount("")} onOpenJournal={() => onAccount(bookAccount)} onOpenRecords={onAccountRecords && (() => onAccountRecords(bookAccount))} />}
      </div>
      <Disclosure className="rounded-lg border p-4 text-sm">
        <DisclosureTrigger className="cursor-pointer font-medium">{t("financial-issue-details")}</DisclosureTrigger><DisclosureContent>
        <div className="mt-3 space-y-3">
          <p>{t("financial-source-catalogue", { table: report.source.account_catalogue })}</p>
          {report.source.periods.map((source) => <p key={source.id}>{formatTemporal(source.period_start)} – {formatTemporal(source.period_end)} · {t(source.status === PERIOD_CLOSED ? "accounting-closed" : "accounting-open")}</p>)}
          {report.source.closing_journals.map((selection) => <p key={selection.journal_id}>#{selection.journal_id} · {t(selection.kind === ClosingKind.Income ? "financial-income-transfer" : "financial-balance-transfer")} · <AccountNumber value={selection.closing_account} /></p>)}
          {report.issues.filter((issue) => issue.kind !== ReportIssue.OpenPeriod).map((issue, index) => <div key={index} className="space-y-1 border-t pt-2"><p className="font-medium">{issue.account && <><AccountNumber value={issue.account} />: </>}{t(issueLabels[issue.kind])}</p><p className={uiText.help}>{translateSystemMessage(issue.message)}</p></div>)}
        </div>
      </DisclosureContent></Disclosure>
      {screen === "current" && <div className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-3 border-t bg-background py-3 max-sm:static max-sm:gap-2">
        <p id="report-save-help" className={uiText.help}>{t(saveBlock ? hasOpenPeriods || saveBlock === "open" ? "financial-save-open" : saveBlock === "drafts" ? "financial-save-drafts" : "financial-save-issues" : "financial-save-ready")}</p>
        <div className="flex flex-wrap gap-2">{(hasOpenPeriods || saveBlock === "open") && <Button variant="ghost" disabled={saving} onClick={onPeriods}>{t("accounting-tab-closing")}</Button>}<Button disabled={saving || previewLoading || !valid || !!saveBlock} aria-describedby="report-save-help" onClick={() => void saveSnapshot()}><Save aria-hidden className="size-4" />{t("financial-save")}</Button></div>
      </div>}
    </div>}

    {screen === "history" && available && <Card>
      <CardContent className="space-y-3">
        {historyError && <ErrorAlert>{historyError}<RefreshButton label={t("common-retry")} loading={historyBusy} disabled={!available} onRefresh={() => loadHistory("0")} /></ErrorAlert>}
        {history.length > 0 && <Table><TableHeader><TableRow><TableHead>{t("financial-period")}</TableHead><TableHead>{t("financial-created")}</TableHead><TableHead>{t("financial-author")}</TableHead><TableHead><span className="sr-only">{t("financial-open-saved")}</span></TableHead></TableRow></TableHeader><TableBody>{history.map((item) => <TableRow key={item.id}>
          <TableCell>{formatTemporal(item.period_start)} – {formatTemporal(item.period_end)}</TableCell><TableCell>{formatTemporal(item.created_at)}</TableCell><TableCell className="max-w-40 truncate" title={item.created_by_user_id}>{item.created_by_user_id}</TableCell><TableCell><Button variant="outline" size="sm" disabled={!!operation || historyBusy} onClick={() => void openSaved(item.id)}>{t("financial-open-saved")} #{item.id}</Button></TableCell>
        </TableRow>)}</TableBody></Table>}
        {historyBusy && !historyLoaded && <LoadingStatus label={t("financial-loading")} />}
        {historyLoaded && !history.length && !historyError && <Placeholder>{t(nextBefore === "0" ? "financial-no-saved" : "financial-history-page-empty")}</Placeholder>}
        {nextBefore !== "0" && <Button variant="outline" disabled={historyBusy || !!operation || !available} onClick={() => void loadHistory(nextBefore)}>{t("financial-more-saved")}</Button>}
      </CardContent>
    </Card>}
  </div>;
}
