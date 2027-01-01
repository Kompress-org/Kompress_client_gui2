import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { accountingApi } from "@/modules/accounting/api";
import { recordsApi } from "@/records/api";
import { useTranslation, translateError } from "@/i18n";
import { PERIOD_CLOSED, PERIOD_YEAR, type AccountingPeriod } from "@/modules/accounting/lib/accounting";
import { periodLabel } from "@/modules/accounting/lib/accountingWorkspace";
import { ledgerAction } from "@/modules/accounting/lib/ledgerConfirmation";
import { appliedYearClosingDraft, refreshYearClosingDraft, yearClosingDirty, yearClosingDraft, type ClosingRule, type YearClosingSubmission } from "@/modules/accounting/lib/yearClosingDraft";
import { CarryAction, CarryStatus, type CarryAccounts, type CarryRecord, type CarrySelection } from "@/modules/accounting/lib/carryAccounts";
import { accountId } from "@/modules/accounting/lib/carryForwardRecords";
import type { Money } from "@/shared/utils/money";
import { AccountNumberInput } from "@/records/components/AccountNumberInput";
import { AccountNumber } from "./AccountNumber";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Badge } from "@/shared/ui/badge";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/shared/layout/Disclosure";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { uiTable } from "@/shared/utils/uiTable";

const SETTINGS = "carry_account_settings";
const CLOSING = "carry_account_closing_rules";
const RULES = "carry_account_rules";
const statusKeys = { 1: "year-closing-closed", 2: "year-closing-left-out", 3: "year-closing-not-covered", 4: "year-closing-profit-loss", 5: "year-closing-conflict", 6: "year-closing-carried-directly" } as const;
const problemKeys = { 1: "year-closing-issue-target", 2: "year-closing-issue-closing", 3: "year-closing-issue-opening", 4: "year-closing-issue-mismatch", 5: "year-closing-issue-left", 6: "year-closing-issue-settings", 7: "year-closing-not-covered", 8: "year-closing-conflict", 9: "year-closing-partial", 10: "year-closing-issue-rules", 11: "year-closing-issue-direct" } as const;
const actionKeys = { 1: "year-closing-include", 2: "year-closing-leave-out", 3: "year-closing-carry-direct" } as const;
const nextAction = { 1: CarryAction.LeaveOut, 2: CarryAction.CarryDirect, 3: CarryAction.Include } as const;
const actionValues = { 1: "include", 2: "leave_out", 3: "carry_direct" } as const;
function MoneyText({ value }: { value: Money | null }) { return <>{value?.amount} {value?.currency}</>; }

export function YearClosing({ profile, period, revision, mode, canEdit, onJournal }: {
  profile: string; period: AccountingPeriod; revision: string; mode: "basic" | "exact"; canEdit: boolean;
  onJournal: (profile: string, period: string, journal: string) => void;
}) {
  const { t } = useTranslation();
  const [data, setData] = useState<CarryAccounts>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState<boolean>();
  const [draft, setDraft] = useState(() => yearClosingDraft());
  const { closing, opening, level, account, sourceRoot, targetRoot } = draft;
  const edit = (fields: Partial<Omit<typeof draft, "saved">>) => setDraft(current => ({ ...current, ...fields }));
  const sequence = useRef(0);
  const writing = useRef(false);
  const eligible = period.period_type === PERIOD_YEAR && !!period.previous_period_id && period.previous_period_id !== "0";
  useEffect(() => registerUnsavedDiscardHandler(() => setDraft(current => yearClosingDraft(current.saved))), []);
  useEffect(() => () => { ++sequence.current; }, []);
  const settings = data?.records[SETTINGS][0];
  const carrySettings = data?.settings;
  const frozen = data?.source?.status === PERIOD_CLOSED;
  const editable = canEdit && !frozen && period.status !== PERIOD_CLOSED;
  const disabled = busy || !editable;
  const guard = useGuardedAction(profile, period, data, disabled, draft);
  const scope = periodLabel(period);
  const otherProblems = data?.problems.filter((problem) => problem.kind !== 7 && problem.kind !== 8 && problem.kind !== 9) ?? [];
  const missingTargets = new Set(data?.problems.filter((problem) => problem.kind === 1).map((problem) => problem.account));
  const normalize = (value: string) => invoke<string>("normalize_account_number", { value });
  const run = useCallback(async (action?: () => Promise<unknown>, submitted?: YearClosingSubmission) => {
    // A parent refresh during a write is covered by the post-write reload.
    if (writing.current) return;
    const request = ++sequence.current;
    setBusy(true); setError("");
    try {
      if (action) {
        writing.current = true;
        try { await action(); } finally { writing.current = false; }
        if (request !== sequence.current) return;
        setDraft(current => appliedYearClosingDraft(current, submitted));
        if (submitted && "closing" in submitted) setSettingsOpen(undefined);
      }
      // A successful write invalidates the old preview even if refreshing fails.
      setData(undefined);
      const next = await accountingApi.listCarryAccounts(period.id);
      if (request !== sequence.current) return;
      setData(next);
      setDraft(current => refreshYearClosingDraft(current, next.settings));
    } catch (cause) { if (request === sequence.current) setError(translateError(cause)); }
    finally { if (request === sequence.current) setBusy(false); }
  }, [period.id]);
  useEffect(() => { if (eligible) void run(); }, [eligible, revision, run]);
  function remove(table: typeof CLOSING | typeof RULES, row: CarryRecord, label: string) {
    const action = t(table === CLOSING ? "impact-ledger-delete-rule" : "impact-ledger-delete-mapping");
    return guard(ledgerAction(action, t("impact-ledger-remove", { scope, label }), true),
      () => run(() => recordsApi.deleteRecord(profile, table, row.id, row.revision)));
  }
  function addClosing(what: ClosingRule) {
    if (!settings) return;
    const review = "account_type" in what ? ledgerAction(t("impact-ledger-add-rule"),
      t(what.account_type === "A" ? "impact-ledger-assets" : "impact-ledger-liabilities", { scope })) : null;
    return guard(review, () => run(async () => {
      await recordsApi.createRecord(profile, CLOSING, { settings_id: settings.id, ...what, ...("account_number" in what ? { account_number: await normalize(what.account_number) } : {}), action: "include" });
    }, what));
  }
  const selectionRows = (rows: CarrySelection[]) => <div className="max-md:overflow-x-auto"><table className="w-full text-sm"><tbody>{rows.map((row, index) => <tr key={`${row.account}:${index}`}>
    <td className="py-1"><AccountNumber value={row.account} /></td>
    <td><Badge variant="outline" title={row.deciding_rule_id === "0" ? undefined : t("year-closing-deciding-rule", { id: row.deciding_rule_id, rule: data?.closing_rules.find((rule) => rule.id === row.deciding_rule_id)?.label ?? row.deciding_rule_id })}>
      <span aria-hidden="true">{row.status === CarryStatus.NotCovered || row.status === CarryStatus.Conflict ? "⚠" : row.status === CarryStatus.Closed ? "✓" : row.status === CarryStatus.LeftOut ? "−" : row.status === CarryStatus.CarriedDirectly ? "⇄" : "↗"}</span> {t(statusKeys[row.status])}</Badge></td>
    <td className={uiTable.numericCell}><MoneyText value={row.balance} /></td>
  </tr>)}</tbody></table></div>;
  if (!eligible) return <FeedbackAlert tone="info">{t("year-closing-select-year")}</FeedbackAlert>;
  return <div className="space-y-4" data-dirty={yearClosingDirty(draft) || undefined}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">{t("year-closing-title")}</h2>
      <RefreshButton loading={busy} disabled={busy} onRefresh={() => run()} />
    </div>
    {error && <FeedbackAlert tone="warning">{error}</FeedbackAlert>}
    {busy && <p role="status">{t("accounting-loading")}</p>}
    {data && <>
      {frozen && <Badge variant="outline">{t("accounting-final")}</Badge>}
      <Disclosure open={settingsOpen ?? !data.settings} onOpenChange={setSettingsOpen} className="rounded-lg border p-3">
        <DisclosureTrigger>{t("year-closing-settings")} · {t(mode === "basic" ? "year-closing-basic" : "year-closing-exact")}</DisclosureTrigger>
        <DisclosureContent><fieldset disabled={disabled} className="grid gap-3 sm:grid-cols-3">
          <div><Label htmlFor="year-closing-account">{t("year-closing-closing-account")}</Label><AccountNumberInput id="year-closing-account" profile={data.source?.profile_name ?? ""} value={closing} onChange={closing => edit({ closing })} /></div>
          <div><Label htmlFor="year-opening-account">{t("year-closing-opening-account")}</Label><AccountNumberInput id="year-opening-account" profile={profile} value={opening} onChange={opening => edit({ opening })} /></div>
          <div><Label htmlFor="year-root-level">{t("year-closing-root-level")}</Label><Input id="year-root-level" type="number" value={level} onChange={(event) => edit({ level: event.target.value })} /></div>
          {editable && <Button disabled={busy || !closing || !opening || !level || !data.source} onClick={() => void guard(null, () => run(async () => {
            const values = { closing_account: await accountId(data.source!.profile_name, closing), opening_account: await accountId(profile, opening), root_level: level, target_period_id: period.id };
            if (settings) await recordsApi.updateRecord(profile, SETTINGS, settings.id, values, settings.revision);
            else await recordsApi.createRecord(profile, SETTINGS, values);
          }, { closing, opening, level }))}>{t("common-save")}</Button>}
        </fieldset></DisclosureContent>
      </Disclosure>
      <div className="grid gap-4 max-md:grid-cols-1 xl:grid-cols-2">
        <div className="space-y-4">
          <section className="space-y-3 rounded-lg border p-3">
            <h3 className="font-semibold">{t("year-closing-rules", { account: data.settings?.closing_account ?? "…" })}</h3>
            {editable && <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={disabled || !settings} onClick={() => void addClosing({ account_type: "A" })}>{t("year-closing-assets")}</Button>
              <Button size="sm" variant="outline" disabled={disabled || !settings} onClick={() => void addClosing({ account_type: "P" })}>{t("year-closing-liabilities")}</Button>
              <Button size="sm" variant="outline" disabled={disabled || !settings || account !== null} onClick={() => edit({ account: "" })}>{t("year-closing-add-account")}</Button>
              <Button size="sm" variant="outline" disabled={disabled || !settings || data.closing_rules.length > 0} onClick={() => void guard(
                ledgerAction(t("year-closing-copy"), t("impact-ledger-copy", { scope, source: data.source ? periodLabel(data.source) : period.previous_period_id })),
                () => run(() => accountingApi.copyCarryAccountsClosingRules(period.id)))}>{t("year-closing-copy")}</Button>
            </div>}
            {account !== null && editable && <fieldset disabled={disabled} className="flex gap-2 max-sm:flex-wrap">
              <AccountNumberInput profile={data.source?.profile_name ?? ""} value={account} onChange={account => edit({ account })} autoFocus />
              <Button disabled={!settings || !account} onClick={() => void addClosing({ account_number: account })}>{t("accounting-carry-add")}</Button>
              <Button variant="outline" onClick={() => void guard(() => confirmUnsavedChanges(!!account), () => edit({ account: null }))}>{t("common-cancel")}</Button>
            </fieldset>}
            {data.closing_rules.map((rule) => {
              const record = data.records[CLOSING].find((row) => row.id === rule.id);
              const next = nextAction[rule.action];
              return <div className="flex items-center gap-2 max-sm:flex-wrap" key={rule.id}><span className="mr-auto font-mono">{rule.label}</span>
                <Button size="sm" variant="outline" disabled={disabled || !record} onClick={() => record && void guard(
                  ledgerAction(t(actionKeys[next]), t("impact-ledger-change", { scope, label: rule.label, action: t(actionKeys[next]) })),
                  () => run(() => recordsApi.updateRecord(profile, CLOSING, record.id, { action: actionValues[next] }, record.revision)))}>{t(actionKeys[rule.action])}</Button>
                {editable && <Button size="sm" variant="outline" disabled={disabled || !record} onClick={() => record && void remove(CLOSING, record, rule.label)}>{t("year-closing-delete")}</Button>}
              </div>;
            })}
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={data.settings?.allow_partial_roots ?? false} disabled={disabled || !settings} onChange={(event) => {
              const checked = event.target.checked;
              void guard(checked ? ledgerAction(t("impact-ledger-allow-partial"), `${scope} · ${t("year-closing-partial-confirm")}`) : null,
                () => run(() => recordsApi.updateRecord(profile, SETTINGS, settings!.id, { allow_partial_roots: String(checked) }, settings!.revision)));
            }} />{t("year-closing-allow-partial")}</label>
          </section>
          <section className="space-y-2 rounded-lg border p-3">
            <h3 className="font-semibold">{t("year-closing-account-rules")}</h3>
            {data.records[RULES].map((row) => <div className="flex items-center gap-2 max-sm:flex-wrap" key={row.id}><AccountNumber value={row.data.source_root} /><span>→</span><AccountNumber value={row.data.target_root} />{editable && <Button className="ml-auto" size="sm" variant="outline" disabled={disabled} onClick={() => void remove(RULES, row, `${row.data.source_root} → ${row.data.target_root}`)}>{t("year-closing-delete")}</Button>}</div>)}
            {editable && settings && <fieldset disabled={disabled} className="flex items-end gap-2 max-sm:flex-wrap">
              <div className="min-w-0"><Label htmlFor="carry-source-root">{t("accounting-carry-source")}</Label><AccountNumberInput id="carry-source-root" profile={data.source?.profile_name ?? ""} value={sourceRoot} onChange={sourceRoot => edit({ sourceRoot })} /></div><span>→</span>
              <div className="min-w-0"><Label htmlFor="carry-target-root">{t("accounting-carry-target")}</Label><AccountNumberInput id="carry-target-root" profile={profile} value={targetRoot} onChange={targetRoot => edit({ targetRoot })} /></div>
              <Button disabled={disabled || !sourceRoot || !targetRoot} onClick={() => void guard(
                ledgerAction(t("impact-ledger-save-mapping"), t("impact-ledger-roots", { scope, from: sourceRoot, to: targetRoot })),
                () => run(async () => {
                  await recordsApi.createRecord(profile, RULES, { settings_id: settings.id, source_root: await normalize(sourceRoot), target_root: await normalize(targetRoot) });
                }, { sourceRoot, targetRoot }))}>{t("accounting-carry-add")}</Button>
            </fieldset>}
          </section>
        </div>
        <section className="space-y-3 rounded-lg border p-3" aria-label={t("year-closing-preview")}>
          <p className={`text-xl font-semibold ${data.balanced === null ? "" : data.balanced ? "text-success-text" : "text-destructive-text"}`}>{t("year-closing-would-end", { account: data.settings?.closing_account ?? "…" })} <MoneyText value={data.closing_account_balance} /></p>
          {data.not_covered_count > 0 && <FeedbackAlert tone="warning">⚠ {t("year-closing-uncovered-summary", { count: data.not_covered_count })} <MoneyText value={data.not_covered_total} /></FeedbackAlert>}
          {selectionRows(data.accounts.filter((row) => row.status === CarryStatus.NotCovered || row.status === CarryStatus.Conflict))}
          {data.partial_roots.map((root) => <FeedbackAlert tone="warning" key={root.root}>⚠ <AccountNumber value={root.root} /> · {t("year-closing-partial")}<div>{t("year-closing-closed")}: <MoneyText value={root.closed} /> · {t("year-closing-kept")}: <MoneyText value={root.kept} /></div></FeedbackAlert>)}
          <Disclosure><DisclosureTrigger>{t("year-closing-other-accounts")}</DisclosureTrigger><DisclosureContent>{selectionRows(data.accounts.filter((row) => row.status !== CarryStatus.NotCovered && row.status !== CarryStatus.Conflict))}</DisclosureContent></Disclosure>
          {otherProblems.length > 0 && <ul className="space-y-1 text-sm">{otherProblems.map((problem, index) => <li key={index}>{t(problemKeys[problem.kind])} {problem.account || problem.root} <MoneyText value={problem.amount} /></li>)}</ul>}
        </section>
      </div>
      {carrySettings && <section className="space-y-2 rounded-lg border p-3">
        <h3 className="font-semibold">{frozen ? t("year-closing-transfers", { closing: carrySettings.closing_account, opening: carrySettings.opening_account }) : t("year-closing-if-closed-now")}</h3>
        <div className="max-md:overflow-x-auto"><table className="w-full text-sm"><thead><tr>
          <th className="text-left">{t("year-closing-old-account")}</th>
          <th className="text-right">{t("year-closing-to-closing", { account: carrySettings.closing_account })}</th>
          <th className="text-left">{t("year-closing-new-account")}</th>
          <th className="text-right">{t("year-closing-to-opening", { account: carrySettings.opening_account })}</th>
          <th className="text-left">{t("year-closing-journals")}</th>
        </tr></thead>
          <tbody>{data.visible_rows.map((total) => <Fragment key={total.root}>
            {data.internal_rows.filter((row) => row.root === total.root).map((row) => <tr key={row.account}>
              <td><AccountNumber value={row.account} /></td>
              <td className={uiTable.numericCell}><MoneyText value={row.amount} /></td>
              <td>{missingTargets.has(row.target_account) && <span title={t("year-closing-issue-target")}>⚠ </span>}<AccountNumber value={row.target_account} /></td>
              <td className={uiTable.numericCell}><MoneyText value={row.opening_amount} /></td>
              <td />
            </tr>)}
            <tr className="border-b font-semibold">
              <td>{total.direct ? t("year-closing-direct-total", { closing: carrySettings.closing_account, opening: carrySettings.opening_account }) : t("year-closing-root-total", { root: total.root })}</td>
              <td className={uiTable.numericCell}><MoneyText value={total.amount} /></td>
              <td />
              <td className={uiTable.numericCell}><MoneyText value={total.opening_amount} /></td>
              <td>{total.closing_journal_id === "0" && total.opening_journal_id === "0" ? <span className="font-normal text-muted-foreground">{t("year-closing-not-posted")}</span> : <>
                {data.source && total.closing_journal_id !== "0" && <Button variant="link" onClick={() => onJournal(data.source!.profile_name, data.source!.id, total.closing_journal_id)}>{t("year-closing-closing-journal", { id: total.closing_journal_id })}</Button>}
                {total.opening_journal_id !== "0" && <Button variant="link" onClick={() => onJournal(profile, period.id, total.opening_journal_id)}>{t("year-closing-opening-journal", { id: total.opening_journal_id })}</Button>}
              </>}</td>
            </tr>
          </Fragment>)}</tbody>
        </table></div>
      </section>}
    </>}
  </div>;
}
