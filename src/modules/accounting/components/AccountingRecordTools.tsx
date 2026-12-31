import type { RowRevision } from "@/records/lib/rowRevision";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { accountingApi } from "@/modules/accounting/api";
import { useTranslation, translateError } from "@/i18n";
import { permissionsPermit, permitsTable } from "@/auth/authz";
import { PERIOD_OPEN, type ProfileApproval } from "@/modules/accounting/lib/accounting";
import { accountingLocation, isBalanced, journalSources, periodLabel, profilePeriod, type ProfilePeriodState, type AccountingRecordContext, type AccountingTable } from "@/modules/accounting/lib/accountingWorkspace";
import { openAccountingRecords } from "@/modules/accounting/lib/accountingNavigation";
import { journalDifference, journalSideLabel, normalizeJournalResponse, type JournalPreview } from "@/modules/accounting/lib/journalPreview";
import { useAuth } from "@/auth/store";
import { inActiveProfile } from "@/workspace/profile_switch/activeProfile";
import { canOpenRecord, openInProfile } from "@/workspace/profile_switch/profileSwitch";
import { useWorkspace } from "@/workspace/store";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { uiText } from "@/shared/utils/uiText";
import { ConfirmDialog } from "@/shared/layout/ConfirmDialog";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";

type Action = { kind: "close-journal" } | { kind: "reopen-journal" };

export function AccountingRecordTools({ profile, table, role, context, journalId, rowRevision, refreshKey, disabled, onBusyChange, onReload, onProfilePeriod, onReturn }: {
  profile: string;
  table: string;
  role?: AccountingTable;
  context?: AccountingRecordContext;
  journalId: string | null;
  rowRevision: RowRevision;
  refreshKey: number;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onReload: (id?: string) => Promise<void>;
  onReturn: (path: string) => void;
  onProfilePeriod: (state: ProfilePeriodState | null) => void;
}) {
  const { t } = useTranslation();
  const auth = useAuth();
  const navigate = useNavigate();
  const [profileData, setProfileData] = useState<{ profile: string; periodState: ProfilePeriodState; approval: ProfileApproval } | null>(null);
  const [journalResult, setJournalResult] = useState<{ key: string; journal: JournalPreview | null; error: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [action, setAction] = useState<Action | null>(null);
  const hasRole = !!role;
  const inScope = useWorkspace((state) => inActiveProfile(profile, state.selectedProfile));
  const currentProfileData = hasRole && profileData?.profile === profile ? profileData : null;
  const periodState = currentProfileData?.periodState ?? null;
  const approval = currentProfileData?.approval;
  const period = periodState?.kind === "configured" ? periodState.period : undefined;
  const periodId = period?.id ?? "";
  const journalKey = journalId ? JSON.stringify([profile, journalId]) : "";
  const currentJournal = journalResult?.key === journalKey ? journalResult : null;
  const journal = currentJournal?.journal ?? null;
  const journalLoading = !!journalKey && !currentJournal;
  const journalError = currentJournal?.error ?? "";

  useEffect(() => { setAction(null); }, [profile, periodId, journalId]);
  useEffect(() => {
    if (!hasRole) onProfilePeriod(null);
    else if (periodState) onProfilePeriod(periodState);
  }, [profile, table, hasRole, periodState, onProfilePeriod]);
  useEffect(() => {
    if (!hasRole) { setProfileData(null); setLoading(false); setError(""); return; }
    // Hidden with its record after a switch. Loaded again when the person returns to this profile.
    if (!inScope) return;
    let cancelled = false;
    setProfileData((current) => current?.profile === profile ? current : null);
    setLoading(true); setError("");
    void (async () => {
      const [response, nextApproval] = await Promise.all([accountingApi.listAccountingPeriods(profile), accountingApi.getProfileApproval(profile)]);
      if (cancelled) return;
      setProfileData({ profile, periodState: profilePeriod(response.periods ?? []), approval: nextApproval });
    })().catch((cause) => { if (!cancelled) setError(translateError(cause)); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [profile, hasRole, inScope, refresh, refreshKey]);

  useEffect(() => {
    if (!journalId) { setJournalResult(null); return; }
    if (!inScope) return;
    let cancelled = false;
    setJournalResult((current) => current?.key === journalKey ? current : null);
    void accountingApi.getJournal(profile, journalId).then((response) => {
      if (!cancelled) setJournalResult({ key: journalKey, journal: normalizeJournalResponse(response), error: "" });
    }).catch((cause) => {
      if (!cancelled) setJournalResult((current) => ({
        key: journalKey, journal: current?.key === journalKey ? current.journal : null, error: translateError(cause),
      }));
    });
    return () => { cancelled = true; };
  }, [profile, journalId, journalKey, inScope, rowRevision, refresh, refreshKey]);

  async function perform() {
    if (!action || disabled) return;
    onBusyChange(true); setError("");
    try {
      if (!journal) return;
      if (action.kind === "close-journal") await accountingApi.closeJournal(profile, journal.id);
      else await accountingApi.reopenJournal(profile, journal.id);
      await onReload();
      setAction(null); setRefresh((value) => value + 1);
    } catch (cause) { setError(translateError(cause)); } finally { onBusyChange(false); }
  }
  async function openSource(source: { table: string; id: string }) {
    if (!journal || !canOpenRecord(profile, source.table, source.id)) return;
    const nextContext: AccountingRecordContext = { kind: "journal", returnProfile: context?.returnProfile ?? profile, periodId: periodId || context?.periodId || "", view: "journal", account: context?.account, closing: context?.closing, journalId: journal.id, sources: journalSources(journal.lines) };
    if (await openInProfile(profile, () => openAccountingRecords(profile, source.table, nextContext, source.id))) navigate("/record?view=form");
  }
  // The period above is still loaded for save checks; the strip is only for rows opened from Accounting.
  if (!context) return null;
  return <section className="flex h-28 flex-col gap-2 rounded-lg border bg-muted p-2 max-md:h-auto max-md:max-h-64">
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-sm font-medium">{t("accounting-title")}</span>
        {period && <span className="min-w-0 truncate text-xs text-muted-foreground">{periodLabel(period)} · {t(approval?.approved ? "accounting-approved" : period.status === PERIOD_OPEN ? "accounting-open-for-posting" : "accounting-closed-for-posting")}</span>}
        {role?.accountingDateColumn && <span className="min-w-0 truncate text-xs text-muted-foreground">{t("accounting-posting-date-field", { field: role.accountingDateColumn })}</span>}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2"><Button variant="outline" size="sm" className="[@media(pointer:coarse)]:min-h-11" onClick={() => onReturn(accountingLocation(context?.returnProfile ?? profile, periodId || context?.periodId || "", context?.view ?? "journal", context?.account, context?.closing, context?.kind === "journal" ? context.journalId : ""))}>{t("accounting-back")}</Button></div>
    </div>
    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
      {periodState?.kind === "missing" && <p className="text-xs">{t("accounting-setup-permission")}</p>}
      {periodState?.kind === "conflict" && <ErrorAlert>{t("accounting-period-conflict")}</ErrorAlert>}
      {error && <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>}
      {journalError && <ErrorAlert>{journalError}</ErrorAlert>}
      {journalLoading && <LoadingStatus label={t("accounting-loading")} />}
      {journal && <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="font-medium">{journal.name} · {t(journal.closed ? "accounting-closed" : "accounting-open")}</span>
          <span>{t("accounting-debit")}: {journal.totalDebit} {journal.currency} · {t("accounting-credit")}: {journal.totalCredit} {journal.currency}</span>
          {!isBalanced(journal.balance) && <span className="text-destructive-text">{journalDifference(journal)}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isBalanced(journal.balance) && <details className="w-full text-xs">
            <summary className="cursor-pointer font-medium">{t("accounting-inspect-lines")}</summary>
            <ul className="divide-y">
              {journal.lines.map(line => <li key={line.id} className="flex flex-wrap justify-between gap-2 py-1">
                <span>{line.account} · {journalSideLabel(line.side)}</span>
                <span className="tabular-nums">{line.originalAmount && line.originalCurrency && line.originalCurrency !== journal.currency
                  && <>{line.originalAmount} {line.originalCurrency} → </>}{line.amount} {journal.currency}</span>
              </li>)}
            </ul>
          </details>}
          {journalSources(journal.lines).map((source) => <Button key={`${source.table}:${source.id}`} variant="outline" size="sm" className="[@media(pointer:coarse)]:min-h-11" disabled={!permitsTable(auth.permissions, profile, source.table, "read")} onClick={() => void openSource(source)}>{source.table} · {source.id}</Button>)}
          {permissionsPermit(auth.permissions, `journal:${profile}`, "update") && <Button variant="outline" size="sm" className="[@media(pointer:coarse)]:min-h-11" disabled={disabled || (!journal.closed && !isBalanced(journal.balance))} onClick={() => setAction({ kind: journal.closed ? "reopen-journal" : "close-journal" })}>{t(journal.closed ? "accounting-reopen-journal" : "accounting-close-journal")}</Button>}
        </div>
      </div>}
      {disabled && <p className={uiText.hint}>{t("accounting-record-finish-edit")}</p>}
    </div>
    <ConfirmDialog
      open={action !== null}
      onOpenChange={(open) => { if (!open && !disabled) setAction(null); }}
      title={t(action?.kind === "reopen-journal" ? "accounting-reopen-journal" : "accounting-close-journal")}
      description={t("accounting-journal-operation-help")}
      confirmLabel={t("accounting-confirm-action")}
      busy={loading}
      disabled={disabled}
      onConfirm={() => void perform()}
    >
      {error && <p role="alert" className="text-sm text-destructive-text">{error}</p>}
    </ConfirmDialog>
  </section>;
}
