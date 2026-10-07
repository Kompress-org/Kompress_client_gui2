import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/components/layout/Disclosure";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useTranslation, translateError } from "@/i18n";
import { canManageAccounting, permissionsPermit, permitsTable } from "@/lib/authz";
import { CARRY_BALANCE, CARRY_MANUAL, CARRY_RESULT, PERIOD_OPEN, STATEMENT_CLASSES, type AccountingPeriod, type CarryForward, type ProfileApproval } from "@/lib/accounting";
import { accountingLocation, isBalanced, journalSources, periodLabel, profilePeriod, type ProfilePeriodState, type AccountingRecordContext, type AccountingTable } from "@/lib/accountingWorkspace";
import { openAccountingRecords } from "@/lib/accountingNavigation";
import { normalizeJournalResponse, type JournalPreview } from "@/lib/forms/journalPreview";
import { useAuth } from "@/stores/app";
import { AccountPathInput } from "@/components/records/AccountPathInput";
import { CarryValue } from "@/components/accounting/OpeningBalanceReview";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { uiText } from "@/lib/uiText";
import { ConfirmDialog } from "@/components/layout/ConfirmDialog";
import { RefreshButton } from "@/components/layout/RefreshButton";
import { LoadingStatus } from "@/components/layout/LoadingStatus";

type Action = { kind: "close-journal" } | { kind: "reopen-journal" } | { kind: "remove-rule"; ruleId: string; account: string };
const emptyOpening: CarryForward = {
  target_period_id: "0", source_period_id: "0", source_profile_name: "", currency: "", status: 0, lines: [], opening_total: "0",
  left_behind_balances: [], left_behind_quantities: [], accounts_used_twice: [], missing_target_accounts: [],
};

export function AccountingRecordTools({ profile, table, role, context, journalId, rowRevision, disabled, onBusyChange, onReload, onProfilePeriod, onReturn }: {
  profile: string;
  table: string;
  role?: AccountingTable;
  context?: AccountingRecordContext;
  journalId: string | null;
  rowRevision: number;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onReload: (id?: string) => Promise<void>;
  onReturn: (path: string) => void;
  onProfilePeriod: (state: ProfilePeriodState | null) => void;
}) {
  const { t } = useTranslation();
  const auth = useAuth();
  const navigate = useNavigate();
  const [periodState, setPeriodState] = useState<ProfilePeriodState | null>(null);
  const [previous, setPrevious] = useState<AccountingPeriod>();
  const [opening, setOpening] = useState<CarryForward>(emptyOpening);
  const [approval, setApproval] = useState<ProfileApproval>();
  const [journal, setJournal] = useState<JournalPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [journalLoading, setJournalLoading] = useState(false);
  const [error, setError] = useState("");
  const [journalError, setJournalError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [sourceAccount, setSourceAccount] = useState(context?.kind === "assignments" ? context.sourceAccount ?? "" : "");
  const [targetAccount, setTargetAccount] = useState("");
  const [valueKind, setValueKind] = useState<number>(CARRY_BALANCE);
  const [manualAmount, setManualAmount] = useState("");
  const [manualQuantity, setManualQuantity] = useState("");
  const [resultClasses, setResultClasses] = useState<number[]>([]);
  const [resultAccounts, setResultAccounts] = useState("");
  const [action, setAction] = useState<Action | null>(null);
  const hasPeriodTools = role?.kind === "catalog";
  const period = periodState?.kind === "configured" ? periodState.period : undefined;
  const periodId = period?.id ?? "";
  const canManage = canManageAccounting(auth.permissions);
  const firstYear = !!period && (!period.previous_period_id || period.previous_period_id === "0");
  const canEditAssignments = canManage && period?.status === PERIOD_OPEN && approval?.approved === false && (firstYear || !!previous);
  const kind = firstYear ? CARRY_MANUAL : valueKind;

  useEffect(() => { setAction(null); }, [periodId, journalId]);
  useEffect(() => {
    if (context?.kind === "assignments") setSourceAccount(context.sourceAccount ?? "");
  }, [context]);
  useEffect(() => {
    let cancelled = false;
    if (!role) { onProfilePeriod(null); return; }
    setPeriodState(null); onProfilePeriod(null);
    setLoading(true); setError(""); setPrevious(undefined); setOpening(emptyOpening);
    void (async () => {
      const [response, nextApproval] = await Promise.all([api.listAccountingPeriods(profile), api.getProfileApproval(profile)]);
      if (cancelled) return;
      const nextState = profilePeriod(response.periods ?? []);
      setPeriodState(nextState); onProfilePeriod(nextState); setApproval(nextApproval);
      if (nextState.kind !== "configured") return;
      const target = nextState.period;
      const [nextPrevious, nextOpening] = await Promise.all([
        target.previous_period_id && target.previous_period_id !== "0" ? api.getAccountingPeriod(target.previous_period_id) : Promise.resolve(undefined),
        role?.kind === "catalog" ? api.listCarryForward(target.id) : Promise.resolve(emptyOpening),
      ]);
      if (cancelled) return;
      setPrevious(nextPrevious); setOpening(nextOpening);
    })().catch((cause) => { if (!cancelled) setError(translateError(cause)); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [profile, table, role, refresh, rowRevision, onProfilePeriod]);

  useEffect(() => {
    let cancelled = false;
    setJournal(null); setJournalError(""); setJournalLoading(!!journalId);
    if (journalId) void api.getJournal(profile, journalId).then((response) => { if (!cancelled) setJournal(normalizeJournalResponse(response)); })
      .catch((cause) => { if (!cancelled) setJournalError(translateError(cause)); })
      .finally(() => { if (!cancelled) setJournalLoading(false); });
    return () => { cancelled = true; };
  }, [profile, journalId, rowRevision, refresh]);

  async function perform() {
    if (!action || disabled) return;
    onBusyChange(true); setError(""); setNotice("");
    try {
      if (action.kind === "remove-rule") {
        if (!period || !canEditAssignments) return;
        await api.deleteCarryForwardRule(period.id, action.ruleId);
        setNotice(t("accounting-mapping-removed"));
      } else {
        if (!journal) return;
        if (action.kind === "close-journal") await api.closeJournal(profile, journal.id);
        else await api.reopenJournal(profile, journal.id);
        await onReload();
      }
      setAction(null); setRefresh((value) => value + 1);
    } catch (cause) { setError(translateError(cause)); } finally { onBusyChange(false); }
  }
  const accountList = resultAccounts.split(",").map((account) => account.trim()).filter(Boolean);
  const ruleReady = !!targetAccount.trim() && (kind === CARRY_BALANCE ? !!sourceAccount.trim()
    : kind === CARRY_RESULT ? resultClasses.length > 0 || accountList.length > 0 : !!manualAmount.trim());
  async function assign() {
    if (!period || !canEditAssignments || disabled || !ruleReady) return;
    onBusyChange(true); setError("");
    try {
      await api.saveCarryForwardRule(period.id, {
        kind, sourceAccount: kind === CARRY_BALANCE ? sourceAccount.trim() : "",
        resultClasses: kind === CARRY_RESULT ? resultClasses : [], resultAccounts: kind === CARRY_RESULT ? accountList : [],
        manualAmount: kind === CARRY_MANUAL ? manualAmount.trim() : "", manualQuantity: kind === CARRY_MANUAL ? manualQuantity.trim() : "",
        targetAccount: targetAccount.trim(),
      });
      setSourceAccount(""); setResultClasses([]); setResultAccounts(""); setManualAmount(""); setManualQuantity(""); setTargetAccount("");
      setNotice(t("accounting-mapping-saved")); setRefresh((value) => value + 1);
    } catch (cause) { setError(translateError(cause)); } finally { onBusyChange(false); }
  }
  function openSource(source: { table: string; id: string }) {
    if (!journal || !permitsTable(auth.permissions, profile, source.table, "read")) return;
    const nextContext: AccountingRecordContext = { kind: "journal", returnProfile: context?.returnProfile ?? profile, periodId: periodId || context?.periodId || "", view: "journal", account: context?.account, closing: context?.closing, journalId: journal.id, sources: journalSources(journal.lines) };
    if (openAccountingRecords(profile, source.table, nextContext, source.id)) navigate("/record?view=form");
  }
  if (!context && !role && !journalId) return null;
  return <section className="flex h-28 flex-col gap-2 rounded-lg border bg-muted p-2">
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-sm font-medium">{t("accounting-title")}</span>
        {period && <span className="min-w-0 truncate text-xs text-muted-foreground">{periodLabel(period)} · {t(approval?.approved ? "accounting-approved" : period.status === PERIOD_OPEN ? "accounting-open-for-posting" : "accounting-closed-for-posting")}</span>}
        {role?.accountingDateColumn && <span className="min-w-0 truncate text-xs text-muted-foreground">{t("accounting-posting-date-field", { field: role.accountingDateColumn })}</span>}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2"><RefreshButton className="h-8 px-3" label={t("common-refresh")} loading={loading || journalLoading} disabled={disabled} onRefresh={() => setRefresh((value) => value + 1)} /><Button variant="outline" size="sm" onClick={() => onReturn(accountingLocation(context?.returnProfile ?? profile, periodId || context?.periodId || "", context?.view ?? "journal", context?.account, context?.closing, context?.kind === "journal" ? context.journalId : ""))}>{t("accounting-back")}</Button></div>
    </div>
    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
      {periodState?.kind === "missing" && <p className="text-xs">{t("accounting-setup-permission")}</p>}
      {periodState?.kind === "conflict" && <ErrorAlert>{t("accounting-period-conflict")}</ErrorAlert>}
      {notice && <p role="status" className="text-xs">{notice}</p>}
      {error && <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>}
      {journalError && <ErrorAlert>{journalError}</ErrorAlert>}
      {journalLoading && <LoadingStatus label={t("accounting-loading")} />}
      {journal && <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="font-medium">{journal.name} · {t(journal.closed ? "accounting-closed" : "accounting-open")}</span>
          <span>{t("accounting-debit")}: {journal.totalDebit} {journal.currency} · {t("accounting-credit")}: {journal.totalCredit} {journal.currency}</span>
          {!isBalanced(journal.balance) && <span className="text-destructive">{t("accounting-journal-difference", { amount: journal.balance, currency: journal.currency })}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {journalSources(journal.lines).map((source) => <Button key={`${source.table}:${source.id}`} variant="outline" size="sm" disabled={!permitsTable(auth.permissions, profile, source.table, "read")} onClick={() => openSource(source)}>{source.table} · {source.id}</Button>)}
          {permissionsPermit(auth.permissions, `journal:${profile}`, "update") && <Button variant="outline" size="sm" disabled={disabled || (!journal.closed && !isBalanced(journal.balance))} onClick={() => setAction({ kind: journal.closed ? "reopen-journal" : "close-journal" })}>{t(journal.closed ? "accounting-reopen-journal" : "accounting-close-journal")}</Button>}
        </div>
      </div>}
      {hasPeriodTools && <Disclosure>
        <DisclosureTrigger className="cursor-pointer text-xs font-medium">{t("accounting-mappings")}</DisclosureTrigger><DisclosureContent>
        <div className="mt-2 space-y-2">

          {loading ? <LoadingStatus label={t("accounting-loading")} /> : <>
            {previous && <p className="text-sm">{t("accounting-source-period")}: {periodLabel(previous)}</p>}
            <p className={uiText.help}>{t(firstYear ? "accounting-first-opening-help" : "accounting-record-assignments-help")}</p>
            {opening.lines.map((line) => <div key={line.rule_id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2 text-sm"><span><CarryValue line={line} sourceProfile={opening.source_profile_name} /> → {line.target_account} · {line.amount} {line.currency}</span>{canEditAssignments && <Button variant="ghost" size="sm" disabled={disabled || !!error} onClick={() => setAction({ kind: "remove-rule", ruleId: line.rule_id, account: line.target_account })}>{t("common-remove")}</Button>}</div>)}
            {canEditAssignments ? <div className="flex flex-wrap items-end gap-3">
              {!firstYear && <div className="grid gap-1"><Label>{t("accounting-carry-value-kind")}</Label><Select value={String(valueKind)} onValueChange={(value) => setValueKind(Number(value))}><SelectTrigger className="w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value={String(CARRY_BALANCE)}>{t("accounting-carry-balance-option")}</SelectItem><SelectItem value={String(CARRY_RESULT)}>{t("accounting-carry-result-option")}</SelectItem><SelectItem value={String(CARRY_MANUAL)}>{t("accounting-carry-kind-manual")}</SelectItem></SelectContent></Select></div>}
              {kind === CARRY_BALANCE && previous && <div className="grid gap-1"><Label>{t("accounting-source-account")}</Label><AccountPathInput profile={previous.profile_name} value={sourceAccount} onChange={setSourceAccount} /></div>}
              {kind === CARRY_RESULT && <>
                <div className="grid gap-1"><Label>{t("accounting-carry-result-classes")}</Label><div className="flex gap-1">{STATEMENT_CLASSES.map((statementClass) => <Button key={statementClass.value} type="button" size="sm" variant={resultClasses.includes(statementClass.value) ? "default" : "outline"} aria-pressed={resultClasses.includes(statementClass.value)}
                  onClick={() => setResultClasses((current) => current.includes(statementClass.value) ? current.filter((value) => value !== statementClass.value) : [...current, statementClass.value])}>{statementClass.code}</Button>)}</div></div>
                <div className="grid gap-1"><Label>{t("accounting-carry-result-accounts")}</Label><Input className="w-48" value={resultAccounts} onChange={(event) => setResultAccounts(event.target.value)} /></div>
              </>}
              {kind === CARRY_MANUAL && <><div className="grid gap-1"><Label>{t("accounting-manual-amount")}</Label><Input className="w-36" inputMode="decimal" value={manualAmount} onChange={(event) => setManualAmount(event.target.value)} /></div><div className="grid gap-1"><Label>{t("accounting-manual-quantity")}</Label><Input className="w-36" inputMode="decimal" value={manualQuantity} onChange={(event) => setManualQuantity(event.target.value)} /></div></>}
              <div className="grid gap-1"><Label>{t("accounting-target-account")}</Label><AccountPathInput profile={profile} value={targetAccount} onChange={setTargetAccount} /></div>
              <Button disabled={disabled || !!error || !ruleReady} onClick={() => void assign()}>{t("common-save")}</Button>
            </div>
              : <p className={uiText.help}>{t(!period ? "accounting-select-period" : !canManage ? "accounting-manage-permission" : "accounting-transfer-target-closed")}</p>}
          </>}
        </div>
      </DisclosureContent></Disclosure>}
      {disabled && <p className={uiText.hint}>{t("accounting-record-finish-edit")}</p>}
    </div>
    <ConfirmDialog
      open={action !== null}
      onOpenChange={(open) => { if (!open && !disabled) setAction(null); }}
      title={t(action?.kind === "remove-rule" ? "accounting-unmap-confirm-title" : action?.kind === "reopen-journal" ? "accounting-reopen-journal" : "accounting-close-journal")}
      description={action?.kind === "remove-rule" ? t("accounting-unmap-confirm", { account: action.account }) : t("accounting-journal-operation-help")}
      confirmLabel={t("accounting-confirm-action")}
      busy={loading}
      disabled={disabled}
      onConfirm={() => void perform()}
    >
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </ConfirmDialog>
  </section>;
}
