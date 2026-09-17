import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "@/api/tauri";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { ACCOUNTING_MODULE, FINANCIAL_REPORTS_MODULE, moduleScope } from "@/lib/modules";
import { ModuleNotice, moduleUnavailable } from "@/components/modules/ModuleNotice";
import { ConversionEvidence } from "@/components/modules/ConversionEvidence";
import { AccountingJournal } from "@/components/accounting/AccountingJournal";
import { OpeningBalanceReview, type TransferReview } from "@/components/accounting/OpeningBalanceReview";
import { revaluationEntries, type Revaluation } from "@/lib/forms/revaluation";
import { translateError, useTranslation } from "@/i18n";
import { canClosePeriod, canReopenPeriod, newestPeriod, PERIOD_CLOSED, PERIOD_MONTH, PERIOD_OPEN, PERIOD_PARTIAL, PERIOD_YEAR, validPeriodInput, type AccountingPeriod, type JournalSummary, type OpeningBalanceResponse, type PeriodBalance, type PeriodDenominationBalance, type ProfileApproval, type TrialBalance } from "@/lib/accounting";
import { accountingLocation, accountingTables, accountingView, periodLabel, type AccountingRecordContext, type AccountingSourceRecord, type AccountingTable, type AccountingView } from "@/lib/accountingWorkspace";
import { openAccountingRecords } from "@/lib/accountingNavigation";
import { canManage as canManageResource, canManageAccounting, canReadJournal, permitsTable, STRUCT_TABLE } from "@/lib/authz";
import { useAuth, useWorkspace } from "@/stores/app";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertTriangle, CheckCircle2, Loader2, LockKeyhole, RefreshCw } from "lucide-react";

type ConfirmAction = { kind: "close"; period: AccountingPeriod } | { kind: "reopen"; period: AccountingPeriod } | { kind: "approve" };
type ReportMode = "trial" | "book" | "denomination";
type PeriodData = {
  trial: TrialBalance | null;
  book: PeriodBalance[];
  denominations: PeriodDenominationBalance[];
  opening?: OpeningBalanceResponse;
  previous?: AccountingPeriod;
  transfers: TransferReview[];
  trialError: string;
  balancesError: string;
  openingError: string;
  previousError: string;
};
const emptyData: PeriodData = { trial: null, book: [], denominations: [], transfers: [], trialError: "", balancesError: "", openingError: "", previousError: "" };
const emptyApproval: ProfileApproval = { profile_name: "", approved: false, approved_at: "", approved_by_user_id: "" };

function formatDateTime(value: string, locale: string): string {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(parsed);
}
function amount(value: string, currency: string, _locale: string): string { return `${value || "0"}${currency ? ` ${currency}` : ""}`; }
function accountingError(cause: unknown): string {
  const summary = translateError(cause);
  if (typeof cause !== "string") return summary;
  try {
    const parsed = JSON.parse(cause) as { kind?: unknown; message?: unknown };
    return parsed.kind === "grpc" && typeof parsed.message === "string" && parsed.message.trim() ? `${summary} ${parsed.message.trim()}` : summary;
  } catch { return summary; }
}

export default function AccountingPage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const ws = useWorkspace();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const readableProfiles = useMemo(() => ws.profiles.filter((candidate) => canReadJournal(auth.permissions, candidate)), [auth.permissions, ws.profiles]);
  const profile = [params.get("profile"), ws.selectedProfile, ws.selectedProfileForTable, readableProfiles[0]].find((candidate): candidate is string => !!candidate && readableProfiles.includes(candidate)) ?? "";
  if (!profile) return <Alert><LockKeyhole className="h-4 w-4" /><AlertTitle>{t("accounting-no-access-title")}</AlertTitle><AlertDescription>{t("accounting-no-access-description")}</AlertDescription></Alert>;
  return <AccountingWorkspace key={profile} profile={profile} readableProfiles={readableProfiles} onProfile={(next) => {
    ws.setSelectedProfile(next);
    navigate(accountingLocation(next, "", "balances"));
  }} />;
}

function AccountingWorkspace({ profile, readableProfiles, onProfile }: { profile: string; readableProfiles: string[]; onProfile: (profile: string) => void }) {
  const { t, language } = useTranslation();
  const auth = useAuth();
  const ws = useWorkspace();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const activeTab = accountingView(params.get("view"));
  const accountFilter = params.get("account") ?? "";
  const [selectedPeriodId, setSelectedPeriodId] = useState(params.get("period") ?? "");
  const [periods, setPeriods] = useState<AccountingPeriod[]>([]);
  const [journals, setJournals] = useState<JournalSummary[]>([]);
  const [tables, setTables] = useState<AccountingTable[]>([]);
  const [approval, setApproval] = useState<ProfileApproval>(emptyApproval);
  const [data, setData] = useState<PeriodData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [reportLoading, setReportLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const [reportMode, setReportMode] = useState<ReportMode>("trial");
  const [accountQuery, setAccountQuery] = useState("");
  const modules = useModuleConfiguration(moduleScope(profile));
  const moduleBlocked = moduleUnavailable(modules, ACCOUNTING_MODULE);
  const reportModuleBlocked = moduleUnavailable(modules, FINANCIAL_REPORTS_MODULE);
  const canManage = canManageAccounting(auth.permissions);
  const selectedPeriod = periods.find((period) => period.id === selectedPeriodId);
  const loadSequence = useRef(0);
  const [configureOpen, setConfigureOpen] = useState(false);
  const [periodType, setPeriodType] = useState(String(PERIOD_YEAR));
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [previousPeriodId, setPreviousPeriodId] = useState("");
  const [predecessorOptions, setPredecessorOptions] = useState<AccountingPeriod[]>([]);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [revaluationPreview, setRevaluationPreview] = useState<string | null>(null);
  const [revaluationRows, setRevaluationRows] = useState<Revaluation[]>([]);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const periodFormValid = validPeriodInput(Number(periodType), periodStart, Number(periodType) === PERIOD_PARTIAL ? periodEnd : "");

  function view(next: AccountingView, account = "", closing = false) {
    navigate(accountingLocation(profile, selectedPeriodId, next, account) + (closing ? "&closing=1" : ""));
  }
  function selectPeriod(id: string, nextView = activeTab) {
    setSelectedPeriodId(id);
    setData(emptyData);
    navigate(accountingLocation(profile, id, nextView));
  }
  useEffect(() => {
    const requested = params.get("period");
    if (requested && periods.some((period) => period.id === requested)) setSelectedPeriodId(requested);
  }, [params, periods]);

  useEffect(() => {
    const sequence = ++loadSequence.current;
    if (moduleBlocked) return;
    setLoading(true);
    setProfileLoaded(false);
    setError("");
    void Promise.all([api.listAccountingPeriods(profile), api.getProfileApproval(profile), listAllJournals(profile), api.getProfileDetails(profile)]).then(([periodResponse, nextApproval, nextJournals, details]) => {
      if (sequence !== loadSequence.current) return;
      const nextPeriods = periodResponse.periods ?? [];
      setProfileLoaded(true);
      setPeriods(nextPeriods);
      setApproval(nextApproval);
      setJournals(nextJournals);
      setTables(accountingTables(details, profile));
      setSelectedPeriodId((current) => nextPeriods.some((period) => period.id === current) ? current : newestPeriod(nextPeriods.filter((period) => period.status === PERIOD_OPEN))?.id ?? newestPeriod(nextPeriods)?.id ?? "");
    }).catch((cause) => { if (sequence === loadSequence.current) setError(accountingError(cause)); })
      .finally(() => { if (sequence === loadSequence.current) setLoading(false); });
    return () => { loadSequence.current++; };
  }, [profile, revision, moduleBlocked, modules.revision]);

  useEffect(() => {
    let cancelled = false;
    setData(emptyData);
    if (!selectedPeriod || moduleBlocked || loading) { setReportLoading(false); return; }
    setReportLoading(true);
    const previousId = selectedPeriod.previous_period_id;
    const transferTables = tables.filter((table) => table.kind === "transfer");
    void (async () => {
      const [trial, balances, opening, previous, transfers] = await Promise.all([
        reportModuleBlocked ? Promise.resolve(null) : api.getTrialBalance(selectedPeriod.id).then((value) => ({ value }), (cause) => ({ error: accountingError(cause) })),
        api.listPeriodBalances(selectedPeriod.id).then((value) => ({ value }), (cause) => ({ error: accountingError(cause) })),
        api.listOpeningBalanceAccounts(selectedPeriod.id).then((value) => ({ value }), (cause) => ({ error: accountingError(cause) })),
        !previousId || previousId === "0" ? Promise.resolve(null) : api.getAccountingPeriod(previousId).then((value) => ({ value }), (cause) => ({ error: accountingError(cause) })),
        Promise.all(transferTables.map(async (table): Promise<TransferReview> => {
          if (!permitsTable(auth.permissions, profile, table.name, "read")) return { table, rows: [], count: 0, canRead: false, error: t("accounting-transfer-no-read") };
          if (!table.targetPeriodColumn) return { table, rows: [], count: 0, canRead: true, error: t("accounting-transfer-metadata-missing") };
          try {
            const result = await api.searchTableByColumn(profile, table.name, table.targetPeriodColumn, selectedPeriod.id, 100);
            const rows = (result.hits ?? []).map((hit) => ({ id: String(hit.id), data: JSON.parse(String(hit.content_json ?? "{}")) as Record<string, unknown> }));
            return { table, rows, count: result.total_count ?? rows.length, canRead: true, error: "" };
          } catch (cause) { return { table, rows: [], count: 0, canRead: true, error: accountingError(cause) }; }
        })),
      ]);
      if (cancelled) return;
      setData({
        trial: trial && "value" in trial ? trial.value : null, trialError: trial && "error" in trial ? trial.error : "",
        book: "value" in balances ? balances.value.balances ?? [] : [], denominations: "value" in balances ? balances.value.denomination_balances ?? [] : [], balancesError: "error" in balances ? balances.error : "",
        opening: "value" in opening ? opening.value : undefined, openingError: "error" in opening ? opening.error : "",
        previous: previous && "value" in previous ? previous.value : undefined, previousError: previous && "error" in previous ? previous.error : "", transfers,
      });
    })().catch((cause) => { if (!cancelled) setError(accountingError(cause)); }).finally(() => { if (!cancelled) setReportLoading(false); });
    return () => { cancelled = true; };
  }, [selectedPeriod, tables, profile, loading, moduleBlocked, reportModuleBlocked, modules.revision, auth.permissions, t]);

  useEffect(() => {
    let cancelled = false;
    setRevaluationPreview(null);
    setRevaluationRows([]);
    if (confirmAction?.kind !== "close") return;
    setError("");
    void api.listPeriodBalances(confirmAction.period.id, true).then((result) => {
      if (cancelled) return;
      const rows: Revaluation[] = JSON.parse(result.revaluation_preview);
      if (!Array.isArray(rows)) throw new Error("Invalid revaluation preview");
      rows.forEach(revaluationEntries);
      setRevaluationRows(rows);
      setRevaluationPreview(result.revaluation_preview);
    }).catch((cause) => { if (!cancelled) setError(accountingError(cause)); });
    return () => { cancelled = true; };
  }, [confirmAction, previewAttempt]);

  async function openConfigure() {
    const previous = newestPeriod(periods);
    setPreviousPeriodId(previous?.id ?? "");
    setPredecessorOptions(previous ? [previous] : []);
    setPeriodStart(previous ? nextDate(previous.period_end) : "");
    setPeriodEnd("");
    setPeriodType(String(PERIOD_YEAR));
    setError("");
    setConfigureOpen(true);
    if (previous) return;
    try {
      const responses = await Promise.all(readableProfiles.filter((candidate) => candidate !== profile).map((candidate) => api.listAccountingPeriods(candidate)));
      const candidates = responses.flatMap((response) => response.periods ?? []);
      const referenced = new Set(candidates.map((period) => period.previous_period_id));
      setPredecessorOptions(candidates.filter((period) => !referenced.has(period.id)).sort((a, b) => b.period_end.localeCompare(a.period_end)));
    } catch (cause) { setError(accountingError(cause)); }
  }
  function selectPreviousPeriod(value: string) {
    const id = value === "__none" ? "" : value;
    setPreviousPeriodId(id);
    const previous = predecessorOptions.find((period) => period.id === id);
    if (previous) setPeriodStart(nextDate(previous.period_end));
  }
  async function configurePeriod() {
    if (!periodFormValid) return;
    setBusy(true); setError("");
    try {
      const created = await api.configureAccountingPeriod(profile, periodStart, previousPeriodId || null, Number(periodType), Number(periodType) === PERIOD_PARTIAL ? periodEnd : "");
      setConfigureOpen(false); setSelectedPeriodId(created.id); setNotice(t("accounting-period-created")); setRevision((value) => value + 1);
      navigate(accountingLocation(profile, created.id, "periods"));
    } catch (cause) { setError(accountingError(cause)); } finally { setBusy(false); }
  }
  async function performConfirmedAction() {
    if (!confirmAction) return;
    setBusy(true); setError("");
    try {
      if (confirmAction.kind === "close") {
        if (revaluationPreview === null) return;
        await api.closeAccountingPeriod(confirmAction.period.id, revaluationPreview);
        setNotice(t("accounting-period-closed"));
      } else if (confirmAction.kind === "reopen") {
        await api.reopenAccountingPeriod(confirmAction.period.id);
        setNotice(t("accounting-period-reopened"));
      } else { await api.approveProfile(profile); setNotice(t("accounting-profile-approved")); }
      setConfirmAction(null); setRevision((value) => value + 1);
    } catch (cause) { setError(accountingError(cause)); } finally { setBusy(false); }
  }
  function openRecords(table: string, context: AccountingRecordContext, id?: string) {
    if (!permitsTable(auth.permissions, profile, table, "read")) return;
    if (openAccountingRecords(profile, table, context, id)) navigate("/record?view=form");
  }
  function openJournalRecords(journalId: string, sources: AccountingSourceRecord[], selected?: AccountingSourceRecord) {
    const target = selected ?? sources[0];
    if (target) openRecords(target.table, { kind: "journal", returnProfile: profile, periodId: selectedPeriodId, view: "journal", account: accountFilter, closing: params.get("closing") === "1", journalId, sources }, target.id);
  }
  const catalog = tables.find((table) => table.kind === "catalog" && permitsTable(auth.permissions, profile, table.name, "read"));
  const posting = tables.find((table) => table.kind === "posting" && permitsTable(auth.permissions, profile, table.name, "read"));
  const blockers = selectedPeriod ? journals.filter((journal) => !journal.closed && journal.accounting_date <= selectedPeriod.period_end) : [];
  const knownPeriods = data.previous ? [...periods, data.previous] : periods;
  const closeReason = approval.approved ? t("accounting-approved")
    : !selectedPeriod ? t("accounting-select-period")
      : selectedPeriod.status === PERIOD_CLOSED ? t("accounting-period-closed")
        : data.previousError ? data.previousError
          : !canClosePeriod(knownPeriods, selectedPeriod) ? t("accounting-close-previous-first")
            : blockers.length > 0 ? t("accounting-open-blockers", { count: blockers.length })
              : data.balancesError || data.openingError;
  const allPeriodsClosed = periods.length > 0 && periods.every((period) => period.status === PERIOD_CLOSED);
  const searchAccount = (account: string) => account.toLocaleLowerCase().includes(accountQuery.trim().toLocaleLowerCase());
  const filteredTrial = data.trial ? { ...data.trial, rows: data.trial.rows.filter((row) => searchAccount(row.account)), totals: accountQuery.trim() ? undefined : data.trial.totals } : null;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-2xl font-semibold tracking-tight">{t("accounting-title")}</h1><p className="text-sm text-muted-foreground">{t("accounting-workspace-help")}</p></div>
      <div className="flex items-end gap-2"><div className="grid gap-1"><Label htmlFor="accounting-profile">{t("accounting-profile")}</Label><Select value={profile} onValueChange={onProfile} disabled={busy}><SelectTrigger id="accounting-profile" className="w-60"><SelectValue /></SelectTrigger><SelectContent>{readableProfiles.map((candidate) => <SelectItem key={candidate} value={candidate}>{candidate}</SelectItem>)}</SelectContent></Select></div><Button variant="outline" size="icon" disabled={loading || busy} aria-label={t("common-refresh")} onClick={() => setRevision((value) => value + 1)}><RefreshCw className="h-4 w-4" /></Button></div>
    </div>
    {error && <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription></Alert>}
    {notice && <Alert><CheckCircle2 className="h-4 w-4" /><AlertDescription className="flex items-center justify-between gap-2">{notice}<Button variant="ghost" size="xs" onClick={() => setNotice("")}>{t("common-dismiss")}</Button></AlertDescription></Alert>}
    {moduleBlocked ? <ModuleNotice state={modules} module={ACCOUNTING_MODULE} /> : loading ? <p role="status" className="flex items-center gap-2 p-8"><Loader2 className="h-4 w-4 animate-spin" />{t("accounting-loading")}</p> : !profileLoaded ? <Button variant="outline" onClick={() => setRevision((value) => value + 1)}>{t("common-refresh")}</Button> : <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 p-4">
        <div className="flex flex-wrap items-center gap-3">{periods.length > 1 ? <div className="grid gap-1"><Label htmlFor="accounting-period">{t("accounting-selected-period")}</Label><Select value={selectedPeriodId} onValueChange={(id) => selectPeriod(id)} disabled={busy}><SelectTrigger id="accounting-period" className="w-80"><SelectValue /></SelectTrigger><SelectContent>{periods.map((period) => <SelectItem key={period.id} value={period.id}>{period.period_start} – {period.period_end}</SelectItem>)}</SelectContent></Select></div> : <span className="font-medium">{selectedPeriod ? `${selectedPeriod.period_start} – ${selectedPeriod.period_end}` : t("accounting-no-periods")}</span>}{selectedPeriod && <Badge variant="outline">{t(selectedPeriod.status === PERIOD_CLOSED ? "accounting-closed" : "accounting-open")}</Badge>}{approval.approved && <Badge variant="secondary">{t("accounting-approved")}</Badge>}</div>
        {posting && <Button variant="outline" onClick={() => openRecords(posting.name, { kind: "catalog", returnProfile: profile, periodId: selectedPeriodId, view: activeTab })}>{t("accounting-open-postings-records")}</Button>}
      </div>
      <Tabs value={activeTab} onValueChange={(value) => view(accountingView(value))}>
        <TabsList className="flex w-full flex-wrap justify-start sm:w-fit" aria-label={t("accounting-title")}>
          <TabsTrigger value="balances">{t("accounting-balances")}</TabsTrigger><TabsTrigger value="journal">{t("accounting-journal-title")}</TabsTrigger><TabsTrigger value="opening">{t("accounting-opening-balances")}</TabsTrigger><TabsTrigger value="periods">{t("accounting-periods-closing")}</TabsTrigger>
        </TabsList>
        <TabsContent value="balances" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-semibold">{t("accounting-balances")}</h2><p className="text-sm text-muted-foreground">{t("accounting-balances-help")}</p></div>{catalog && <Button variant="outline" onClick={() => openRecords(catalog.name, { kind: "catalog", returnProfile: profile, periodId: selectedPeriodId, view: "balances" })}>{t("accounting-open-catalog-records")}</Button>}</div>
          {selectedPeriod ? <>
            <div className="flex flex-wrap items-end gap-3"><div className="grid gap-1"><Label htmlFor="accounting-report">{t("accounting-report-view")}</Label><Select value={reportMode} onValueChange={(value) => { if (value === "trial" || value === "book" || value === "denomination") setReportMode(value); }}><SelectTrigger id="accounting-report" className="w-64"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="trial">{t("accounting-trial-balance")}</SelectItem><SelectItem value="book">{t("accounting-book-balances")}</SelectItem><SelectItem value="denomination">{t("accounting-denomination-balances")}</SelectItem></SelectContent></Select></div><div className="grid gap-1"><Label htmlFor="accounting-account-search">{t("accounting-find-account")}</Label><Input id="accounting-account-search" value={accountQuery} onChange={(event) => setAccountQuery(event.target.value)} /></div></div>
            <p className="text-sm text-muted-foreground">{t(selectedPeriod.status === PERIOD_CLOSED ? "accounting-snapshot-final" : "accounting-snapshot-preview")}</p>
            {reportLoading ? <p role="status">{t("accounting-loading")}</p> : reportMode === "trial" ? <><ModuleNotice state={modules} module={FINANCIAL_REPORTS_MODULE} />{data.trialError ? <Alert variant="destructive"><AlertDescription>{data.trialError}</AlertDescription></Alert> : !reportModuleBlocked && <TrialTable report={filteredTrial} locale={language} t={t} onAccount={(account) => view("journal", account)} />}</>
              : data.balancesError ? <Alert variant="destructive"><AlertDescription>{data.balancesError}</AlertDescription></Alert> : reportMode === "book" ? <BookBalanceTable rows={data.book.filter((row) => searchAccount(row.account))} locale={language} t={t} onAccount={(account) => view("journal", account)} /> : <DenominationTable rows={data.denominations.filter((row) => searchAccount(row.account))} locale={language} t={t} onAccount={(account) => view("journal", account)} />}
          </> : <NoPeriod canManage={canManage} onConfigure={() => void openConfigure()} t={t} />}
        </TabsContent>
        <TabsContent value="journal"><AccountingJournal key={selectedPeriodId} profile={profile} period={selectedPeriod} journals={journals} initialJournalId={params.get("journal") ?? undefined} account={accountFilter} closing={params.get("closing") === "1"} onClearAccount={() => view("journal")} onOpenRecords={openJournalRecords} /></TabsContent>
        <TabsContent value="opening" className="space-y-3">
          {!selectedPeriod ? <NoPeriod canManage={canManage} onConfigure={() => void openConfigure()} t={t} /> : reportLoading ? <p role="status">{t("accounting-loading")}</p> : <>
            {data.openingError && <Alert variant="destructive"><AlertDescription>{data.openingError}</AlertDescription></Alert>}{data.balancesError && <Alert variant="destructive"><AlertDescription>{data.balancesError}</AlertDescription></Alert>}{data.previousError && <Alert variant="destructive"><AlertDescription>{data.previousError}</AlertDescription></Alert>}
            <OpeningBalanceReview period={selectedPeriod} previous={data.previous} opening={data.opening} balances={data.book} transfers={data.transfers} canOpenAssignments={!!catalog}
              onAssignments={(sourceAccount) => { if (catalog) openRecords(catalog.name, { kind: "assignments", returnProfile: profile, periodId: selectedPeriodId, view: "opening", sourceAccount }); }}
              onTransfer={(table, id) => openRecords(table.name, { kind: "transfer", returnProfile: profile, periodId: selectedPeriodId, view: "opening" }, id ?? data.transfers.find((transfer) => transfer.table.name === table.name)?.rows[0]?.id)}
              onSetup={canManageResource(auth.permissions, STRUCT_TABLE) ? () => { ws.setSelectedProfile(profile); navigate("/create-table"); } : undefined} />
          </>}
        </TabsContent>
        <TabsContent value="periods" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">{t("accounting-periods-closing")}</h2><p className="text-sm text-muted-foreground">{t("accounting-period-management-help")}</p></div>{canManage && !approval.approved && <Button disabled={busy} onClick={() => void openConfigure()}>{t("accounting-create-period")}</Button>}</div>
          {periods.length === 0 ? <NoPeriod canManage={canManage} onConfigure={() => void openConfigure()} t={t} /> : <div className="overflow-x-auto rounded-lg border"><Table><TableHeader><TableRow><TableHead>{t("accounting-range")}</TableHead><TableHead>{t("accounting-status")}</TableHead><TableHead>{t("accounting-closed-by")}</TableHead><TableHead>{t("common-actions")}</TableHead></TableRow></TableHeader><TableBody>{periods.map((period) => <TableRow key={period.id} className={period.id === selectedPeriodId ? "bg-muted/50" : undefined}><TableCell>{period.period_start} – {period.period_end}</TableCell><TableCell>{t(period.status === PERIOD_CLOSED ? "accounting-closed" : "accounting-open")}</TableCell><TableCell>{formatDateTime(period.closed_at, language)}{period.closed_by_user_id && <div className="text-xs text-muted-foreground">{period.closed_by_user_id}</div>}</TableCell><TableCell><Button variant="link" disabled={busy} onClick={() => selectPeriod(period.id, "periods")}>{t("accounting-review")}</Button></TableCell></TableRow>)}</TableBody></Table></div>}
          {selectedPeriod && <Card><CardHeader><CardTitle>{selectedPeriod.period_start} – {selectedPeriod.period_end}</CardTitle><CardDescription>{t("accounting-close-workflow-help")}</CardDescription></CardHeader><CardContent className="space-y-4">
            {reportLoading ? <p role="status">{t("accounting-loading")}</p> : <>
              {data.previous && <p className="text-sm">{t("accounting-previous")}: {periodLabel(data.previous)} · {t(data.previous.status === PERIOD_CLOSED ? "accounting-closed" : "accounting-open")}</p>}
              {data.previousError && <Alert variant="destructive"><AlertDescription>{data.previousError}</AlertDescription></Alert>}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"><p className="text-sm">{blockers.length > 0 ? t("accounting-open-blockers", { count: blockers.length }) : t("accounting-no-open-journals")}</p><Button variant="outline" onClick={() => view("journal", "", true)}>{t("accounting-view-journals")}</Button></div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"><p className="text-sm">{t("accounting-review-opening-help")}</p><Button variant="outline" onClick={() => view("opening")}>{t("accounting-opening-balances")}</Button><p className="w-full whitespace-pre-wrap text-sm text-destructive">{data.balancesError || data.openingError}</p></div>
              {selectedPeriod.status === PERIOD_OPEN ? <div className="space-y-2"><p className="text-sm text-muted-foreground">{t("accounting-close-step-confirm-help")}</p>{closeReason && <p className="whitespace-pre-wrap text-sm">{closeReason}</p>}{canManage && <Button disabled={busy || !!error || !!closeReason} onClick={() => setConfirmAction({ kind: "close", period: selectedPeriod })}>{t("accounting-review-close")}</Button>}</div>
                : <div className="space-y-2"><p className="text-sm">{t("accounting-period-closed")}</p>{canManage && <Button variant="outline" disabled={busy || !canReopenPeriod(periods, selectedPeriod, approval.approved)} onClick={() => setConfirmAction({ kind: "reopen", period: selectedPeriod })}>{t("accounting-reopen")}</Button>}{!canReopenPeriod(periods, selectedPeriod, approval.approved) && <p className="text-sm text-muted-foreground">{t(approval.approved ? "accounting-approved" : "accounting-reopen-latest-first")}</p>}</div>}
              {!canManage && <p className="text-sm text-muted-foreground">{t("accounting-manage-permission")}</p>}
            </>}
          </CardContent></Card>}
          <Card><CardHeader><CardTitle>{t("accounting-approval")}</CardTitle></CardHeader><CardContent className="space-y-3"><p className="text-sm">{approval.approved ? t("accounting-approved-detail", { user: approval.approved_by_user_id || "—", date: formatDateTime(approval.approved_at, language) }) : t("accounting-approval-help")}</p>{!approval.approved && !allPeriodsClosed && <p className="text-sm text-muted-foreground">{t("accounting-approve-disabled")}</p>}{canManage && !approval.approved && <Button variant="outline" disabled={busy || !allPeriodsClosed || !!error} onClick={() => setConfirmAction({ kind: "approve" })}>{t("accounting-approve")}</Button>}</CardContent></Card>
        </TabsContent>
      </Tabs>
    </>}
      <Dialog open={configureOpen} onOpenChange={(open) => !busy && setConfigureOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("accounting-configure-title")}</DialogTitle>
            <DialogDescription>
              {previousPeriodId ? t("accounting-configure-successor") : t("accounting-configure-root")}
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="text-sm text-destructive">{error}</p>
          )}
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label htmlFor="accounting-period-type">{t("accounting-period-type")}</Label>
              <Select value={periodType} onValueChange={setPeriodType}>
                <SelectTrigger id="accounting-period-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={String(PERIOD_MONTH)}>{t("accounting-type-month")}</SelectItem>
                  <SelectItem value={String(PERIOD_YEAR)}>{t("accounting-type-year")}</SelectItem>
                  <SelectItem value={String(PERIOD_PARTIAL)}>{t("accounting-type-partial")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>{t("accounting-previous")}</Label>
              <Select
                value={previousPeriodId || "__none"}
                disabled={periods.length > 0}
                onValueChange={selectPreviousPeriod}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">{t("accounting-no-predecessor")}</SelectItem>
                  {predecessorOptions.map((period) => (
                    <SelectItem key={period.id} value={period.id}>
                      {period.profile_name}
                      {" · "}
                      {period.period_start}
                      {" – "}
                      {period.period_end}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t("accounting-predecessor-help")}</p>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="accounting-period-start">{t("accounting-start")}</Label>
              <Input
                id="accounting-period-start"
                type="date"
                value={periodStart}
                onChange={(event) => setPeriodStart(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {t(Number(periodType) === PERIOD_PARTIAL ? "accounting-partial-start-help" : "accounting-start-help")}
              </p>
            </div>
            {Number(periodType) === PERIOD_PARTIAL && (
              <div className="grid gap-2">
                <Label htmlFor="accounting-period-end">{t("accounting-end")}</Label>
                <Input
                  id="accounting-period-end"
                  type="date"
                  value={periodEnd}
                  min={periodStart}
                  onChange={(event) => setPeriodEnd(event.target.value)}
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setConfigureOpen(false)}>
              {t("common-cancel")}
            </Button>
            <Button disabled={busy || !periodFormValid} onClick={() => void configurePeriod()}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {t("accounting-create-period")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmAction !== null} onOpenChange={(open) => !open && !busy && setConfirmAction(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirmationCopy(confirmAction, profile, t).title}</DialogTitle>
            <DialogDescription>{confirmationCopy(confirmAction, profile, t).description}</DialogDescription>
          </DialogHeader>
          {confirmAction?.kind === "close" && (
            <div className="max-h-80 space-y-3 overflow-auto text-sm">
              <p>{t("accounting-fx-close-explanation")}</p>
              {revaluationPreview === null && !error && <p>{t("accounting-fx-loading")}</p>}
              {revaluationPreview !== null && revaluationRows.length === 0 && <p>{t("accounting-fx-none")}</p>}
              {revaluationRows.map((row) => {
                const entry = revaluationEntries(row);
                return <div key={row.rule.account} className="rounded border p-3">
                  <p className="font-medium">{row.rule.account}: {row.quantity} {row.rule.currency}</p>
                  <p>{t("accounting-fx-book-value", { amount: row.previous_book_value, currency: row.book_currency })}</p>
                  <p>{t("accounting-fx-closing-value", { date: row.basis_date, amount: row.closing_value, currency: row.book_currency })}</p>
                  {row.rate_date && <p>{t("accounting-fx-rate", { source: row.rate_source, date: row.rate_date })}</p>}
                  {row.rate_evidence && <ConversionEvidence moduleId={row.rate_evidence.module_id} evidenceJson="" />}
                  {entry ? <>
                    <p>{t("accounting-debit")} {entry.debit}: {entry.amount} {row.book_currency}</p>
                    <p>{t("accounting-credit")} {entry.credit}: {entry.amount} {row.book_currency}</p>
                  </> : <p>{t("accounting-fx-no-adjustment")}</p>}
                </div>;
              })}
              {revaluationPreview && revaluationRows.some((row) => row.rate_evidence) && <details>
                <summary className="cursor-pointer font-medium">{t("conversion-provider-evidence")}</summary>
                <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words text-xs">{revaluationPreview}</pre>
              </details>}
              <Button variant="outline" disabled={busy} onClick={() => setPreviewAttempt((attempt) => attempt + 1)}>{t("accounting-fx-refresh")}</Button>
            </div>
          )}
          {confirmAction?.kind === "reopen" && <p className="text-sm">{t("accounting-fx-reopen-explanation")}</p>}
          {error && (
            <p role="alert" className="text-sm text-destructive">{error}</p>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setConfirmAction(null)}>
              {t("common-cancel")}
            </Button>
            <Button
              variant={confirmAction?.kind === "approve" ? "destructive" : "default"}
              disabled={busy || (confirmAction?.kind === "close" && revaluationPreview === null)}
              onClick={() => void performConfirmedAction()}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {confirmationCopy(confirmAction, profile, t).button}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
  </div>;
}

function NoPeriod({ canManage, onConfigure, t }: { canManage: boolean; onConfigure: () => void; t: (key: string) => string }) {
  return <div className="space-y-3 rounded-lg border border-dashed p-6"><p className="font-medium">{t("accounting-get-started")}</p><p className="text-sm text-muted-foreground">{t("accounting-setup-help")}</p>{canManage ? <Button onClick={onConfigure}>{t("accounting-create-period")}</Button> : <p className="text-sm">{t("accounting-setup-permission")}</p>}</div>;
}
function nextDate(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}
function confirmationCopy(action: ConfirmAction | null, profile: string, t: (key: string, args?: any) => string) {
  if (!action) return { title: "", description: "", button: "" };
  if (action.kind === "approve") return { title: t("accounting-approve-confirm-title"), description: t("accounting-approve-confirm", { profile }), button: t("accounting-approve") };
  return action.kind === "close" ? { title: t("accounting-close-confirm-title"), description: t("accounting-close-confirm", { start: action.period.period_start, end: action.period.period_end }), button: t("accounting-close") } : { title: t("accounting-reopen-confirm-title"), description: t("accounting-reopen-confirm", { start: action.period.period_start, end: action.period.period_end }), button: t("accounting-reopen") };
}
async function listAllJournals(profile: string): Promise<JournalSummary[]> {
  const journals: JournalSummary[] = [];
  const seenTokens = new Set<string>();
  let token = "";
  do {
    const response = await api.searchJournals(profile, "", 500, token);
    journals.push(...(response.journals ?? []));
    const next = response.next_page_token ?? "";
    if (!next || seenTokens.has(next)) break;
    seenTokens.add(next); token = next;
  } while (token);
  return journals;
}

function TrialTable({ report, locale, t, onAccount }: { onAccount: (account: string) => void; report: TrialBalance | null; locale: string; t: (key: string, args?: any) => string }) {
  if (!report || report.rows.length === 0) return <EmptyReport t={t} />;
  const fields = ["opening_debit", "opening_credit", "period_debit", "period_credit", "closing_debit", "closing_credit"] as const;
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("accounting-account")}</TableHead>
            <TableHead className="text-right">{t("accounting-opening-debit")}</TableHead>
            <TableHead className="text-right">{t("accounting-opening-credit")}</TableHead>
            <TableHead className="text-right">{t("accounting-period-debit")}</TableHead>
            <TableHead className="text-right">{t("accounting-period-credit")}</TableHead>
            <TableHead className="text-right">{t("accounting-closing-debit")}</TableHead>
            <TableHead className="text-right">{t("accounting-closing-credit")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {report.rows.map((row) => (
            <TableRow
              key={`${row.account}:${row.currency}`}
              className={row.is_summary ? "bg-muted/40 font-semibold" : undefined}
            >
              <TableCell
                className="whitespace-nowrap"
                style={{ paddingLeft: `${Math.max(1, row.depth) * 0.75}rem` }}
              >
                <Button variant="link" className="h-auto p-0" onClick={() => onAccount(row.account)}>{row.account}</Button>
              </TableCell>
              {fields.map((field) => (
                <TableCell key={field} className="text-right tabular-nums">
                  {amount(row[field], report.currency, locale)}
                </TableCell>
              ))}
            </TableRow>
          ))}
          {report.totals && (
            <TableRow className="border-t-2 bg-muted font-semibold">
              <TableCell>{t("common-total")}</TableCell>
              {fields.map((field) => (
                <TableCell key={field} className="text-right tabular-nums">
                  {amount(report.totals![field], report.currency, locale)}
                </TableCell>
              ))}
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

function BookBalanceTable({ rows, locale, t, onAccount }: { onAccount: (account: string) => void; rows: PeriodBalance[]; locale: string; t: (key: string, args?: any) => string }) {
  if (rows.length === 0) return <EmptyReport t={t} />;
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("accounting-account")}</TableHead>
            <TableHead className="text-right">{t("accounting-opening")}</TableHead>
            <TableHead className="text-right">{t("accounting-debit")}</TableHead>
            <TableHead className="text-right">{t("accounting-credit")}</TableHead>
            <TableHead className="text-right">{t("accounting-closing")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={`${row.account}:${row.currency}`}>
              <TableCell><Button variant="link" className="h-auto p-0" onClick={() => onAccount(row.account)}>{row.account}</Button></TableCell>
              <TableCell className="text-right tabular-nums">
                {amount(row.opening_balance, row.currency, locale)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {amount(row.period_debit, row.currency, locale)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {amount(row.period_credit, row.currency, locale)}
              </TableCell>
              <TableCell className="text-right tabular-nums font-medium">
                {amount(row.closing_balance, row.currency, locale)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function DenominationTable({ rows, locale, t, onAccount }: { onAccount: (account: string) => void; rows: PeriodDenominationBalance[]; locale: string; t: (key: string, args?: any) => string }) {
  if (rows.length === 0) return <EmptyReport t={t} />;
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("accounting-account")}</TableHead>
            <TableHead>{t("accounting-currency")}</TableHead>
            <TableHead className="text-right">{t("accounting-opening")}</TableHead>
            <TableHead className="text-right">{t("accounting-debit")}</TableHead>
            <TableHead className="text-right">{t("accounting-credit")}</TableHead>
            <TableHead className="text-right">{t("accounting-closing")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={`${row.account}:${row.denomination_currency}`}>
              <TableCell><Button variant="link" className="h-auto p-0" onClick={() => onAccount(row.account)}>{row.account}</Button></TableCell>
              <TableCell>{row.denomination_currency}</TableCell>
              <TableCell className="text-right tabular-nums">
                {amount(row.opening_quantity, "", locale)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {amount(row.period_debit_quantity, "", locale)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {amount(row.period_credit_quantity, "", locale)}
              </TableCell>
              <TableCell className="text-right tabular-nums font-medium">
                {amount(row.closing_quantity, "", locale)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function EmptyReport({ t }: { t: (key: string) => string }) { return <div className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">{t("accounting-no-report-data")}</div>; }
