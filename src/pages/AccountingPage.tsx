import { PageLayout, PageHeaderRow } from "@/components/layout/PageLayout";
import { Toolbar, ToolbarField } from "@/components/layout/Toolbar";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/components/layout/Disclosure";
import { formatTemporal, formatLocalDateTime } from "@/lib/temporal";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "@/api/tauri";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { ACCOUNTING_MODULE, FINANCIAL_REPORTS_MODULE, moduleScope } from "@/lib/modules";
import { ModuleNotice, moduleUnavailable } from "@/components/modules/ModuleNotice";
import { ConversionEvidence } from "@/components/modules/ConversionEvidence";
import { ProfileAccountingPeriod } from "@/components/accounting/ProfileAccountingPeriod";
import { SingleEntryWorkspace } from "@/components/accounting/SingleEntryWorkspace";
import { AccountingJournal } from "@/components/accounting/AccountingJournal";
import { FinancialReports } from "@/components/accounting/FinancialReports";
import { OpeningBalanceReview, type TransferReview } from "@/components/accounting/OpeningBalanceReview";
import { revaluationEntries, type Revaluation } from "@/lib/forms/revaluation";
import { translateError, useTranslation } from "@/i18n";
import { canClosePeriod, canReopenPeriod, PERIOD_CLOSED, PERIOD_MONTH, PERIOD_OPEN, PERIOD_PARTIAL, PERIOD_YEAR, type AccountingPeriod, type JournalSummary, type OpeningBalanceResponse, type PeriodBalance, type PeriodDenominationBalance, type ProfileApproval, type TrialBalance } from "@/lib/accounting";
import { loadAccountingPredecessors, accountingLocation, accountingPeriodEnd, accountingRangeLabel, accountingTables, accountingView, periodLabel, profilePeriod, type AccountingRecordContext, type AccountingSourceRecord, type AccountingTable, type AccountingView } from "@/lib/accountingWorkspace";
import { openAccountingRecords } from "@/lib/accountingNavigation";
import { canManage as canManageResource, canManageAccounting, canReadJournal, canReadSingleEntry, permitsTable, STRUCT_TABLE } from "@/lib/authz";
import { useAuth, useWorkspace } from "@/stores/app";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TabsContent } from "@/components/ui/tabs";
import { CheckCircle2, Loader2, LockKeyhole } from "lucide-react";
import { uiText } from "@/lib/uiText";
import { uiTable } from "@/lib/uiTable";
import { PageHeader } from "@/components/layout/PageHeader";
import { SectionSwitcher } from "@/components/layout/SectionSwitcher";
import { Placeholder } from "@/components/layout/Placeholder";
import { ConfirmDialog } from "@/components/layout/ConfirmDialog";
import { RefreshButton } from "@/components/layout/RefreshButton";
import { LoadingStatus } from "@/components/layout/LoadingStatus";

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
  return Number.isNaN(parsed.getTime()) ? value : formatLocalDateTime(value);
}
function amount(value: string, currency: string, _locale: string): string { return `${value || "0"}${currency ? ` ${currency}` : ""}`; }
function accountingError(cause: unknown): string {
  return translateError(cause);
}

export default function AccountingPage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const ws = useWorkspace();
  const [params] = useSearchParams();
  const readableProfiles = useMemo(() => ws.profiles.filter((candidate) => (canReadJournal(auth.permissions, candidate) || canReadSingleEntry(auth.permissions, candidate))), [auth.permissions, ws.profiles]);
  const requestedProfile = params.get("profile") || ws.selectedProfile;
  const profile = readableProfiles.includes(requestedProfile) ? requestedProfile : "";
  if (!profile) return <PageLayout><Alert><LockKeyhole className="h-4 w-4" /><AlertTitle>{t("accounting-no-access-title")}</AlertTitle><AlertDescription>{t("accounting-no-access-description")}</AlertDescription></Alert></PageLayout>;
  return <AccountingEngineWorkspace key={profile} profile={profile} readableProfiles={readableProfiles} />;
}

function AccountingEngineWorkspace({ profile, readableProfiles }: { profile: string; readableProfiles: string[] }) {
  const auth = useAuth();
  const { t } = useTranslation();
  const singleEntryAccess = canReadSingleEntry(auth.permissions, profile);
  const [engine, setEngine] = useState<"single" | "double" | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!singleEntryAccess) { setEngine("double"); return; }
    let cancelled = false;
    void api.getTableCatalog(profile).then(catalog => {
      if (!cancelled) setEngine((catalog.tables ?? []).some((table: { name: string; global: boolean }) => table.name === "single_entry_periods" && !table.global) ? "single" : "double");
    }).catch(cause => { if (!cancelled) setError(translateError(cause)); });
    return () => { cancelled = true; };
  }, [profile, singleEntryAccess]);
  if (error) return <PageLayout><ErrorAlert>{error}</ErrorAlert></PageLayout>;
  if (!engine) return <PageLayout><p>{t("single-entry-loading")}</p></PageLayout>;
  return engine === "single" ? <SingleEntryWorkspace profile={profile} profiles={readableProfiles} /> : <AccountingWorkspace profile={profile} readableProfiles={readableProfiles} />;
}

function AccountingWorkspace({ profile, readableProfiles }: { profile: string; readableProfiles: string[] }) {
  const { t, language } = useTranslation();
  const auth = useAuth();
  const ws = useWorkspace();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const activeTab = accountingView(params.get("view"));
  const accountFilter = params.get("account") ?? "";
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
  const periodState = profilePeriod(periods);
  const selectedPeriod = periodState.kind === "configured" ? periodState.period : undefined;
  const selectedPeriodId = selectedPeriod?.id ?? "";
  const loadSequence = useRef(0);
  const [configureOpen, setConfigureOpen] = useState(false);
  const [periodType, setPeriodType] = useState(String(PERIOD_YEAR));
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [previousPeriodId, setPreviousPeriodId] = useState("");
  const predecessorSequence = useRef(0);
  const [predecessorLoading, setPredecessorLoading] = useState(false);
  const [unavailablePredecessors, setUnavailablePredecessors] = useState<string[]>([]);
  useEffect(() => () => { predecessorSequence.current++; }, []);
  const [predecessorOptions, setPredecessorOptions] = useState<AccountingPeriod[]>([]);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [revaluationPreview, setRevaluationPreview] = useState<string | null>(null);
  const [revaluationRows, setRevaluationRows] = useState<Revaluation[]>([]);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);
  const periodEndPreview = accountingPeriodEnd(Number(periodType), periodStart, periodEnd);
  const periodFormValid = periodEndPreview !== null;

  function view(next: AccountingView, account = "", closing = false) {
    navigate(accountingLocation(profile, selectedPeriodId, next, account) + (closing ? "&closing=1" : ""));
  }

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
    if (confirmAction?.kind !== "close") { setPreviewLoading(false); return; }
    setPreviewLoading(true);
    setError("");
    void api.listPeriodBalances(confirmAction.period.id, true).then((result) => {
      if (cancelled) return;
      const rows: Revaluation[] = JSON.parse(result.revaluation_preview);
      if (!Array.isArray(rows)) throw new Error("Invalid revaluation preview");
      rows.forEach(revaluationEntries);
      setRevaluationRows(rows);
      setRevaluationPreview(result.revaluation_preview);
    }).catch((cause) => { if (!cancelled) setError(accountingError(cause)); }).finally(() => { if (!cancelled) setPreviewLoading(false); });
    return () => { cancelled = true; };
  }, [confirmAction, previewAttempt]);

  async function openConfigure() {
    const sequence = ++predecessorSequence.current;
    setPredecessorLoading(true);
    setUnavailablePredecessors([]);
    setPreviousPeriodId(selectedPeriod?.previous_period_id && selectedPeriod.previous_period_id !== "0" ? selectedPeriod.previous_period_id : "");
    setPredecessorOptions(data.previous ? [data.previous] : []);
    setPeriodStart(selectedPeriod?.period_start ?? "");
    setPeriodEnd(selectedPeriod?.period_type === PERIOD_PARTIAL ? selectedPeriod.period_end : "");
    setPeriodType(String(selectedPeriod?.period_type ?? PERIOD_YEAR));
    setError("");
    setConfigureOpen(true);
    const result = await loadAccountingPredecessors(profile, readableProfiles, (candidate) => api.listAccountingPeriods(candidate), data.previous);
    if (sequence !== predecessorSequence.current) return;
    setPredecessorOptions(result.periods);
    setUnavailablePredecessors(result.unavailable);
    setPredecessorLoading(false);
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
      setConfigureOpen(false); setNotice(t("accounting-period-created")); setRevision((value) => value + 1);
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
  const blockers = selectedPeriod ? journals.filter((journal) => !journal.closed && journal.period_start <= selectedPeriod.period_end) : [];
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
  const confirmation = confirmationCopy(confirmAction, profile, t);

  return <PageLayout>
    <PageHeaderRow>
      <PageHeader
        title={t("accounting-title")}
        description={t("accounting-workspace-help")}
      />
      <RefreshButton label={t("common-refresh")} loading={loading || busy} onRefresh={() => setRevision((value) => value + 1)} />
    </PageHeaderRow>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {notice && <FeedbackAlert tone="success" icon={false} descriptionClassName="flex items-center justify-between gap-2">{notice}<Button variant="ghost" size="xs" onClick={() => setNotice("")}>{t("common-dismiss")}</Button></FeedbackAlert>}
    {moduleBlocked ? <ModuleNotice state={modules} module={ACCOUNTING_MODULE} /> : loading ? <LoadingStatus className="p-8" label={t("accounting-loading")} /> : !profileLoaded ? <RefreshButton label={t("common-refresh")} loading={loading} onRefresh={() => setRevision((value) => value + 1)} /> : periodState.kind === "conflict" ? <ErrorAlert>{t("accounting-period-conflict")}</ErrorAlert> : <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted p-4">
        {selectedPeriod ? <ProfileAccountingPeriod period={selectedPeriod} approved={approval.approved} /> : <span className="font-medium">{t("accounting-no-periods")}</span>}
        {posting && <Button variant="outline" onClick={() => openRecords(posting.name, { kind: "catalog", returnProfile: profile, periodId: selectedPeriodId, view: activeTab })}>{t("accounting-open-postings-records")}</Button>}
      </div>
      <SectionSwitcher
        value={activeTab}
        onSwitch={(value) => view(accountingView(value))}
        label={t("accounting-title")}
        sections={[
          { value: "balances", label: t("accounting-balances") },
          { value: "reports", label: t("financial-title") },
          { value: "journal", label: t("accounting-journal-title") },
          { value: "opening", label: t("accounting-opening-balances") },
          { value: "periods", label: t("accounting-periods-closing") },
        ]}
      >
        <TabsContent value="balances" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-semibold">{t("accounting-balances")}</h2><p className={uiText.help}>{t("accounting-balances-help")}</p></div>{catalog && <Button variant="outline" onClick={() => openRecords(catalog.name, { kind: "catalog", returnProfile: profile, periodId: selectedPeriodId, view: "balances" })}>{t("accounting-open-catalog-records")}</Button>}</div>
          {selectedPeriod ? <>
            <Toolbar><ToolbarField><Label htmlFor="accounting-report">{t("accounting-report-view")}</Label><Select value={reportMode} onValueChange={(value) => { if (value === "trial" || value === "book" || value === "denomination") setReportMode(value); }}><SelectTrigger id="accounting-report"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="trial">{t("accounting-trial-balance")}</SelectItem><SelectItem value="book">{t("accounting-book-balances")}</SelectItem><SelectItem value="denomination">{t("accounting-denomination-balances")}</SelectItem></SelectContent></Select></ToolbarField><ToolbarField grow><Label htmlFor="accounting-account-search">{t("accounting-find-account")}</Label><Input id="accounting-account-search" value={accountQuery} onChange={(event) => setAccountQuery(event.target.value)} /></ToolbarField></Toolbar>
            <p className={uiText.help}>{t(selectedPeriod.status === PERIOD_CLOSED ? "accounting-snapshot-final" : "accounting-snapshot-preview")}</p>
            {reportLoading ? <LoadingStatus label={t("accounting-loading")} /> : reportMode === "trial" ? <><ModuleNotice state={modules} module={FINANCIAL_REPORTS_MODULE} />{data.trialError ? <ErrorAlert>{data.trialError}</ErrorAlert> : !reportModuleBlocked && <TrialTable report={filteredTrial} locale={language} t={t} onAccount={(account) => view("journal", account)} />}</>
              : data.balancesError ? <ErrorAlert>{data.balancesError}</ErrorAlert> : reportMode === "book" ? <BookBalanceTable rows={data.book.filter((row) => searchAccount(row.account))} locale={language} t={t} onAccount={(account) => view("journal", account)} /> : <DenominationTable rows={data.denominations.filter((row) => searchAccount(row.account))} locale={language} t={t} onAccount={(account) => view("journal", account)} />}
          </> : <NoPeriod canManage={canManage} onConfigure={() => void openConfigure()} t={t} />}
        </TabsContent>
        <TabsContent value="reports">
          <FinancialReports key={`${selectedPeriodId}:${revision}:${modules.revision}`} profile={profile} period={selectedPeriod} journals={journals} modules={modules}
            onCatalogue={catalog ? () => openRecords(catalog.name, { kind: "catalog", returnProfile: profile, periodId: selectedPeriodId, view: "reports" }) : undefined}
            onTrial={() => { setReportMode("trial"); view("balances"); }} onPeriods={() => view("periods")} onJournals={() => view("journal")}
            onSettings={() => { ws.setSelectedProfile(profile); navigate("/profile-settings", { state: { tab: "modules" } }); }} />
        </TabsContent>
        <TabsContent value="journal"><AccountingJournal key={selectedPeriodId} profile={profile} period={selectedPeriod} journals={journals} initialJournalId={params.get("journal") ?? undefined} account={accountFilter} closing={params.get("closing") === "1"} onClearAccount={() => view("journal")} onOpenRecords={openJournalRecords} /></TabsContent>
        <TabsContent value="opening" className="space-y-3">
          {!selectedPeriod ? <NoPeriod canManage={canManage} onConfigure={() => void openConfigure()} t={t} /> : reportLoading ? <LoadingStatus label={t("accounting-loading")} /> : <>
            {data.openingError && <ErrorAlert>{data.openingError}</ErrorAlert>}{data.balancesError && <ErrorAlert>{data.balancesError}</ErrorAlert>}{data.previousError && <ErrorAlert>{data.previousError}</ErrorAlert>}
            <OpeningBalanceReview period={selectedPeriod} previous={data.previous} opening={data.opening} balances={data.book} transfers={data.transfers} canOpenAssignments={!!catalog}
              onAssignments={(sourceAccount) => { if (catalog) openRecords(catalog.name, { kind: "assignments", returnProfile: profile, periodId: selectedPeriodId, view: "opening", sourceAccount }); }}
              onTransfer={(table, id) => openRecords(table.name, { kind: "transfer", returnProfile: profile, periodId: selectedPeriodId, view: "opening" }, id ?? data.transfers.find((transfer) => transfer.table.name === table.name)?.rows[0]?.id)}
              onSetup={canManageResource(auth.permissions, STRUCT_TABLE) ? () => { ws.setSelectedProfile(profile); navigate("/create-table"); } : undefined} />
          </>}
        </TabsContent>
        <TabsContent value="periods" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">{t("accounting-periods-closing")}</h2><p className={uiText.help}>{t("accounting-period-management-help")}</p></div>{canManage && !approval.approved && (!selectedPeriod || (selectedPeriod.status === PERIOD_OPEN && journals.length === 0)) && <Button variant="outline" disabled={busy} onClick={() => void openConfigure()}>{t(selectedPeriod ? "accounting-edit-profile-dates" : "accounting-create-period")}</Button>}</div>
          {!selectedPeriod && <NoPeriod canManage={canManage} onConfigure={() => void openConfigure()} t={t} />}
          {selectedPeriod && <p className={uiText.help}>{t("accounting-dates-protection")}</p>}
          {selectedPeriod && <Card><CardHeader><CardTitle>{selectedPeriod.profile_name}</CardTitle><CardDescription>{t("accounting-close-workflow-help")}</CardDescription></CardHeader><CardContent className="space-y-4">
            {reportLoading ? <LoadingStatus label={t("accounting-loading")} /> : <>
              {data.previous && <p className="text-sm">{t("accounting-previous")}: {periodLabel(data.previous)} · {t(data.previous.status === PERIOD_CLOSED ? "accounting-closed" : "accounting-open")}</p>}
              {data.previousError && <ErrorAlert>{data.previousError}</ErrorAlert>}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"><p className="text-sm">{blockers.length > 0 ? t("accounting-open-blockers", { count: blockers.length }) : t("accounting-no-open-journals")}</p><Button variant="outline" onClick={() => view("journal", "", true)}>{t("accounting-view-journals")}</Button></div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"><p className="text-sm">{t("accounting-review-opening-help")}</p><Button variant="outline" onClick={() => view("opening")}>{t("accounting-opening-balances")}</Button><p className="w-full whitespace-pre-wrap text-sm text-destructive">{data.balancesError || data.openingError}</p></div>
              {selectedPeriod.status === PERIOD_OPEN ? <div className="space-y-2"><p className={uiText.help}>{t("accounting-close-step-confirm-help")}</p>{closeReason && <p className="whitespace-pre-wrap text-sm">{closeReason}</p>}{canManage && <Button disabled={busy || !!error || !!closeReason} onClick={() => setConfirmAction({ kind: "close", period: selectedPeriod })}>{t("accounting-review-close")}</Button>}</div>
                : <div className="space-y-2"><p className="text-sm">{t("accounting-period-closed")}</p>{canManage && <Button variant="outline" disabled={busy || !canReopenPeriod(periods, selectedPeriod, approval.approved)} onClick={() => setConfirmAction({ kind: "reopen", period: selectedPeriod })}>{t("accounting-reopen")}</Button>}{!canReopenPeriod(periods, selectedPeriod, approval.approved) && <p className={uiText.help}>{t(approval.approved ? "accounting-approved" : "accounting-reopen-latest-first")}</p>}</div>}
              {!canManage && <p className={uiText.help}>{t("accounting-manage-permission")}</p>}
            </>}
          </CardContent></Card>}
          <Card><CardHeader><CardTitle>{t("accounting-approval")}</CardTitle></CardHeader><CardContent className="space-y-3"><p className="text-sm">{approval.approved ? t("accounting-approved-detail", { user: approval.approved_by_user_id || "—", date: formatDateTime(approval.approved_at, language) }) : t("accounting-approval-help")}</p>{!approval.approved && !allPeriodsClosed && <p className={uiText.help}>{t("accounting-approve-disabled")}</p>}{canManage && !approval.approved && <Button variant="outline" disabled={busy || !allPeriodsClosed || !!error} onClick={() => setConfirmAction({ kind: "approve" })}>{t("accounting-approve")}</Button>}</CardContent></Card>
        </TabsContent>
      </SectionSwitcher>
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
                  <SelectItem value={String(PERIOD_YEAR)}>{t("accounting-type-year")}</SelectItem>
                  <SelectItem value={String(PERIOD_MONTH)}>{t("accounting-type-month")}</SelectItem>
                  <SelectItem value={String(PERIOD_PARTIAL)}>{t("accounting-type-partial")}</SelectItem>
                </SelectContent>
              </Select>
              {Number(periodType) === PERIOD_YEAR && <p className={uiText.hint}>{t("accounting-year-length-help")}</p>}
            </div>
            <div className="grid gap-2">
              <Label>{t("accounting-previous")}</Label>
              <Select
                value={previousPeriodId || "__none"}
                disabled={busy || predecessorLoading}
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
                      {formatTemporal(period.period_start)}
                      {" – "}
                      {formatTemporal(period.period_end)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className={uiText.hint}>{t("accounting-predecessor-help")}</p>
              {predecessorLoading && <p role="status" className={uiText.hint}>{t("accounting-predecessor-loading")}</p>}
              {unavailablePredecessors.length > 0 && <p role="status" className={uiText.hint}>{t("accounting-predecessor-unavailable", { profiles: unavailablePredecessors.join(", ") })}</p>}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="accounting-period-start">{t("accounting-start")}</Label>
              <DatePicker
                id="accounting-period-start"
                label={t("accounting-start")}
                disabled={busy}
                value={periodStart}
                onValueChange={setPeriodStart}
              />
              <p className={uiText.hint}>
                {t(Number(periodType) === PERIOD_PARTIAL ? "accounting-partial-start-help" : "accounting-start-help")}
              </p>
            </div>
            {Number(periodType) !== PERIOD_PARTIAL && <div className="grid gap-2"><Label htmlFor="accounting-derived-end">{t("accounting-end")}</Label><Input id="accounting-derived-end" type="date" value={periodEndPreview ?? ""} readOnly /><p className={uiText.hint}>{t("accounting-derived-end-help")}</p></div>}
            {Number(periodType) === PERIOD_PARTIAL && (
              <div className="grid gap-2">
                <Label htmlFor="accounting-period-end">{t("accounting-end")}</Label>
                <DatePicker
                  id="accounting-period-end"
                  label={t("accounting-end")}
                  disabled={busy}
                  value={periodEnd}
                  min={periodStart}
                  onValueChange={setPeriodEnd}
                />
              </div>
            )}
            {periodEndPreview && <div className="rounded-md border bg-muted p-3 text-sm" aria-live="polite"><p className="font-medium">{profile}</p><p>{accountingRangeLabel(periodStart, periodEndPreview, language)}</p></div>}
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setConfigureOpen(false)}>
              {t("common-cancel")}
            </Button>
            <Button disabled={busy || !periodFormValid} onClick={() => void configurePeriod()}>
              {busy && <Loader2 className="animate-spin" />}
              {t("common-save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmAction !== null}
        onOpenChange={(open) => { if (!open && !busy) setConfirmAction(null); }}
        title={confirmation.title}
        description={confirmation.description}
        confirmLabel={confirmation.button}
        destructive={confirmAction?.kind === "approve"}
        busy={busy}
        disabled={confirmAction?.kind === "close" && revaluationPreview === null}
        onConfirm={() => void performConfirmedAction()}
      >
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
                  <p>{t("accounting-fx-closing-value", { date: formatTemporal(row.basis_date), amount: row.closing_value, currency: row.book_currency })}</p>
                  {row.rate_date && <p>{t("accounting-fx-rate", { source: row.rate_source, date: formatTemporal(row.rate_date) })}</p>}
                  {row.rate_evidence && <ConversionEvidence moduleId={row.rate_evidence.module_id} evidenceJson="" />}
                  {entry ? <>
                    <p>{t("accounting-debit")} {entry.debit}: {entry.amount} {row.book_currency}</p>
                    <p>{t("accounting-credit")} {entry.credit}: {entry.amount} {row.book_currency}</p>
                  </> : <p>{t("accounting-fx-no-adjustment")}</p>}
                </div>;
              })}
              {revaluationPreview && revaluationRows.some((row) => row.rate_evidence) && <Disclosure>
                <DisclosureTrigger className="cursor-pointer font-medium">{t("conversion-provider-evidence")}</DisclosureTrigger><DisclosureContent>
                <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words text-xs">{revaluationPreview}</pre>
              </DisclosureContent></Disclosure>}
              <RefreshButton label={t("accounting-fx-refresh")} loading={previewLoading || busy} onRefresh={() => setPreviewAttempt((attempt) => attempt + 1)} />
            </div>
          )}
          {confirmAction?.kind === "reopen" && <p className="text-sm">{t("accounting-fx-reopen-explanation")}</p>}
          {error && (
            <p role="alert" className="text-sm text-destructive">{error}</p>
          )}
      </ConfirmDialog>
  </PageLayout>;
}

function NoPeriod({ canManage, onConfigure, t }: { canManage: boolean; onConfigure: () => void; t: (key: string) => string }) {
  return <div className="space-y-3 rounded-lg border border-dashed p-6"><p className="font-medium">{t("accounting-get-started")}</p><p className={uiText.help}>{t("accounting-setup-help")}</p>{canManage ? <Button onClick={onConfigure}>{t("accounting-create-period")}</Button> : <p className="text-sm">{t("accounting-setup-permission")}</p>}</div>;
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
  return action.kind === "close" ? { title: t("accounting-close-confirm-title"), description: t("accounting-close-confirm", { start: formatTemporal(action.period.period_start), end: formatTemporal(action.period.period_end) }), button: t("accounting-close") } : { title: t("accounting-reopen-confirm-title"), description: t("accounting-reopen-confirm", { start: formatTemporal(action.period.period_start), end: formatTemporal(action.period.period_end) }), button: t("accounting-reopen") };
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
              className={row.is_summary ? "bg-muted font-semibold" : undefined}
            >
              <TableCell
                className="whitespace-nowrap"
                style={{ paddingLeft: `${Math.max(1, row.depth) * 0.75}rem` }}
              >
                <Button variant="link" className="h-auto p-0" onClick={() => onAccount(row.account)}>{row.account}</Button>
              </TableCell>
              {fields.map((field) => (
                <TableCell key={field} className={uiTable.numericCell}>
                  {amount(row[field], report.currency, locale)}
                </TableCell>
              ))}
            </TableRow>
          ))}
          {report.totals && (
            <TableRow className="border-t-2 bg-muted font-semibold">
              <TableCell>{t("common-total")}</TableCell>
              {fields.map((field) => (
                <TableCell key={field} className={uiTable.numericCell}>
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
              <TableCell className={uiTable.numericCell}>
                {amount(row.opening_balance, row.currency, locale)}
              </TableCell>
              <TableCell className={uiTable.numericCell}>
                {amount(row.period_debit, row.currency, locale)}
              </TableCell>
              <TableCell className={uiTable.numericCell}>
                {amount(row.period_credit, row.currency, locale)}
              </TableCell>
              <TableCell className={`${uiTable.numericCell} font-medium`}>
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
              <TableCell className={uiTable.numericCell}>
                {amount(row.opening_quantity, "", locale)}
              </TableCell>
              <TableCell className={uiTable.numericCell}>
                {amount(row.period_debit_quantity, "", locale)}
              </TableCell>
              <TableCell className={uiTable.numericCell}>
                {amount(row.period_credit_quantity, "", locale)}
              </TableCell>
              <TableCell className={`${uiTable.numericCell} font-medium`}>
                {amount(row.closing_quantity, "", locale)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function EmptyReport({ t }: { t: (key: string) => string }) { return <Placeholder bordered>{t("accounting-no-report-data")}</Placeholder>; }
