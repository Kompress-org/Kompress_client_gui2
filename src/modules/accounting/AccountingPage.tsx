import { YearClosing } from "@/modules/accounting/components/YearClosing";
import { carryAccountsMode } from "@/modules/shared/modules";
import { AccountNumber } from "@/modules/accounting/components/AccountNumber";
import { PageLayout } from "@/shared/layout/PageLayout";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/shared/layout/Disclosure";
import { formatTemporal, formatLocalDateTime, isCanonicalDate } from "@/shared/temporal/temporal";
import { shiftCalendarDay } from "@/shared/temporal/temporalCalendar";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { accountingApi } from "@/modules/accounting/api";
import { useEnabledModules, useModuleConfiguration, useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { ACCOUNTING_MODULE, moduleScope } from "@/modules/shared/modules";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { ConversionEvidence } from "@/modules/exchange_rates/components/ConversionEvidence";
import { ProfileAccountingPeriod } from "@/modules/accounting/components/ProfileAccountingPeriod";
import { SingleEntryWorkspace } from "@/modules/accounting/components/SingleEntryWorkspace";
import { AccountingJournal } from "@/modules/accounting/components/AccountingJournal";
import { PeriodWaitingRecords } from "@/modules/accounting/components/PeriodWaitingRecords";
import type { WaitingRecord } from "@/modules/accounting/lib/singleEntryAccounting";
import { journalDifference } from "@/modules/accounting/lib/journalPreview";
import { isBalanced } from "@/modules/accounting/lib/accountingWorkspace";
import { FinancialReports } from "@/modules/accounting/components/FinancialReports";
import { OpeningBalanceReview } from "@/modules/accounting/components/OpeningBalanceReview";
import { revaluationEntries, type Revaluation } from "@/modules/exchange_rates/revaluation";
import { amountOf, type Money } from "@/shared/utils/money";
import { translateError, useTranslation } from "@/i18n";
import { CARRY_FORWARD_CONDITIONS, CARRY_FORWARD_LINES, CARRY_FORWARD_TABLES, canClosePeriod, canReopenPeriod, PERIOD_CLOSED, PERIOD_MONTH, PERIOD_OPEN, PERIOD_PARTIAL, PERIOD_YEAR, type AccountingPeriod, type CarryForward, type JournalSummary, type PeriodBalance, type PeriodDenominationBalance, type ProfileApproval } from "@/modules/accounting/lib/accounting";
import { loadAccountingPredecessors, accountingLocation, accountingPeriodEnd, accountingRangeLabel, accountingTables, accountingView, periodLabel, profilePeriod, type AccountingRecordContext, type AccountingSourceRecord, type AccountingTable, type AccountingView } from "@/modules/accounting/lib/accountingWorkspace";
import { openAccountingRecords } from "@/modules/accounting/lib/accountingNavigation";
import { canManage as canManageArea, canManageAccounting, canReadJournal, canReadSingleEntry, permitsTable, STRUCT_PROFILE } from "@/auth/authz";
import { HiddenChip } from "@/shared/layout/HiddenChip";
import type { AccountingSectionId } from "@/modules/accounting/api";
import type { Availability } from "@/shared/api/transport";
import { useAuth } from "@/auth/store";
import { useWorkspace } from "@/workspace/store";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/alert";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Hint } from "@/shared/ui/hint";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { DatePicker } from "@/shared/ui/date-picker";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { TabsContent } from "@/shared/ui/tabs";
import { CheckCircle2, ChevronDown, Loader2, LockKeyhole } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { uiText } from "@/shared/utils/uiText";
import { uiTable } from "@/shared/utils/uiTable";
import { SectionSwitcher } from "@/shared/layout/SectionSwitcher";
import { useGuideScreen } from "@/app/guideContext";
import { Placeholder } from "@/shared/layout/Placeholder";
import { ConfirmDialog } from "@/shared/layout/ConfirmDialog";
import { RefreshButton, RefreshIcon } from "@/shared/layout/RefreshButton";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";

type ConfirmAction = { kind: "close"; period: AccountingPeriod } | { kind: "reopen"; period: AccountingPeriod } | { kind: "approve" };
type ReportMode = "book" | "denomination";
type PeriodData = {
  book: PeriodBalance[];
  waiting: WaitingRecord[];
  denominations: PeriodDenominationBalance[];
  opening?: CarryForward;
  previous?: AccountingPeriod;
  balancesError: string;
  openingError: string;
  previousError: string;
};
const emptyData: PeriodData = { book: [], waiting: [], denominations: [], balancesError: "", openingError: "", previousError: "" };
const emptyApproval: ProfileApproval = { profile_name: "", approved: false, approved_at: "", approved_by_user_id: "" };

function formatDateTime(value: string, locale: string): string {
  return value ? formatLocalDateTime(value) : "—";
}
function amount(value: Money | null, currency: string, _locale: string): string { return `${amountOf(value) || "0"}${currency ? ` ${currency}` : ""}`; }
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
  const session = useWorkspaceSession();
  const resource = useMemo(() => singleEntryAccess ? session?.tableCatalog(profile) : undefined, [session, profile, singleEntryAccess]);
  const catalog = useWorkspaceResource(resource);
  const [failure, setFailure] = useState<{ resource: typeof resource; error: string }>();
  useEffect(() => {
    if (!resource) return;
    let cancelled = false;
    void resource.fetch().catch(cause => {
      if (!cancelled && !resource.get()) setFailure({ resource, error: translateError(cause) });
    });
    return () => { cancelled = true; };
  }, [resource]);
  if (singleEntryAccess && catalog === undefined) {
    const error = failure?.resource === resource ? failure?.error : undefined;
    if (error) return <PageLayout><ErrorAlert>{error}</ErrorAlert></PageLayout>;
    return <PageLayout><p>{t("single-entry-loading")}</p></PageLayout>;
  }
  const engine = catalog?.some((table) => table.name === "se_periods" && !table.global) ? "single" : "double";
  return engine === "single" ? <SingleEntryWorkspace profile={profile} profiles={readableProfiles} /> : <AccountingWorkspace profile={profile} readableProfiles={readableProfiles} />;
}

function AccountingWorkspace({ profile, readableProfiles }: { profile: string; readableProfiles: string[] }) {
  const { t, language } = useTranslation();
  const auth = useAuth();
  const ws = useWorkspace();
  const session = useWorkspaceSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const activeTab = accountingView(params.get("view"));
  const accountFilter = params.get("account") ?? "";
  const [periods, setPeriods] = useState<AccountingPeriod[]>([]);
  const [journals, setJournals] = useState<JournalSummary[]>([]);
  const [tables, setTables] = useState<AccountingTable[]>([]);
  const [approval, setApproval] = useState<ProfileApproval>(emptyApproval);
  const [periodData, setPeriodData] = useState<{ session: typeof session; profile: string; periodId: string; data: PeriodData }>();
  const [profilePending, setProfilePending] = useState(true);
  const [loadedProfile, setLoadedProfile] = useState<{ session: typeof session; profile: string }>();
  const profileLoaded = !!loadedProfile && loadedProfile.session === session && loadedProfile.profile === profile;
  const loading = profilePending && !profileLoaded;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const refreshedRevision = useRef(0);
  const [reportMode, setReportMode] = useState<ReportMode>("book");
  const [accountQuery, setAccountQuery] = useState("");
  const currentModules = useModuleConfiguration(moduleScope(profile));
  const [loadedModules, setLoadedModules] = useState<{ session: typeof session; configuration: NonNullable<typeof currentModules.configuration> }>();
  useEffect(() => {
    if (currentModules.configuration) setLoadedModules({ session, configuration: currentModules.configuration });
  }, [session, currentModules.configuration]);
  const configuration = loadedModules && loadedModules.session === session && loadedModules.configuration.scope.kind === "profile"
    && loadedModules.configuration.scope.profile_name === profile ? loadedModules.configuration : null;
  const modules = currentModules.loading && configuration ? { ...currentModules, configuration, loading: false } : currentModules;
  const moduleBlocked = moduleUnavailable(modules, ACCOUNTING_MODULE);
  // The profile tree is readable by every accounting user; the module configuration only by profile managers.
  const carryMode = carryAccountsMode(useEnabledModules(profile));
  const carryManual = !moduleUnavailable(modules, "carry_manual");
  const canManage = canManageAccounting(auth.permissions);
  const periodState = profilePeriod(profileLoaded ? periods : []);
  const selectedPeriod = periodState.kind === "configured" ? periodState.period : undefined;
  const selectedPeriodId = selectedPeriod?.id ?? "";
  const currentPeriodData = periodData && periodData.session === session && periodData.profile === profile && periodData.periodId === selectedPeriodId ? periodData.data : undefined;
  const data = currentPeriodData ?? emptyData;
  const reportLoading = !!selectedPeriod && !currentPeriodData;
  const canManageProfile = canManageArea(auth.permissions, STRUCT_PROFILE);
  const availabilityFacts = { hasPeriod: !!selectedPeriod, yearClosingEnabled: !!carryMode, canManageAccounting: canManage, canManageProfile };
  const availabilityKey = JSON.stringify(availabilityFacts);
  const [availability, setAvailability] = useState<{ key: string; sections: { section: AccountingSectionId; availability: Availability }[] }>({ key: "", sections: [] });
  useEffect(() => {
    let cancelled = false;
    void accountingApi.accountingAvailability(availabilityFacts)
      .then((sections) => { if (!cancelled) setAvailability({ key: availabilityKey, sections }); })
      .catch((cause) => { if (!cancelled) setError(translateError(cause)); });
    return () => { cancelled = true; };
  }, [availabilityKey]);
  // Never decide from an answer given for other facts.
  const sections = availability.key === availabilityKey ? availability.sections : [];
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
  const [previewWaiting, setPreviewWaiting] = useState<WaitingRecord[]>([]);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);
  const periodEndPreview = accountingPeriodEnd(Number(periodType), periodStart, periodEnd);
  const periodFormValid = periodEndPreview !== null;

  function view(next: AccountingView, account = "", closing = false) {
    navigate(accountingLocation(profile, selectedPeriodId, next, account) + (closing ? "&closing=1" : ""));
  }

  useEffect(() => {
    const sequence = ++loadSequence.current;
    if (moduleBlocked || !session) { setProfilePending(false); return; }
    const isCurrent = () => sequence === loadSequence.current && session.isCurrent();
    const force = revision !== refreshedRevision.current;
    refreshedRevision.current = revision;
    setProfilePending(true);
    setError("");
    void Promise.all([accountingApi.listAccountingPeriods(profile), accountingApi.getProfileApproval(profile), listAllJournals(profile), session.profileDetails(profile).fetch({ force })]).then(([periodResponse, nextApproval, nextJournals, details]) => {
      if (!isCurrent()) return;
      const nextPeriods = periodResponse.periods ?? [];
      setPeriods(nextPeriods);
      setApproval(nextApproval);
      setJournals(nextJournals);
      setTables(accountingTables(details, profile));
      setLoadedProfile({ session, profile });
    }).catch((cause) => { if (isCurrent()) setError(accountingError(cause)); })
      .finally(() => { if (isCurrent()) setProfilePending(false); });
    return () => { loadSequence.current++; };
  }, [session, profile, revision, moduleBlocked, modules.revision]);

  useEffect(() => {
    setPeriodData((current) => current && current.session === session && current.profile === profile && current.periodId === selectedPeriod?.id ? current : undefined);
    if (!session || !selectedPeriod || moduleBlocked) return;
    let cancelled = false;
    const isCurrent = () => !cancelled && session.isCurrent();
    const scope = { session, profile, periodId: selectedPeriod.id };
    const previousId = selectedPeriod.previous_period_id;
    void (async () => {
      const [balances, opening, previous] = await Promise.all([
        accountingApi.listPeriodBalances(selectedPeriod.id).then((value) => ({ value }), (cause) => ({ error: accountingError(cause) })),
        carryManual ? accountingApi.listCarryForward(selectedPeriod.id).then((value) => ({ value }), (cause) => ({ error: accountingError(cause) })) : Promise.resolve({ value: undefined }),
        !previousId || previousId === "0" ? Promise.resolve(null) : accountingApi.getAccountingPeriod(previousId).then((value) => ({ value }), (cause) => ({ error: accountingError(cause) })),
      ]);
      if (!isCurrent()) return;
      setPeriodData({ ...scope, data: {
        waiting: "value" in balances ? balances.value.waiting_records : [],
        book: "value" in balances ? balances.value.balances ?? [] : [], denominations: "value" in balances ? balances.value.denomination_balances ?? [] : [], balancesError: "error" in balances ? balances.error : "",
        opening: "value" in opening ? opening.value : undefined, openingError: "error" in opening ? opening.error : "",
        previous: previous && "value" in previous ? previous.value : undefined, previousError: previous && "error" in previous ? previous.error : "",
      } });
    })().catch((cause) => {
      if (!isCurrent()) return;
      setError(accountingError(cause));
      setPeriodData((current) => current ?? { ...scope, data: emptyData });
    });
    return () => { cancelled = true; };
  }, [session, selectedPeriod, tables, profile, moduleBlocked, carryManual, auth.permissions, t]);

  useEffect(() => {
    let cancelled = false;
    setRevaluationPreview(null);
    setRevaluationRows([]);
    setPreviewWaiting([]);
    if (confirmAction?.kind !== "close") { setPreviewLoading(false); return; }
    setPreviewLoading(true);
    setError("");
    void accountingApi.listPeriodBalances(confirmAction.period.id, true).then((result) => {
      if (cancelled) return;
      if (result.waiting_records.length) {
        setPreviewWaiting(result.waiting_records);
        return;
      }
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
    const result = await loadAccountingPredecessors(profile, readableProfiles, (candidate) => accountingApi.listAccountingPeriods(candidate), data.previous);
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
      const created = await accountingApi.configureAccountingPeriod(profile, periodStart, previousPeriodId || null, Number(periodType), Number(periodType) === PERIOD_PARTIAL ? periodEnd : "");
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
        await accountingApi.closeAccountingPeriod(confirmAction.period.id, revaluationPreview);
        setNotice(t("accounting-period-closed"));
      } else if (confirmAction.kind === "reopen") {
        await accountingApi.reopenAccountingPeriod(confirmAction.period.id);
        setNotice(t("accounting-period-reopened"));
      } else { await accountingApi.approveProfile(profile); setNotice(t("accounting-profile-approved")); }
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
  const confirmation = confirmationCopy(confirmAction, profile, t);
  // Year closing is part of the Opening tab, not a tab of its own.
  const readyViews = sections.filter((entry) => entry.availability.state === "ready" && entry.section !== "year_closing").map((entry) => entry.section);
  const yearClosingReady = sections.some((entry) => entry.section === "year_closing" && entry.availability.state === "ready");
  const hiddenSections = sections.map((entry) => ({ label: t(SECTION_LABEL[entry.section]), availability: entry.availability }));
  const shownTab = readyViews.some((section) => SECTION_VIEW[section] === activeTab) ? activeTab : readyViews.length ? SECTION_VIEW[readyViews[0]] : activeTab;
  const hasPrevious = !!selectedPeriod?.previous_period_id && selectedPeriod.previous_period_id !== "0";
  const tabHint = (value: AccountingView) => value === "journal" ? <Hint id="accounting-journal-help" />
    : value === "balances" ? <Hint id={["accounting-balances-help", selectedPeriod?.status === PERIOD_CLOSED ? "accounting-snapshot-final" : "accounting-snapshot-preview"]} />
      : value === "opening" ? <Hint id={["accounting-opening-review-help", !hasPrevious && "accounting-root-no-opening"]} />
        : value === "periods" ? <Hint id={["accounting-period-management-help", "accounting-dates-protection", "accounting-close-workflow-help", !reportLoading && selectedPeriod?.status === PERIOD_OPEN && "accounting-close-step-confirm-help"]} />
          : null;
  const readySections = readyViews.map((section) => {
    const value = SECTION_VIEW[section];
    return { value, label: <>{t(SECTION_LABEL[section])}{tabHint(value)}</> };
  });
  useEffect(() => {
    if (shownTab !== activeTab) navigate(accountingLocation(profile, selectedPeriodId, shownTab, ""), { replace: true });
  }, [shownTab, activeTab]);

  const guideActions: string[] = [];
  if (selectedPeriod && (posting || catalog)) guideActions.push(t("accounting-records-menu"));
  if (!selectedPeriod && canManage) guideActions.push(t("accounting-create-period"));
  if (selectedPeriod && shownTab === "periods" && canManage) {
    if (!approval.approved && selectedPeriod.status === PERIOD_OPEN && journals.length === 0) {
      guideActions.push(t("accounting-edit-profile-dates"));
    }
    guideActions.push(t(selectedPeriod.status === PERIOD_OPEN ? "accounting-review-close" : "accounting-reopen"));
    if (!approval.approved) guideActions.push(t("accounting-approve"));
  }
  useGuideScreen({
    title: t("accounting-title"),
    sections: sections.map((entry) => ({
      id: entry.section,
      label: t(SECTION_LABEL[entry.section]),
      active: entry.section !== "year_closing" && SECTION_VIEW[entry.section] === shownTab,
      availability: entry.availability,
    })),
    actions: guideActions,
  });

  return <PageLayout>
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
      <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">{t("accounting-title")}<Hint id="accounting-workspace-help" /></h1>
      {selectedPeriod && <ProfileAccountingPeriod period={selectedPeriod} approved={approval.approved} />}
      <div className="ml-auto flex items-center gap-1">
        {selectedPeriod && (posting || catalog) && <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="sm">{t("accounting-records-menu")}<ChevronDown aria-hidden className="size-4" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {posting && <DropdownMenuItem onSelect={() => openRecords(posting.name, { kind: "catalog", returnProfile: profile, periodId: selectedPeriodId, view: shownTab })}>{t("accounting-open-postings-records")}</DropdownMenuItem>}
            {catalog && <DropdownMenuItem onSelect={() => openRecords(catalog.name, { kind: "catalog", returnProfile: profile, periodId: selectedPeriodId, view: shownTab })}>{t("accounting-open-catalog-records")}</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>}
        <Button variant="ghost" size="icon" aria-label={t("common-refresh")} title={t("common-refresh")} aria-busy={profilePending || busy} disabled={profilePending || busy} onClick={() => setRevision((value) => value + 1)}><RefreshIcon busy={profilePending || busy} /></Button>
      </div>
    </div>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {notice && <FeedbackAlert tone="success" icon={false} descriptionClassName="flex items-center justify-between gap-2">{notice}<Button variant="ghost" size="xs" onClick={() => setNotice("")}>{t("common-dismiss")}</Button></FeedbackAlert>}
    {moduleBlocked ? <ModuleNotice state={modules} module={ACCOUNTING_MODULE} /> : loading ? <LoadingStatus className="p-8" label={t("accounting-loading")} /> : !profileLoaded ? <RefreshButton label={t("common-refresh")} loading={loading} onRefresh={() => setRevision((value) => value + 1)} /> : periodState.kind === "conflict" ? <ErrorAlert>{t("accounting-period-conflict")}</ErrorAlert> : <>
      {!selectedPeriod ? <div className="space-y-3"><NoPeriod canManage={canManage} onConfigure={() => void openConfigure()} t={t} /><HiddenChip entries={hiddenSections} /></div> : <>
      <SectionSwitcher
        value={shownTab}
        onSwitch={(value) => view(accountingView(value))}
        label={t("accounting-title")}
        sections={readySections}
        className="gap-4"
        trailing={<HiddenChip entries={hiddenSections} />}
      >
        <TabsContent value="balances" className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label={t("accounting-report-view")} className="flex overflow-hidden rounded-md border max-sm:w-full">{(["book", "denomination"] as const).map((mode) => <button key={mode} type="button" aria-pressed={reportMode === mode} onClick={() => setReportMode(mode)} className={`border-r px-3 py-1.5 text-sm last:border-r-0 max-sm:flex-1 ${reportMode === mode ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-muted"}`}>{t(mode === "book" ? "accounting-book-balances" : "accounting-denomination-balances")}</button>)}</div>
            <Input className="max-w-xs" type="search" aria-label={t("accounting-find-account")} placeholder={t("accounting-find-account")} value={accountQuery} onChange={(event) => setAccountQuery(event.target.value)} />
            <Button variant="link" className="ml-auto h-auto p-0" onClick={() => navigate(`${accountingLocation(profile, selectedPeriodId, "reports")}&report=trial`)}>{t("accounting-open-trial")}</Button>
          </div>
          {reportLoading ? <LoadingStatus label={t("accounting-loading")} />
            : data.balancesError ? <ErrorAlert>{data.balancesError}</ErrorAlert> : reportMode === "book" ? <BookBalanceTable rows={data.book.filter((row) => searchAccount(row.account))} locale={language} t={t} onAccount={(account) => view("journal", account)} /> : <DenominationTable rows={data.denominations.filter((row) => searchAccount(row.account))} locale={language} t={t} onAccount={(account) => view("journal", account)} />}
        </TabsContent>
        <TabsContent value="reports">
          <FinancialReports key={`${selectedPeriodId}:${revision}:${modules.revision}`} profile={profile} period={selectedPeriod} journals={journals} modules={modules}
            onCatalogue={catalog ? () => openRecords(catalog.name, { kind: "catalog", returnProfile: profile, periodId: selectedPeriodId, view: "reports" }) : undefined}
            initialView={params.get("report") === "trial" ? "trial" : undefined} onPeriods={() => view("periods")} onJournals={() => view("journal")} onAccount={(account) => view("journal", account)} onAccountRecords={catalog ? (account) => openRecords(catalog.name, { kind: "catalog", returnProfile: profile, periodId: selectedPeriodId, view: "reports", account }) : undefined}
            onSettings={() => { ws.setSelectedProfile(profile); navigate("/profile-settings", { state: { tab: "modules" } }); }} />
        </TabsContent>
        <TabsContent value="journal"><AccountingJournal key={selectedPeriodId} profile={profile} period={selectedPeriod} initialJournalId={params.get("journal") ?? undefined} account={accountFilter} closing={params.get("closing") === "1"} onClearAccount={() => view("journal")} onOpenRecords={openJournalRecords} onOpenPostings={posting ? () => openRecords(posting.name, { kind: "catalog", returnProfile: profile, periodId: selectedPeriodId, view: "journal" }) : undefined} /></TabsContent>
        <TabsContent value="opening" className="space-y-3">
          {reportLoading ? <LoadingStatus label={t("accounting-loading")} /> : <>
            {data.openingError && <ErrorAlert>{data.openingError}</ErrorAlert>}{data.balancesError && <ErrorAlert>{data.balancesError}</ErrorAlert>}{data.previousError && <ErrorAlert>{data.previousError}</ErrorAlert>}
            <OpeningBalanceReview carryManual={carryManual} profile={profile} period={selectedPeriod} previous={data.previous} opening={data.opening} balances={data.book}
              canEdit={CARRY_FORWARD_TABLES.every((table) => permitsTable(auth.permissions, profile, table, "read"))}
              canChange={[CARRY_FORWARD_LINES, CARRY_FORWARD_CONDITIONS].every((table) => ["insert", "update", "delete"].every((action) => permitsTable(auth.permissions, profile, table, action)))}
              onEdit={(table) => openRecords(table, { kind: "catalog", returnProfile: profile, periodId: selectedPeriodId, view: "opening" })}
              onOpenLine={(lineId) => openRecords(CARRY_FORWARD_LINES, { kind: "catalog", returnProfile: profile, periodId: selectedPeriodId, view: "opening" }, lineId)} />
          </>}
          {carryMode && yearClosingReady && <div className="border-t pt-4">
            <YearClosing key={`${selectedPeriod.id}:${revision}:${modules.revision}`} profile={profile} period={selectedPeriod} mode={carryMode}
              canEdit={!approval.approved && ["carry_account_settings", "carry_account_rules", "carry_account_closing_rules"].every((table) => ["insert", "update", "delete"].every((action) => permitsTable(auth.permissions, profile, table, action)))}
              onJournal={(journalProfile, periodId, journalId) => navigate(accountingLocation(journalProfile, periodId, "journal", "", false, journalId))} />
          </div>}
        </TabsContent>
        <TabsContent value="periods" className="space-y-4">
          {canManage && !approval.approved && selectedPeriod.status === PERIOD_OPEN && journals.length === 0 && <div className="flex justify-end"><Button variant="outline" disabled={busy} onClick={() => void openConfigure()}>{t("accounting-edit-profile-dates")}</Button></div>}
          {reportLoading ? <LoadingStatus label={t("accounting-loading")} /> : <>
            {data.previous && <p className="text-sm">{t("accounting-previous")}: {periodLabel(data.previous)} · {t(data.previous.status === PERIOD_CLOSED ? "accounting-closed" : "accounting-open")}</p>}
            {data.previousError && <ErrorAlert>{data.previousError}</ErrorAlert>}
            <PeriodWaitingRecords profile={profile} records={data.waiting} />
            <ol className="space-y-2">
              <ClosingStep step={1} done={blockers.length === 0} action={<Button variant="outline" onClick={() => view("journal", "", true)}>{t("accounting-view-journals")}</Button>}>
                <p className="text-sm">{blockers.length > 0 ? t("accounting-open-blockers", { count: blockers.length }) : t("accounting-no-open-journals")}</p>
                {blockers.length > 0 && <ul className="max-h-48 overflow-auto text-sm">
                  {blockers.map(journal => {
                    const balance = amountOf(journal.balance);
                    return <li key={journal.journal_id}>
                      <Button type="button" variant="link" className="h-auto p-0" onClick={() => navigate(accountingLocation(profile, selectedPeriodId, "journal", "", true, journal.journal_id))}>
                        {journal.journal_name} #{journal.journal_id}
                      </Button>
                      {" · "}{isBalanced(balance) ? t("accounting-balanced-open") : journalDifference({ balance, currency: journal.currency })}
                    </li>;
                  })}
                </ul>}
              </ClosingStep>
              <ClosingStep step={2} done={!data.balancesError && !data.openingError}><div className="inline-flex items-center gap-1.5"><Button variant="outline" onClick={() => view("opening")}>{t("accounting-opening-balances")}</Button><Hint id="accounting-review-opening-help" /></div>{(data.balancesError || data.openingError) && <p className="whitespace-pre-wrap text-sm text-destructive-text">{data.balancesError || data.openingError}</p>}</ClosingStep>
              {selectedPeriod.status === PERIOD_OPEN ? <ClosingStep step={3} done={false} action={canManage && <Button disabled={busy || !!error || !!closeReason || data.waiting.length > 0} onClick={() => setConfirmAction({ kind: "close", period: selectedPeriod })}>{t("accounting-review-close")}</Button>}>{closeReason && <p className="whitespace-pre-wrap text-sm">{closeReason}</p>}</ClosingStep>
                : <ClosingStep step={3} done action={canManage && <Button variant="outline" disabled={busy || !canReopenPeriod(periods, selectedPeriod, approval.approved)} onClick={() => setConfirmAction({ kind: "reopen", period: selectedPeriod })}>{t("accounting-reopen")}</Button>}><p className="text-sm">{t("accounting-period-closed")}</p>{!canReopenPeriod(periods, selectedPeriod, approval.approved) && <p className={uiText.help}>{t(approval.approved ? "accounting-approved" : "accounting-reopen-latest-first")}</p>}</ClosingStep>}
              <ClosingStep step={4} done={approval.approved} action={canManage && !approval.approved && <Button variant="outline" disabled={busy || !allPeriodsClosed || !!error} onClick={() => setConfirmAction({ kind: "approve" })}>{t("accounting-approve")}</Button>}><p className="flex items-center gap-1.5 text-sm font-medium">{t("accounting-approval")}{!approval.approved && <Hint id="accounting-approval-help" />}</p>{approval.approved && <p className="text-sm">{t("accounting-approved-detail", { user: approval.approved_by_user_id || "—", date: formatDateTime(approval.approved_at, language) })}</p>}{!approval.approved && !allPeriodsClosed && <p className={uiText.help}>{t("accounting-approve-disabled")}</p>}</ClosingStep>
            </ol>
            {!canManage && <p className={uiText.help}>{t("accounting-manage-permission")}</p>}
          </>}
        </TabsContent>
      </SectionSwitcher>
      </>}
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
            <p role="alert" className="text-sm text-destructive-text">{error}</p>
          )}
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label htmlFor="accounting-period-type" className="flex items-center gap-1.5">{t("accounting-period-type")}{Number(periodType) === PERIOD_YEAR && <Hint id="accounting-year-length-help" />}</Label>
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
            </div>
            <div className="grid gap-2">
              <Label className="flex items-center gap-1.5">{t("accounting-previous")}<Hint id="accounting-predecessor-help" /></Label>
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
              {predecessorLoading && <p role="status" className={uiText.hint}>{t("accounting-predecessor-loading")}</p>}
              {unavailablePredecessors.length > 0 && <p role="status" className={uiText.hint}>{t("accounting-predecessor-unavailable", { profiles: unavailablePredecessors.join(", ") })}</p>}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="accounting-period-start" className="flex items-center gap-1.5">{t("accounting-start")}{Number(periodType) === PERIOD_PARTIAL && <Hint id="accounting-partial-start-help" />}</Label>
              <DatePicker
                id="accounting-period-start"
                label={t("accounting-start")}
                disabled={busy}
                value={periodStart}
                onValueChange={setPeriodStart}
              />
              {Number(periodType) !== PERIOD_PARTIAL && <p className={uiText.hint}>{t("accounting-start-help")}</p>}
            </div>
            {Number(periodType) !== PERIOD_PARTIAL && <div className="grid gap-2"><Label htmlFor="accounting-derived-end" className="flex items-center gap-1.5">{t("accounting-end")}<Hint id="accounting-derived-end-help" /></Label><Input id="accounting-derived-end" type="date" value={periodEndPreview ?? ""} readOnly /></div>}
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
              <PeriodWaitingRecords profile={profile} records={previewWaiting} />
              {previewLoading && <p>{t("accounting-fx-loading")}</p>}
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
            <p role="alert" className="text-sm text-destructive-text">{error}</p>
          )}
      </ConfirmDialog>
  </PageLayout>;
}

const SECTION_VIEW: Record<AccountingSectionId, AccountingView> = { balances: "balances", reports: "reports", journal: "journal", opening: "opening", year_closing: "opening", periods: "periods" };
const SECTION_LABEL: Record<AccountingSectionId, string> = { balances: "accounting-tab-balances", reports: "accounting-tab-reports", journal: "accounting-tab-journal", opening: "accounting-tab-opening", year_closing: "year-closing-title", periods: "accounting-tab-closing" };

function NoPeriod({ canManage, onConfigure, t }: { canManage: boolean; onConfigure: () => void; t: (key: string) => string }) {
  return <div className="space-y-3 rounded-lg border border-dashed p-6"><p className="flex items-center gap-1.5 font-medium">{t("accounting-get-started")}<Hint id="accounting-setup-help" /></p>{canManage ? <Button onClick={onConfigure}>{t("accounting-create-period")}</Button> : <p className="text-sm">{t("accounting-setup-permission")}</p>}</div>;
}
function ClosingStep({ step, done, action, children }: { step: number; done: boolean; action?: ReactNode; children: ReactNode }) {
  return <li className="flex flex-wrap items-center gap-3 rounded-md border p-3">
    {done ? <CheckCircle2 aria-hidden className="size-5 shrink-0 text-success-text" /> : <span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded-full border text-xs">{step}</span>}
    <div className="min-w-0 flex-1 space-y-1">{children}</div>
    {action}
  </li>;
}
function nextDate(value: string): string {
  return isCanonicalDate(value) ? shiftCalendarDay(value, 1) : "";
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
    const response = await accountingApi.searchJournals(profile, "", 500, token);
    journals.push(...(response.journals ?? []));
    const next = response.next_page_token ?? "";
    if (!next || seenTokens.has(next)) break;
    seenTokens.add(next); token = next;
  } while (token);
  return journals;
}

function BookBalanceTable({ rows, locale, t, onAccount }: { onAccount: (account: string) => void; rows: PeriodBalance[]; locale: string; t: (key: string, args?: any) => string }) {
  if (rows.length === 0) return <EmptyReport t={t} />;
  return (
    <div className="rounded-md border [&_[data-slot=table-container]]:max-h-[calc(100dvh-13rem)] [&_[data-slot=table-container]]:overflow-y-auto">
      <Table>
        <TableHeader className="sticky top-0 z-10 bg-background">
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
              <TableCell><Button variant="link" className="h-auto p-0" onClick={() => onAccount(row.account)}><AccountNumber value={row.account} /></Button></TableCell>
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
    <div className="rounded-md border [&_[data-slot=table-container]]:max-h-[calc(100dvh-13rem)] [&_[data-slot=table-container]]:overflow-y-auto">
      <Table>
        <TableHeader className="sticky top-0 z-10 bg-background">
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
              <TableCell><Button variant="link" className="h-auto p-0" onClick={() => onAccount(row.account)}><AccountNumber value={row.account} /></Button></TableCell>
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
