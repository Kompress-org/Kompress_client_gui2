import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { ACCOUNTING_MODULE, FINANCIAL_REPORTS_MODULE, ModuleDataPermission, moduleScope } from "@/lib/modules";
import { ModuleNotice, moduleUnavailable } from "@/components/modules/ModuleNotice";
import { ConversionEvidence } from "@/components/modules/ConversionEvidence";
import { revaluationEntries, type Revaluation } from "@/lib/forms/revaluation";
import { translateError, useTranslation } from "@/i18n";
import { accountingTransferTableNames, canClosePeriod, canReopenPeriod, newestPeriod, OPENING_FINAL, PERIOD_CLOSED, PERIOD_MONTH, PERIOD_OPEN, PERIOD_PARTIAL, PERIOD_YEAR, validPeriodInput, type AccountingPeriod, type AccountingStatus, type AccountingTransferResult, type AccountingTransferTable, type JournalSummary, type OpeningBalanceResponse, type PeriodBalance, type PeriodDenominationBalance, type ProfileApproval, type TrialBalance, type UnbalancedJournal } from "@/lib/accounting";
import { canManage as canManageResource, canManageAccounting, canReadJournal, permissionsPermit, permitsTable, STRUCT_TABLE } from "@/lib/authz";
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
import { AlertTriangle, BookOpenCheck, CheckCircle2, CircleDollarSign, Loader2, LockKeyhole, RefreshCw } from "lucide-react";

type ConfirmAction = { kind: "close"; period: AccountingPeriod } | { kind: "reopen"; period: AccountingPeriod } | { kind: "approve" } | { kind: "unmap"; targetAccount: string } | { kind: "generate"; profile: string; table: string; sourcePeriodId: string; targetPeriodId: string };
type ReportMode = "trial" | "book" | "denomination";
type TransferPreview = { id: string; data: Record<string, unknown> };

const emptyApproval: ProfileApproval = { profile_name: "", approved: false, approved_at: "", approved_by_user_id: "" };
const emptyStatus: AccountingStatus = { all_journals_balanced: true, journal_count: 0, balanced_journal_count: 0, unbalanced_journal_count: 0, calculated_at: "" };
const emptyOpening: OpeningBalanceResponse = { mappings: [], unmapped_source_balances: [], unmapped_source_denomination_balances: [] };

function formatDateTime(value: string, locale: string): string {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(parsed);
}

function amount(value: string, currency: string, locale: string): string {
  void locale;
  return `${value || "0"}${currency ? ` ${currency}` : ""}`;
}

function accountingError(cause: unknown): string {
  const summary = translateError(cause);
  if (typeof cause !== "string") return summary;
  try {
    const parsed = JSON.parse(cause) as { kind?: unknown; message?: unknown };
    return parsed.kind === "grpc" && typeof parsed.message === "string" && parsed.message.trim()
      ? `${summary} ${parsed.message.trim()}`
      : summary;
  } catch {
    return summary;
  }
}

export default function AccountingPage() {
  const { t, language } = useTranslation();
  const auth = useAuth();
  const ws = useWorkspace();
  const navigate = useNavigate();
  const readableProfiles = useMemo(() => ws.profiles.filter((candidate) => canReadJournal(auth.permissions, candidate)), [auth.permissions, ws.profiles]);
  const canManage = canManageAccounting(auth.permissions);
  const [profile, setProfileRaw] = useState(() => {
    const preferred = ws.selectedProfile || ws.selectedProfileForTable;
    return preferred && canReadJournal(auth.permissions, preferred) ? preferred : "";
  });
  const [periods, setPeriods] = useState<AccountingPeriod[]>([]);
  const modules = useModuleConfiguration(moduleScope(profile));
  const moduleBlocked = moduleUnavailable(modules, ACCOUNTING_MODULE);
  const reportModuleBlocked = moduleUnavailable(modules, FINANCIAL_REPORTS_MODULE);
  const reportAccessPending = !!modules.configuration && !modules.configuration.data_access_requests.some((request) =>
    request.requesting_module === FINANCIAL_REPORTS_MODULE && request.permission === ModuleDataPermission.AccountingPeriodBalances && request.granted);
  const [approval, setApproval] = useState<ProfileApproval>(emptyApproval);
  const [status, setStatus] = useState<AccountingStatus>(emptyStatus);
  const [unbalanced, setUnbalanced] = useState<UnbalancedJournal[]>([]);
  const [journals, setJournals] = useState<JournalSummary[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState("");
  const [trialBalance, setTrialBalance] = useState<TrialBalance | null>(null);
  const [trialError, setTrialError] = useState("");
  const [bookBalances, setBookBalances] = useState<PeriodBalance[]>([]);
  const [denominationBalances, setDenominationBalances] = useState<PeriodDenominationBalance[]>([]);
  const [opening, setOpening] = useState<OpeningBalanceResponse>(emptyOpening);
  const [transferTables, setTransferTables] = useState<AccountingTransferTable[]>([]);
  const [selectedTransferTable, setSelectedTransferTable] = useState("");
  const [transferRows, setTransferRows] = useState<TransferPreview[]>([]);
  const [transferRowCount, setTransferRowCount] = useState(0);
  const [transferLoading, setTransferLoading] = useState(false);
  const [transferResult, setTransferResult] = useState<AccountingTransferResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [configureOpen, setConfigureOpen] = useState(false);
  const [periodType, setPeriodType] = useState(String(PERIOD_MONTH));
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [previousPeriodId, setPreviousPeriodId] = useState("");
  const [predecessorOptions, setPredecessorOptions] = useState<AccountingPeriod[]>([]);
  const [mappingOpen, setMappingOpen] = useState(false);
  const [sourceAccount, setSourceAccount] = useState("");
  const [targetAccount, setTargetAccount] = useState("");
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [revaluationPreview, setRevaluationPreview] = useState<string | null>(null);
  const [revaluationRows, setRevaluationRows] = useState<Revaluation[]>([]);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setRevaluationPreview(null);
    setRevaluationRows([]);
    if (confirmAction?.kind !== "close" || moduleBlocked) return;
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
  }, [confirmAction, previewAttempt, moduleBlocked]);
  const [reportMode, setReportMode] = useState<ReportMode>("trial");
  const [activeTab, setActiveTab] = useState("periods");
  const loadSequence = useRef(0);
  const reportSequence = useRef(0);
  const transferSequence = useRef(0);

  const selectedPeriod = periods.find((candidate) => candidate.id === selectedPeriodId);
  const allPeriodsClosed = periods.length > 0 && periods.every((period) => period.status === PERIOD_CLOSED);
  const periodFormValid = validPeriodInput(Number(periodType), periodStart, periodEnd);

  function setProfile(next: string) {
    setProfileRaw(next);
    ws.setSelectedProfile(next);
    setSelectedPeriodId("");
    setTrialBalance(null);
    setTrialError("");
    setBookBalances([]);
    setDenominationBalances([]);
    setOpening(emptyOpening);
  }

  async function loadProfile(target: string, keepPeriod = ""): Promise<boolean> {
    const sequence = ++loadSequence.current;
    if (!target || moduleBlocked) {
      setPeriods([]);
      setSelectedPeriodId("");
      setApproval(emptyApproval);
      setStatus(emptyStatus);
      setUnbalanced([]);
      setJournals([]);
      setTransferTables([]);
      setSelectedTransferTable("");
      setLoading(false);
      return false;
    }
    setLoading(true);
    setError("");
    try {
      const [periodResponse, nextApproval, nextStatus, unbalancedResponse, journalResponse, details] = await Promise.all([
        api.listAccountingPeriods(target),
        api.getProfileApproval(target),
        api.getAccountingStatus(target),
        listAllUnbalancedJournals(target),
        listAllJournals(target),
        api.getProfileDetails(target).catch(() => null),
      ]);
      if (sequence !== loadSequence.current) return false;
      const nextPeriods = periodResponse.periods ?? [];
      setPeriods(nextPeriods);
      setApproval(nextApproval);
      setStatus(nextStatus);
      setUnbalanced(unbalancedResponse);
      setJournals(journalResponse);
      const nextTransferTables = accountingTransferTableNames(details, target).map((name) => ({
        name,
        profile: target,
        canRead: permitsTable(auth.permissions, target, name, "read"),
        canUpdate: permitsTable(auth.permissions, target, name, "update"),
      }));
      setTransferTables(nextTransferTables);
      setSelectedTransferTable((current) => nextTransferTables.some((table) => table.name === current) ? current : nextTransferTables[0]?.name ?? "");
      const nextSelected = nextPeriods.some((period) => period.id === keepPeriod)
        ? keepPeriod
        : newestPeriod(nextPeriods)?.id ?? "";
      setSelectedPeriodId(nextSelected);
      return true;
    } catch (cause) {
      if (sequence === loadSequence.current) setError(accountingError(cause));
      return false;
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  }

  async function loadPeriod(periodId: string) {
    const sequence = ++reportSequence.current;
    if (!periodId || moduleBlocked) {
      setTrialBalance(null);
      setTrialError("");
      setBookBalances([]);
      setDenominationBalances([]);
      setOpening(emptyOpening);
      return;
    }
    setReportLoading(true);
    setTrialBalance(null);
    setTrialError("");
    setError("");
    try {
      const [trial, balances, openings] = await Promise.all([
        reportModuleBlocked || reportAccessPending ? Promise.resolve(null) : api.getTrialBalance(periodId).catch((cause) => {
          if (sequence === reportSequence.current) setTrialError(accountingError(cause));
          return null;
        }),
        api.listPeriodBalances(periodId),
        api.listOpeningBalanceAccounts(periodId),
      ]);
      if (sequence !== reportSequence.current) return;
      setTrialBalance(trial);
      setBookBalances(balances.balances ?? []);
      setDenominationBalances(balances.denomination_balances ?? []);
      setOpening(openings);
    } catch (cause) {
      if (sequence !== reportSequence.current) return;
      setTrialBalance(null);
      setBookBalances([]);
      setDenominationBalances([]);
      setOpening(emptyOpening);
      setError(accountingError(cause));
    } finally {
      if (sequence === reportSequence.current) setReportLoading(false);
    }
  }

  useEffect(() => {
    if (profile && readableProfiles.includes(profile)) return;
    const preferred = [ws.selectedProfile, ws.selectedProfileForTable].find((candidate) => readableProfiles.includes(candidate));
    setProfileRaw(preferred ?? readableProfiles[0] ?? "");
  }, [profile, readableProfiles, ws.selectedProfile, ws.selectedProfileForTable]);
  useEffect(() => { void loadProfile(profile); }, [profile, moduleBlocked, modules.revision]);
  useEffect(() => { void loadPeriod(selectedPeriodId); }, [selectedPeriodId, moduleBlocked, reportModuleBlocked, reportAccessPending, modules.revision]);
  useEffect(() => {
    setTransferResult(null);
    void loadTransferRows(profile, selectedTransferTable, selectedPeriodId);
  }, [profile, selectedTransferTable, selectedPeriodId, transferTables, moduleBlocked]);

  async function loadTransferRows(targetProfile: string, table: string, targetPeriodId: string) {
    const sequence = ++transferSequence.current;
    const readable = transferTables.find((candidate) => candidate.name === table)?.canRead;
    if (!targetProfile || !table || !targetPeriodId || !readable || moduleBlocked) {
      setTransferRows([]);
      setTransferRowCount(0);
      setTransferLoading(false);
      return;
    }
    setTransferLoading(true);
    try {
      const response = await api.searchTableByColumn(targetProfile, table, "target_period_id", targetPeriodId, 100);
      if (sequence !== transferSequence.current) return;
      setTransferRowCount(response.total_count ?? 0);
      setTransferRows((response.hits ?? []).flatMap((hit) => {
        try {
          const data = JSON.parse(String(hit.content_json ?? "{}"));
          return data && typeof data === "object" ? [{ id: String(hit.id), data: data as Record<string, unknown> }] : [];
        } catch {
          return [];
        }
      }));
    } catch (cause) {
      if (sequence !== transferSequence.current) return;
      setTransferRows([]);
      setTransferRowCount(0);
      setError(accountingError(cause));
    } finally {
      if (sequence === transferSequence.current) setTransferLoading(false);
    }
  }

  function openTransferTable() {
    if (!selectedTransferTable) return;
    ws.setSelectedTable(selectedTransferTable, profile);
    if (transferRows[0]) ws.openExactRecord(profile, selectedTransferTable, transferRows[0].id);
    navigate("/record");
  }

  async function openConfigure() {
    const previous = newestPeriod(periods);
    setPreviousPeriodId(previous?.id ?? "");
    setPredecessorOptions(previous ? [previous] : []);
    setPeriodStart(previous ? nextDate(previous.period_end) : "");
    setPeriodEnd("");
    setPeriodType(String(PERIOD_MONTH));
    setConfigureOpen(true);
    if (previous) return;
    try {
      const responses = await Promise.all(readableProfiles.filter((candidate) => candidate !== profile).map((candidate) => api.listAccountingPeriods(candidate)));
      const candidates = responses.flatMap((response) => response.periods ?? []);
      const referenced = new Set(candidates.map((period) => period.previous_period_id).filter((id) => id && id !== "0"));
      setPredecessorOptions(candidates.filter((period) => !referenced.has(period.id)).sort((a, b) => b.period_end.localeCompare(a.period_end)));
    } catch (cause) {
      setError(accountingError(cause));
    }
  }

  async function configurePeriod() {
    if (!profile || !periodFormValid) return;
    setBusy(true);
    setError("");
    try {
      const created = await api.configureAccountingPeriod(profile, periodStart, previousPeriodId || null, Number(periodType), periodEnd);
      setConfigureOpen(false);
      setNotice(t("accounting-period-created"));
      await loadProfile(profile, created.id);
    } catch (cause) {
      setError(accountingError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function performConfirmedAction() {
    if (!confirmAction) return;
    if (confirmAction.kind === "unmap" && !selectedPeriod) {
      setConfirmAction(null);
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (confirmAction.kind === "close") {
        if (revaluationPreview === null) return;
        await api.closeAccountingPeriod(confirmAction.period.id, revaluationPreview);
        setNotice(t("accounting-period-closed"));
      } else if (confirmAction.kind === "reopen") {
        await api.reopenAccountingPeriod(confirmAction.period.id);
        setNotice(t("accounting-period-reopened"));
      } else if (confirmAction.kind === "approve") {
        await api.approveProfile(profile);
        setNotice(t("accounting-profile-approved"));
      } else if (confirmAction.kind === "unmap") {
        await api.unmapOpeningBalanceAccount(selectedPeriod!.id, confirmAction.targetAccount);
        setNotice(t("accounting-mapping-removed"));
      } else {
        const result = await api.generateAccountingTransfer(confirmAction.profile, confirmAction.table, confirmAction.sourcePeriodId, confirmAction.targetPeriodId);
        setTransferResult(result);
        setNotice(t("accounting-transfer-generated", { count: result.generated_row_count }));
        setConfirmAction(null);
        await loadTransferRows(confirmAction.profile, confirmAction.table, confirmAction.targetPeriodId);
        await loadPeriod(confirmAction.targetPeriodId);
        return;
      }
      const retain = confirmAction.kind === "close" || confirmAction.kind === "reopen" ? confirmAction.period.id : selectedPeriodId;
      setConfirmAction(null);
      const loaded = await loadProfile(profile, retain);
      if (loaded && retain) await loadPeriod(retain);
    } catch (cause) {
      setError(accountingError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function createMapping() {
    if (!selectedPeriod || !sourceAccount.trim() || !targetAccount.trim()) return;
    setBusy(true);
    setError("");
    try {
      await api.mapOpeningBalanceAccount(selectedPeriod.id, sourceAccount.trim(), targetAccount.trim());
      setMappingOpen(false);
      setSourceAccount("");
      setTargetAccount("");
      setOpening(await api.listOpeningBalanceAccounts(selectedPeriod.id));
      setNotice(t("accounting-mapping-saved"));
    } catch (cause) {
      setError(accountingError(cause));
    } finally {
      setBusy(false);
    }
  }

  function refreshAccounting() {
    void loadProfile(profile, selectedPeriodId).then((loaded) => {
      if (loaded && selectedPeriodId) return loadPeriod(selectedPeriodId);
    });
  }

  function selectPreviousPeriod(value: string) {
    const id = value === "__none" ? "" : value;
    setPreviousPeriodId(id);
    const selected = predecessorOptions.find((period) => period.id === id);
    if (selected) setPeriodStart(nextDate(selected.period_end));
  }

  function confirmTransferGeneration() {
    if (!selectedPeriod) return;
    setConfirmAction({
      kind: "generate",
      profile,
      table: selectedTransferTable,
      sourcePeriodId: selectedPeriod.previous_period_id,
      targetPeriodId: selectedPeriod.id,
    });
  }

  function removeMapping(target: string) { setConfirmAction({ kind: "unmap", targetAccount: target }); }

  if (readableProfiles.length === 0) {
    return (
      <Alert>
        <LockKeyhole className="h-4 w-4" />
        <AlertTitle>{t("accounting-no-access-title")}</AlertTitle>
        <AlertDescription>{t("accounting-no-access-description")}</AlertDescription>
      </Alert>
    );
  }

  if (moduleBlocked) return <div className="space-y-4">
    <h1 className="text-2xl font-semibold tracking-tight">{t("accounting-title")}</h1>
    <Select value={profile} onValueChange={setProfile}>
      <SelectTrigger className="w-full sm:w-56" aria-label={t("accounting-profile")}><SelectValue placeholder={t("accounting-select-profile")} /></SelectTrigger>
      <SelectContent>{readableProfiles.map((candidate) => <SelectItem key={candidate} value={candidate}>{candidate}</SelectItem>)}</SelectContent>
    </Select>
    <ModuleNotice state={modules} module={ACCOUNTING_MODULE} />
  </div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("accounting-title")}</h1>
          <p className="text-sm text-muted-foreground">{t("accounting-description")}</p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <Select value={profile} onValueChange={setProfile}>
            <SelectTrigger className="w-full sm:w-56" aria-label={t("accounting-profile")}>
              <SelectValue placeholder={t("accounting-select-profile")} />
            </SelectTrigger>
            <SelectContent>
              {readableProfiles.map((candidate) => (
                <SelectItem key={candidate} value={candidate}>{candidate}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="icon"
            disabled={loading}
            aria-label={t("common-refresh")}
            onClick={refreshAccounting}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive" inline>
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>{t("msg-error")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {notice && (
        <Alert>
          <CheckCircle2 className="h-4 w-4" />
          <AlertDescription className="flex items-center justify-between gap-2">
            <span>{notice}</span>
            <Button variant="ghost" size="xs" onClick={() => setNotice("")}>{t("common-dismiss")}</Button>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-3 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{t("accounting-approval")}</CardDescription>
            <CardTitle className="flex items-center gap-2 text-lg">
              {approval.approved ? (
                <>
                  <LockKeyhole className="h-4 w-4" />
                  {t("accounting-approved")}
                </>
              ) : t("accounting-draft")}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {approval.approved
              ? t(
                "accounting-approved-detail",
                {
                  user: approval.approved_by_user_id || "—",
                  date: formatDateTime(approval.approved_at, language)
                }
              )
              : t("accounting-draft-detail")}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{t("accounting-journal-readiness")}</CardDescription>
            <CardTitle className="flex items-center gap-2 text-lg">
              <BookOpenCheck className="h-4 w-4" />
              {status.all_journals_balanced
                ? t("accounting-journals-balanced")
                : t("accounting-journals-unbalanced", { count: status.unbalanced_journal_count })}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {t("accounting-journal-counts", { balanced: status.balanced_journal_count, total: status.journal_count })}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{t("accounting-periods")}</CardDescription>
            <CardTitle className="flex items-center gap-2 text-lg">
              <CircleDollarSign className="h-4 w-4" />
              {t("accounting-period-count", { count: periods.length })}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {periods.length ? `${periods[0].period_start} – ${newestPeriod(periods)?.period_end}` : t("accounting-no-periods")}
          </CardContent>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-5 sm:w-auto">
          <TabsTrigger value="periods">{t("accounting-periods")}</TabsTrigger>
          <TabsTrigger value="readiness">{t("accounting-readiness")}</TabsTrigger>
          <TabsTrigger value="trial">{t("accounting-trial-balance")}</TabsTrigger>
          <TabsTrigger value="opening">{t("accounting-opening-balances")}</TabsTrigger>
          <TabsTrigger value="carry">{t("accounting-carry")}</TabsTrigger>
        </TabsList>
        <TabsContent value="periods">
          <PeriodsPanel
            periods={periods}
            approval={approval}
            canManage={canManage}
            busy={busy}
            allPeriodsClosed={allPeriodsClosed}
            onConfigure={() => void openConfigure()}
            onSelect={(id) => {
              setSelectedPeriodId(id);
              setActiveTab("trial");
            }}
            onConfirm={setConfirmAction}
            locale={language}
            t={t}
          />
        </TabsContent>
        <TabsContent value="readiness">
          <ReadinessPanel
            status={status}
            journals={journals}
            unbalanced={unbalanced}
            periods={periods}
            selectedPeriodId={selectedPeriodId}
            setSelectedPeriodId={setSelectedPeriodId}
            locale={language}
            t={t}
          />
        </TabsContent>
        <TabsContent value="trial">
          {reportMode === "trial" && <ModuleNotice state={modules} module={FINANCIAL_REPORTS_MODULE} />}
          {reportMode === "trial" && ((!reportModuleBlocked && reportAccessPending) || trialError) && <Alert variant={trialError ? "destructive" : "default"}>
            <AlertDescription className="space-y-2 whitespace-pre-wrap">
              <p>{trialError || t("modules-data-report-pending", { profile })}</p>
              {modules.canInspect && <Button variant="outline" size="sm" onClick={() => {
                ws.setSelectedProfile(profile);
                navigate("/profile-settings", { state: { tab: "modules" } });
              }}>{t("modules-open-settings")}</Button>}
            </AlertDescription>
          </Alert>}
          <ReportsPanel
            periods={periods}
            selectedPeriodId={selectedPeriodId}
            setSelectedPeriodId={setSelectedPeriodId}
            loading={reportLoading}
            trial={trialBalance}
            book={bookBalances}
            denominations={denominationBalances}
            mode={reportMode}
            setMode={setReportMode}
            locale={language}
            t={t}
          />
        </TabsContent>
        <TabsContent value="opening">
          <OpeningPanel
            periods={periods}
            selectedPeriod={selectedPeriod}
            selectedPeriodId={selectedPeriodId}
            setSelectedPeriodId={setSelectedPeriodId}
            opening={opening}
            loading={reportLoading}
            canManage={canManage}
            busy={busy}
            onAdd={() => setMappingOpen(true)}
            onRemove={removeMapping}
            locale={language}
            t={t}
          />
        </TabsContent>
        <TabsContent value="carry">
          <CarryPanel
            periods={periods}
            selectedPeriod={selectedPeriod}
            selectedPeriodId={selectedPeriodId}
            setSelectedPeriodId={setSelectedPeriodId}
            opening={opening}
            tables={transferTables}
            selectedTable={selectedTransferTable}
            setSelectedTable={setSelectedTransferTable}
            rows={transferRows}
            rowCount={transferRowCount}
            result={transferResult}
            loading={transferLoading}
            busy={busy}
            canGenerate={permissionsPermit(auth.permissions, `journal:${profile}`, "insert")}
            canCreateTable={canManageResource(auth.permissions, STRUCT_TABLE)}
            onGenerate={confirmTransferGeneration}
            onOpenTable={openTransferTable}
            onCreateTable={() => navigate("/create-table")}
            t={t}
          />
        </TabsContent>
      </Tabs>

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

      <Dialog open={mappingOpen} onOpenChange={(open) => !busy && setMappingOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("accounting-add-mapping")}</DialogTitle>
            <DialogDescription>{t("accounting-mapping-description")}</DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="text-sm text-destructive">{error}</p>
          )}
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label htmlFor="accounting-source-account">{t("accounting-source-account")}</Label>
              <Input
                id="accounting-source-account"
                value={sourceAccount}
                onChange={(event) => setSourceAccount(event.target.value)}
                placeholder="221/001"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="accounting-target-account">{t("accounting-target-account")}</Label>
              <Input
                id="accounting-target-account"
                value={targetAccount}
                onChange={(event) => setTargetAccount(event.target.value)}
                placeholder="221/001"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setMappingOpen(false)}>
              {t("common-cancel")}
            </Button>
            <Button
              disabled={busy || !sourceAccount.trim() || !targetAccount.trim()}
              onClick={() => void createMapping()}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {t("common-save")}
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
              variant={confirmAction?.kind === "approve" || confirmAction?.kind === "unmap" ? "destructive" : "default"}
              disabled={busy || (confirmAction?.kind === "close" && revaluationPreview === null)}
              onClick={() => void performConfirmedAction()}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {confirmationCopy(confirmAction, profile, t).button}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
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
  if (action.kind === "unmap") return { title: t("accounting-unmap-confirm-title"), description: t("accounting-unmap-confirm", { account: action.targetAccount }), button: t("common-remove") };
  if (action.kind === "generate") return { title: t("accounting-generate-confirm-title"), description: t("accounting-generate-confirm", { table: action.table }), button: t("accounting-generate-transfer") };
  return action.kind === "close"
    ? { title: t("accounting-close-confirm-title"), description: t("accounting-close-confirm", { start: action.period.period_start, end: action.period.period_end }), button: t("accounting-close") }
    : { title: t("accounting-reopen-confirm-title"), description: t("accounting-reopen-confirm", { start: action.period.period_start, end: action.period.period_end }), button: t("accounting-reopen") };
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
    seenTokens.add(next);
    token = next;
  } while (token);
  return journals;
}

async function listAllUnbalancedJournals(profile: string): Promise<UnbalancedJournal[]> {
  const journals: UnbalancedJournal[] = [];
  const seenTokens = new Set<string>();
  let token = "";
  do {
    const response = await api.listUnbalancedJournals(profile, 500, token);
    journals.push(...(response.journals ?? []));
    const next = response.next_page_token ?? "";
    if (!next || seenTokens.has(next)) break;
    seenTokens.add(next);
    token = next;
  } while (token);
  return journals;
}

function PeriodPicker({ periods, value, onChange, t }: {
  periods: AccountingPeriod[];
  value: string;
  onChange: (value: string) => void;
  t: (key: string, args?: any) => string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-full sm:w-72">
        <SelectValue placeholder={t("accounting-select-period")} />
      </SelectTrigger>
      <SelectContent>
        {periods.map((period) => (
          <SelectItem key={period.id} value={period.id}>
            {period.period_start}
            {" – "}
            {period.period_end}
            {" · "}
            {period.status === PERIOD_CLOSED ? t("accounting-closed") : t("accounting-open")}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function PeriodsPanel({
  periods,
  approval,
  canManage,
  busy,
  allPeriodsClosed,
  onConfigure,
  onSelect,
  onConfirm,
  locale,
  t
}: {
  periods: AccountingPeriod[];
  approval: ProfileApproval;
  canManage: boolean;
  busy: boolean;
  allPeriodsClosed: boolean;
  onConfigure: () => void;
  onSelect: (id: string) => void;
  onConfirm: (action: ConfirmAction) => void;
  locale: string;
  t: (key: string, args?: any) => string
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div>
          <CardTitle>{t("accounting-periods")}</CardTitle>
          <CardDescription>{t("accounting-periods-description")}</CardDescription>
        </div>
        {canManage && !approval.approved && (
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={onConfigure}>
              {t("accounting-configure")}
            </Button>
            <Button
              variant="destructive"
              disabled={busy || !allPeriodsClosed}
              title={!allPeriodsClosed ? t("accounting-approve-disabled") : undefined}
              onClick={() => onConfirm({ kind: "approve" })}
            >
              {t("accounting-approve")}
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent>
        {periods.length === 0 ? (
          <div className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
            {t("accounting-no-periods-description")}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("accounting-range")}</TableHead>
                  <TableHead>{t("accounting-period-type")}</TableHead>
                  <TableHead>{t("accounting-status")}</TableHead>
                  <TableHead>{t("accounting-previous")}</TableHead>
                  <TableHead>{t("accounting-closed-by")}</TableHead>
                  <TableHead className="text-right">{t("common-actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {periods.map((period) => (
                  <TableRow key={period.id}>
                    <TableCell className="whitespace-nowrap font-medium">
                      {period.period_start}
                      {" – "}
                      {period.period_end}
                    </TableCell>
                    <TableCell>
                      {period.period_type === PERIOD_MONTH
                        ? t("accounting-type-month")
                        : period.period_type === PERIOD_YEAR
                          ? t("accounting-type-year")
                          : period.period_type === PERIOD_PARTIAL ? t("accounting-type-partial") : "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={period.status === PERIOD_CLOSED ? "secondary" : "outline"}>
                        {period.status === PERIOD_CLOSED ? t("accounting-closed") : t("accounting-open")}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {period.previous_period_id === "0" ? "—" : period.previous_period_id}
                    </TableCell>
                    <TableCell className="max-w-52 text-xs text-muted-foreground">
                      <div className="truncate" title={period.closed_by_user_id}>
                        {period.closed_by_user_id || "—"}
                      </div>
                      {period.closed_at && (
                        <div>{formatDateTime(period.closed_at, locale)}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => onSelect(period.id)}>
                          {t("accounting-review")}
                        </Button>
                        {canManage && !approval.approved && period.status === PERIOD_OPEN && (
                          <Button
                            size="sm"
                            disabled={busy || !canClosePeriod(periods, period)}
                            onClick={() => onConfirm({ kind: "close", period })}
                          >
                            {t("accounting-close")}
                          </Button>
                        )}
                        {canManage && period.status === PERIOD_CLOSED && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busy || !canReopenPeriod(periods, period, approval.approved)}
                            onClick={() => onConfirm({ kind: "reopen", period })}
                          >
                            {t("accounting-reopen")}
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ReadinessPanel({
  status,
  journals,
  unbalanced,
  periods,
  selectedPeriodId,
  setSelectedPeriodId,
  locale,
  t
}: {
  status: AccountingStatus;
  journals: JournalSummary[];
  unbalanced: UnbalancedJournal[];
  periods: AccountingPeriod[];
  selectedPeriodId: string;
  setSelectedPeriodId: (id: string) => void;
  locale: string;
  t: (key: string, args?: any) => string
}) {
  const period = periods.find((candidate) => candidate.id === selectedPeriodId);
  const blockers = period ? journals.filter((journal) => !journal.closed && journal.accounting_date <= period.period_end) : [];
  const imbalanceById = new Map(unbalanced.map((journal) => [journal.journal_id, journal]));
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <CardTitle>{t("accounting-close-readiness")}</CardTitle>
            <CardDescription>{t("accounting-close-readiness-description")}</CardDescription>
          </div>
          <PeriodPicker periods={periods} value={selectedPeriodId} onChange={setSelectedPeriodId} t={t} />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {blockers.length === 0 ? (
          <Alert>
            <CheckCircle2 className="h-4 w-4" />
            <AlertTitle>{t("accounting-ready-balanced")}</AlertTitle>
            <AlertDescription>{t("accounting-ready-balanced-description")}</AlertDescription>
          </Alert>
        ) : (
          <Alert variant="destructive" inline>
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>{t("accounting-open-blockers", { count: blockers.length })}</AlertTitle>
            <AlertDescription>{t("accounting-open-blockers-description")}</AlertDescription>
          </Alert>
        )}
        {!status.all_journals_balanced && (
          <p className="text-xs text-muted-foreground">
            {t("accounting-profile-unbalanced-total", { count: status.unbalanced_journal_count })}
          </p>
        )}
        {blockers.length > 0 && (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("accounting-journal")}</TableHead>
                  <TableHead>{t("accounting-date")}</TableHead>
                  <TableHead className="text-right">{t("accounting-debit")}</TableHead>
                  <TableHead className="text-right">{t("accounting-credit")}</TableHead>
                  <TableHead>{t("accounting-missing")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {blockers.map((journal) => {
                  const imbalance = imbalanceById.get(journal.journal_id);
                  return (
                    <TableRow key={journal.journal_id}>
                      <TableCell>
                        <div className="font-medium">{journal.journal_name || `#${journal.journal_id}`}</div>
                        <div className="max-w-72 truncate text-xs text-muted-foreground">
                          {journal.description}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{journal.accounting_date}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {amount(journal.total_debit, journal.currency, locale)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {amount(journal.total_credit, journal.currency, locale)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {imbalance ? (
                          <>
                            {imbalance.missing_side === 1 ? t("accounting-debit") : t("accounting-credit")}
                            {" "}
                            {amount(imbalance.missing_amount, journal.currency, locale)}
                          </>
                        ) : t("accounting-balanced-open")}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ReportsPanel({
  periods,
  selectedPeriodId,
  setSelectedPeriodId,
  loading,
  trial,
  book,
  denominations,
  mode,
  setMode,
  locale,
  t
}: {
  periods: AccountingPeriod[];
  selectedPeriodId: string;
  setSelectedPeriodId: (id: string) => void;
  loading: boolean;
  trial: TrialBalance | null;
  book: PeriodBalance[];
  denominations: PeriodDenominationBalance[];
  mode: ReportMode;
  setMode: (mode: ReportMode) => void;
  locale: string;
  t: (key: string, args?: any) => string
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <CardTitle>{t("accounting-trial-balance")}</CardTitle>
            <CardDescription>{t("accounting-trial-description")}</CardDescription>
          </div>
          <PeriodPicker periods={periods} value={selectedPeriodId} onChange={setSelectedPeriodId} t={t} />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={mode === "trial" ? "default" : "outline"}
            onClick={() => setMode("trial")}
          >
            {t("accounting-trial-balance")}
          </Button>
          <Button size="sm" variant={mode === "book" ? "default" : "outline"} onClick={() => setMode("book")}>
            {t("accounting-book-balances")}
          </Button>
          <Button
            size="sm"
            variant={mode === "denomination" ? "default" : "outline"}
            onClick={() => setMode("denomination")}
          >
            {t("accounting-denomination-balances")}
          </Button>
        </div>
        {loading ? (
          <div className="flex justify-center p-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : mode === "trial" ? (
          <TrialTable report={trial} locale={locale} t={t} />
        ) : mode === "book" ? (
          <BookBalanceTable rows={book} locale={locale} t={t} />
        ) : (
          <DenominationTable rows={denominations} locale={locale} t={t} />
        )}
      </CardContent>
    </Card>
  );
}

function TrialTable({ report, locale, t }: { report: TrialBalance | null; locale: string; t: (key: string, args?: any) => string }) {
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
                {row.account}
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

function BookBalanceTable({ rows, locale, t }: { rows: PeriodBalance[]; locale: string; t: (key: string, args?: any) => string }) {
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
              <TableCell>{row.account}</TableCell>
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

function DenominationTable({ rows, locale, t }: { rows: PeriodDenominationBalance[]; locale: string; t: (key: string, args?: any) => string }) {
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
              <TableCell>{row.account}</TableCell>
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

function OpeningPanel({
  periods,
  selectedPeriod,
  selectedPeriodId,
  setSelectedPeriodId,
  opening,
  loading,
  canManage,
  busy,
  onAdd,
  onRemove,
  locale,
  t
}: {
  periods: AccountingPeriod[];
  selectedPeriod?: AccountingPeriod;
  selectedPeriodId: string;
  setSelectedPeriodId: (id: string) => void;
  opening: OpeningBalanceResponse;
  loading: boolean;
  canManage: boolean;
  busy: boolean;
  onAdd: () => void;
  onRemove: (target: string) => void;
  locale: string;
  t: (key: string, args?: any) => string
}) {
  const canEdit = canManage && selectedPeriod?.status === PERIOD_OPEN && !!selectedPeriod.previous_period_id && selectedPeriod.previous_period_id !== "0";
  const uncovered = opening.unmapped_source_balances.length + opening.unmapped_source_denomination_balances.length;
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <CardTitle>{t("accounting-opening-balances")}</CardTitle>
            <CardDescription>{t("accounting-opening-description")}</CardDescription>
          </div>
          <div className="flex flex-col gap-2 sm:items-end">
            <PeriodPicker periods={periods} value={selectedPeriodId} onChange={setSelectedPeriodId} t={t} />
            {canEdit && (
              <Button size="sm" disabled={busy} onClick={onAdd}>{t("accounting-add-mapping")}</Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {selectedPeriod && (!selectedPeriod.previous_period_id || selectedPeriod.previous_period_id === "0") && (
          <Alert>
            <AlertDescription>{t("accounting-root-no-opening")}</AlertDescription>
          </Alert>
        )}
        {uncovered > 0 && (
          <Alert variant="destructive" inline>
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>{t("accounting-unmapped-title", { count: uncovered })}</AlertTitle>
            <AlertDescription>{t("accounting-unmapped-description")}</AlertDescription>
          </Alert>
        )}
        {loading ? (
          <div className="flex justify-center p-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            <div>
              <h3 className="mb-2 text-sm font-semibold">{t("accounting-mappings")}</h3>
              {opening.mappings.length === 0 ? <EmptyReport t={t} /> : (
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("accounting-source-account")}</TableHead>
                        <TableHead>{t("accounting-target-account")}</TableHead>
                        <TableHead>{t("accounting-state")}</TableHead>
                        <TableHead className="text-right">{t("accounting-opening")}</TableHead>
                        <TableHead className="text-right">{t("accounting-current")}</TableHead>
                        {canEdit && <TableHead />}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {opening.mappings.map((mapping) => (
                        <TableRow key={mapping.target_account}>
                          <TableCell>
                            <div className="font-medium">{mapping.source_account}</div>
                            <div className="text-xs text-muted-foreground">{mapping.source_profile_name}</div>
                          </TableCell>
                          <TableCell>
                            <div className="font-medium">{mapping.target_account}</div>
                            <div className="text-xs text-muted-foreground">{mapping.target_profile_name}</div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">
                              {mapping.status === OPENING_FINAL ? t("accounting-final") : t("accounting-provisional")}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {amount(mapping.opening_balance, mapping.currency, locale)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {amount(mapping.current_balance, mapping.currency, locale)}
                          </TableCell>
                          {canEdit && (
                            <TableCell className="text-right">
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={busy}
                                onClick={() => void onRemove(mapping.target_account)}
                              >
                                {t("common-remove")}
                              </Button>
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
            {opening.unmapped_source_balances.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-semibold">{t("accounting-unmapped-book")}</h3>
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("accounting-source-account")}</TableHead>
                        <TableHead className="text-right">{t("accounting-unmapped-amount")}</TableHead>
                        <TableHead>{t("accounting-state")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {opening.unmapped_source_balances.map((row) => (
                        <TableRow key={`${row.source_account}:${row.currency}`}>
                          <TableCell>{row.source_profile_name} / {row.source_account}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            {amount(row.unmapped_balance, row.currency, locale)}
                          </TableCell>
                          <TableCell>
                            {row.status === OPENING_FINAL ? t("accounting-final") : t("accounting-provisional")}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
            {opening.unmapped_source_denomination_balances.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-semibold">{t("accounting-unmapped-denomination")}</h3>
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("accounting-source-account")}</TableHead>
                        <TableHead>{t("accounting-currency")}</TableHead>
                        <TableHead className="text-right">{t("accounting-unmapped-quantity")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {opening.unmapped_source_denomination_balances.map((row) => (
                        <TableRow key={`${row.source_account}:${row.denomination_currency}`}>
                          <TableCell>{row.source_profile_name} / {row.source_account}</TableCell>
                          <TableCell>{row.denomination_currency}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            {amount(row.unmapped_quantity, "", locale)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function transferField(data: Record<string, unknown>, name: string): string {
  const value = data[name];
  if (Array.isArray(value)) return value.map(String).join("/");
  if (value === null || value === undefined || value === "") return "—";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function CarryPanel({
  periods,
  selectedPeriod,
  selectedPeriodId,
  setSelectedPeriodId,
  opening,
  tables,
  selectedTable,
  setSelectedTable,
  rows,
  rowCount,
  result,
  loading,
  busy,
  canGenerate,
  canCreateTable,
  onGenerate,
  onOpenTable,
  onCreateTable,
  t
}: {
  periods: AccountingPeriod[];
  selectedPeriod?: AccountingPeriod;
  selectedPeriodId: string;
  setSelectedPeriodId: (id: string) => void;
  opening: OpeningBalanceResponse;
  tables: AccountingTransferTable[];
  selectedTable: string;
  setSelectedTable: (name: string) => void;
  rows: TransferPreview[];
  rowCount: number;
  result: AccountingTransferResult | null;
  loading: boolean;
  busy: boolean;
  canGenerate: boolean;
  canCreateTable: boolean;
  onGenerate: () => void;
  onOpenTable: () => void;
  onCreateTable: () => void;
  t: (key: string, args?: any) => string
}) {
  const table = tables.find((candidate) => candidate.name === selectedTable);
  const predecessorId = selectedPeriod?.previous_period_id ?? "";
  const predecessor = periods.find((candidate) => candidate.id === predecessorId);
  const hasPredecessor = !!predecessorId && predecessorId !== "0";
  const alreadyGenerated = rowCount > 0 || result !== null;
  const strategy = alreadyGenerated
    ? t("accounting-strategy-materialized")
    : opening.mappings.length > 0
      ? t("accounting-strategy-mapped")
      : hasPredecessor
        ? t("accounting-strategy-same-path")
        : t("accounting-strategy-none");
  const disabledReason = !hasPredecessor
    ? t("accounting-transfer-no-predecessor")
    : selectedPeriod?.status !== PERIOD_OPEN
      ? t("accounting-transfer-target-closed")
      : predecessor?.status === PERIOD_OPEN
        ? t("accounting-transfer-source-open")
        : alreadyGenerated
          ? t("accounting-transfer-already-generated")
          : !canGenerate
            ? t("accounting-transfer-no-insert")
            : !table
              ? t("accounting-no-transfer-table")
              : "";
  const canMaterialize = !!selectedPeriod && !!table && !disabledReason;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <CardTitle>{t("accounting-carry")}</CardTitle>
            <CardDescription>{t("accounting-carry-description")}</CardDescription>
          </div>
          <PeriodPicker periods={periods} value={selectedPeriodId} onChange={setSelectedPeriodId} t={t} />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {tables.length === 0 ? (
          <Alert>
            <AlertTitle>{t("accounting-no-transfer-table")}</AlertTitle>
            <AlertDescription className="space-y-3">
              <p>{t("accounting-no-transfer-table-description")}</p>
              {canCreateTable && (
                <Button size="sm" variant="outline" onClick={onCreateTable}>
                  {t("accounting-create-transfer-table")}
                </Button>
              )}
            </AlertDescription>
          </Alert>
        ) : (
          <div className="flex flex-col justify-between gap-3 rounded-md border p-3 sm:flex-row sm:items-end">
            <div className="grid flex-1 gap-2">
              <Label>{t("accounting-transfer-table")}</Label>
              <Select value={selectedTable} onValueChange={setSelectedTable}>
                <SelectTrigger className="w-full sm:w-80">
                  <SelectValue placeholder={t("accounting-select-transfer-table")} />
                </SelectTrigger>
                <SelectContent>
                  {tables.map((candidate) => (
                    <SelectItem key={candidate.name} value={candidate.name}>{candidate.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {table?.canUpdate
                  ? t("accounting-transfer-adjustable")
                  : table?.canRead ? t("accounting-transfer-readonly") : t("accounting-transfer-no-read")}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={!table?.canRead} onClick={onOpenTable}>
                {t("accounting-open-generated")}
              </Button>
              <Button
                disabled={!canMaterialize || busy || loading}
                title={disabledReason || undefined}
                onClick={onGenerate}
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {t("accounting-generate-transfer")}
              </Button>
            </div>
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-md border p-3">
            <div className="text-xs text-muted-foreground">{t("accounting-source-period")}</div>
            <div className="mt-1 font-medium">
              {predecessor ? `${predecessor.period_start} – ${predecessor.period_end}` : hasPredecessor ? `#${predecessorId}` : "—"}
            </div>
          </div>
          <div className="rounded-md border p-3">
            <div className="text-xs text-muted-foreground">{t("accounting-target-period")}</div>
            <div className="mt-1 font-medium">
              {selectedPeriod ? `${selectedPeriod.period_start} – ${selectedPeriod.period_end}` : "—"}
            </div>
          </div>
          <div className="rounded-md border p-3">
            <div className="text-xs text-muted-foreground">{t("accounting-carry-strategy")}</div>
            <div className="mt-1 font-medium">{strategy}</div>
          </div>
        </div>

        {disabledReason && tables.length > 0 && (
          <Alert variant={alreadyGenerated ? "default" : "destructive"} inline={!alreadyGenerated}>
            {alreadyGenerated ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
            <AlertDescription>{disabledReason}</AlertDescription>
          </Alert>
        )}
        {table && !table.canRead && (
          <Alert>
            <LockKeyhole className="h-4 w-4" />
            <AlertDescription>{t("accounting-transfer-no-read")}</AlertDescription>
          </Alert>
        )}
        {result && (
          <Alert>
            <CheckCircle2 className="h-4 w-4" />
            <AlertTitle>
              {t("accounting-transfer-generated", { count: result.generated_row_count })}
            </AlertTitle>
            <AlertDescription>
              {t("accounting-generated-rows", { count: result.generated_row_count, table: selectedTable })}
            </AlertDescription>
          </Alert>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{t("accounting-transfer-preview")}</h3>
            {rowCount > 0 && (
              <Badge variant="secondary">{rowCount}</Badge>
            )}
          </div>
          {loading ? (
            <div className="flex justify-center p-12">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : rows.length === 0 ? <EmptyReport t={t} /> : (
            <>
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("accounting-source-account")}</TableHead>
                      <TableHead className="text-right">{t("accounting-source-balance")}</TableHead>
                      <TableHead>{t("accounting-target-account")}</TableHead>
                      <TableHead className="text-right">{t("accounting-target-balance")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="font-medium">
                          {transferField(row.data, "source_account_segments")}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {amount(
                            transferField(row.data, "source_book_balance"),
                            transferField(row.data, "source_book_currency") === "—"
                              ? ""
                              : transferField(row.data, "source_book_currency"),
                            ""
                          )}
                        </TableCell>
                        <TableCell className="font-medium">
                          {transferField(row.data, "target_account_segments")}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {amount(
                            transferField(row.data, "target_book_balance"),
                            transferField(row.data, "target_book_currency") === "—"
                              ? ""
                              : transferField(row.data, "target_book_currency"),
                            ""
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {rowCount > rows.length && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {t("accounting-preview-limit", { shown: rows.length, total: rowCount })}
                </p>
              )}
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
