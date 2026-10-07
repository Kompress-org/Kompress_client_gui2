import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/components/layout/Disclosure";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useTranslation, translateError } from "@/i18n";
import { canManageAccounting, permissionsPermit, permitsTable } from "@/lib/authz";
import { CARRY_BALANCE, CARRY_MANUAL, PERIOD_OPEN, type AccountingPeriod, type CarryForward, type ProfileApproval } from "@/lib/accounting";
import { accountingLocation, isBalanced, journalSources, periodLabel, profilePeriod, transferBlock, type ProfilePeriodState, type AccountingRecordContext, type AccountingTable } from "@/lib/accountingWorkspace";
import { openAccountingRecords } from "@/lib/accountingNavigation";
import { normalizeJournalResponse, type JournalPreview } from "@/lib/forms/journalPreview";
import { useAuth } from "@/stores/app";
import { AccountPathInput } from "@/components/records/AccountPathInput";
import { CarryValue } from "@/components/accounting/OpeningBalanceReview";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { uiText } from "@/lib/uiText";
import { ConfirmDialog } from "@/components/layout/ConfirmDialog";
import { RefreshButton } from "@/components/layout/RefreshButton";
import { LoadingStatus } from "@/components/layout/LoadingStatus";

type Action = { kind: "generate" } | { kind: "close-journal" } | { kind: "reopen-journal" } | { kind: "remove-rule"; ruleId: string; account: string };
const emptyOpening: CarryForward = {
  target_period_id: "0", source_period_id: "0", source_profile_name: "", currency: "", status: 0, lines: [], opening_total: "0",
  left_behind_balances: [], left_behind_quantities: [], accounts_used_twice: [], missing_target_accounts: [],
};

export function AccountingRecordTools({ profile, table, role, context, journalId, rowRevision, disabled, onBusyChange, onReload, onProfilePeriod, onNewOpening, onReturn }: {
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
  onNewOpening: () => void;
}) {
  const { t } = useTranslation();
  const auth = useAuth();
  const navigate = useNavigate();
  const [periodState, setPeriodState] = useState<ProfilePeriodState | null>(null);
  const [previous, setPrevious] = useState<AccountingPeriod>();
  const [opening, setOpening] = useState<CarryForward>(emptyOpening);
  const [approval, setApproval] = useState<ProfileApproval>();
  const [journal, setJournal] = useState<JournalPreview | null>(null);
  const [rowIds, setRowIds] = useState<string[]>([]);
  const [rowCount, setRowCount] = useState(0);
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
  const [action, setAction] = useState<Action | null>(null);
  const hasPeriodTools = role?.kind === "transfer" || role?.kind === "catalog";
  const period = periodState?.kind === "configured" ? periodState.period : undefined;
  const periodId = period?.id ?? "";
  const canManage = canManageAccounting(auth.permissions);
  const canGenerate = permissionsPermit(auth.permissions, `journal:${profile}`, "insert");
  const canEditAssignments = canManage && period?.status === PERIOD_OPEN && !!previous && approval?.approved === false;
  const generationBlock = transferBlock(period, previous, rowCount > 0, canGenerate);
  const blockCopy = generationBlock === "no-predecessor" ? "accounting-transfer-no-predecessor"
    : generationBlock === "target-closed" ? "accounting-transfer-target-closed"
      : generationBlock === "source-unavailable" ? "accounting-source-unavailable"
        : generationBlock === "source-open" ? "accounting-transfer-source-open"
          : generationBlock === "already-generated" ? "accounting-transfer-already-generated"
            : generationBlock === "permission" ? "accounting-transfer-no-insert" : null;

  useEffect(() => { setAction(null); }, [periodId, journalId]);
  useEffect(() => {
    if (context?.kind === "assignments") setSourceAccount(context.sourceAccount ?? "");
  }, [context]);
  useEffect(() => {
    let cancelled = false;
    if (!role) { onProfilePeriod(null); return; }
    setPeriodState(null); onProfilePeriod(null);
    setLoading(true); setError(""); setPrevious(undefined); setOpening(emptyOpening); setRowIds([]); setRowCount(0);
    void (async () => {
      const [response, nextApproval] = await Promise.all([api.listAccountingPeriods(profile), api.getProfileApproval(profile)]);
      if (cancelled) return;
      const nextState = profilePeriod(response.periods ?? []);
      setPeriodState(nextState); onProfilePeriod(nextState); setApproval(nextApproval);
      if (nextState.kind !== "configured") return;
      const target = nextState.period;
      const [nextPrevious, nextOpening, transfer] = await Promise.all([
        target.previous_period_id && target.previous_period_id !== "0" ? api.getAccountingPeriod(target.previous_period_id) : Promise.resolve(undefined),
        role?.kind === "catalog" ? api.listCarryForward(target.id) : Promise.resolve(emptyOpening),
        role?.kind === "transfer" && role.targetPeriodColumn ? api.searchTableByColumn(profile, table, role.targetPeriodColumn, target.id, 500) : Promise.resolve(null),
      ]);
      if (cancelled) return;
      setPrevious(nextPrevious); setOpening(nextOpening);
      setRowIds((transfer?.hits ?? []).map((hit) => String(hit.id))); setRowCount(transfer?.total_count ?? 0);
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
      if (action.kind === "generate") {
        if (!period || !previous || generationBlock || !role?.targetPeriodColumn) return;
        const result = await api.generateAccountingTransfer(profile, table, previous.id, period.id);
        setNotice(t("accounting-transfer-generated", { count: result.generated_row_count }));
        const response = await api.searchTableByColumn(profile, table, role.targetPeriodColumn, period.id, 1);
        await onReload(response.hits?.[0] ? String(response.hits[0].id) : undefined);
      } else if (action.kind === "remove-rule") {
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
  const balanceValue = valueKind === CARRY_BALANCE;
  const ruleReady = !!targetAccount.trim() && (balanceValue ? !!sourceAccount.trim() : !!manualAmount.trim());
  async function assign() {
    if (!period || !canEditAssignments || disabled || !ruleReady) return;
    onBusyChange(true); setError("");
    try {
      await api.saveCarryForwardRule(period.id, {
        kind: valueKind, sourceAccount: balanceValue ? sourceAccount.trim() : "", manualAmount: balanceValue ? "" : manualAmount.trim(),
        manualQuantity: balanceValue ? "" : manualQuantity.trim(), targetAccount: targetAccount.trim(),
      });
      setSourceAccount(""); setManualAmount(""); setManualQuantity(""); setTargetAccount(""); setNotice(t("accounting-mapping-saved")); setRefresh((value) => value + 1);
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
        <DisclosureTrigger className="cursor-pointer text-xs font-medium">{t(role?.kind === "transfer" ? "accounting-prepare-opening" : "accounting-mappings")}</DisclosureTrigger><DisclosureContent>
        <div className="mt-2 space-y-2">

          {loading ? <LoadingStatus label={t("accounting-loading")} /> : <>
            {previous && <p className="text-sm">{t("accounting-source-period")}: {periodLabel(previous)}</p>}
            {role?.kind === "transfer" ? <>
              <p className={uiText.help}>{t("accounting-record-transfer-help")}</p>
              {blockCopy && period?.previous_period_id !== "0" && <p className="text-sm">{t(blockCopy)}</p>}
              {period && (!period.previous_period_id || period.previous_period_id === "0") && <p className="text-sm">{t("accounting-first-opening-help")}</p>}
              {previous?.status === PERIOD_OPEN && rowCount > 0 && <FeedbackAlert tone="info">{t("accounting-opening-source-reopened")}</FeedbackAlert>}
              {period && <Button variant="outline" disabled={disabled || period.status !== PERIOD_OPEN || approval?.approved !== false || !permitsTable(auth.permissions, profile, table, "insert")} onClick={onNewOpening}>{t("accounting-add-opening-record")}</Button>}
              {!role.targetPeriodColumn && <p className="text-sm text-destructive">{t("accounting-transfer-metadata-missing")}</p>}
              {period?.previous_period_id && period.previous_period_id !== "0" && <Button disabled={disabled || !!error || !!generationBlock || approval?.approved !== false || !role.targetPeriodColumn} onClick={() => setAction({ kind: "generate" })}>{t("accounting-prepare-opening")}</Button>}
              {rowIds.length > 0 && <div className="flex flex-wrap items-center gap-2"><Label>{t("accounting-transfer-records")}</Label><Select value="" onValueChange={(id) => void onReload(id)} disabled={disabled}><SelectTrigger className="w-52"><SelectValue placeholder={t("accounting-select-transfer-record")} /></SelectTrigger><SelectContent>{rowIds.map((id) => <SelectItem key={id} value={id}>{t("accounting-record-number", { id })}</SelectItem>)}</SelectContent></Select><span className={uiText.hint}>{t("accounting-preview-limit", { shown: rowIds.length, total: rowCount })}</span></div>}
            </> : <>
              <p className={uiText.help}>{t("accounting-record-assignments-help")}</p>
              {opening.lines.map((line) => <div key={line.rule_id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2 text-sm"><span><CarryValue line={line} sourceProfile={opening.source_profile_name} /> → {line.target_account} · {line.amount} {line.currency}</span>{canEditAssignments && <Button variant="ghost" size="sm" disabled={disabled || !!error} onClick={() => setAction({ kind: "remove-rule", ruleId: line.rule_id, account: line.target_account })}>{t("common-remove")}</Button>}</div>)}
              {canEditAssignments ? <div className="flex flex-wrap items-end gap-3">
                <div className="grid gap-1"><Label>{t("accounting-carry-value-kind")}</Label><Select value={String(valueKind)} onValueChange={(value) => setValueKind(Number(value))}><SelectTrigger className="w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value={String(CARRY_BALANCE)}>{t("accounting-carry-balance-option")}</SelectItem><SelectItem value={String(CARRY_MANUAL)}>{t("accounting-carry-kind-manual")}</SelectItem></SelectContent></Select></div>
                {balanceValue ? <div className="grid gap-1"><Label>{t("accounting-source-account")}</Label><AccountPathInput profile={previous!.profile_name} value={sourceAccount} onChange={setSourceAccount} /></div>
                  : <><div className="grid gap-1"><Label>{t("accounting-manual-amount")}</Label><Input className="w-36" inputMode="decimal" value={manualAmount} onChange={(event) => setManualAmount(event.target.value)} /></div><div className="grid gap-1"><Label>{t("accounting-manual-quantity")}</Label><Input className="w-36" inputMode="decimal" value={manualQuantity} onChange={(event) => setManualQuantity(event.target.value)} /></div></>}
                <div className="grid gap-1"><Label>{t("accounting-target-account")}</Label><AccountPathInput profile={profile} value={targetAccount} onChange={setTargetAccount} /></div>
                <Button disabled={disabled || !!error || !ruleReady} onClick={() => void assign()}>{t("common-save")}</Button>
              </div>
                : <p className={uiText.help}>{t(!period ? "accounting-select-period" : !previous ? "accounting-transfer-no-predecessor" : !canManage ? "accounting-manage-permission" : "accounting-transfer-target-closed")}</p>}
            </>}
          </>}
        </div>
      </DisclosureContent></Disclosure>}
      {disabled && <p className={uiText.hint}>{t("accounting-record-finish-edit")}</p>}
    </div>
    <ConfirmDialog
      open={action !== null}
      onOpenChange={(open) => { if (!open && !disabled) setAction(null); }}
      title={t(action?.kind === "generate" ? "accounting-generate-confirm-title" : action?.kind === "remove-rule" ? "accounting-unmap-confirm-title" : action?.kind === "reopen-journal" ? "accounting-reopen-journal" : "accounting-close-journal")}
      description={action?.kind === "generate" ? t("accounting-generate-confirm", { table }) : action?.kind === "remove-rule" ? t("accounting-unmap-confirm", { account: action.account }) : t("accounting-journal-operation-help")}
      confirmLabel={t("accounting-confirm-action")}
      busy={loading}
      disabled={disabled}
      onConfirm={() => void perform()}
    >
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </ConfirmDialog>
  </section>;
}
