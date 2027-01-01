import { AccountNumber, useAccountLabels } from "@/modules/accounting/components/AccountNumber";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { accountingApi } from "@/modules/accounting/api";
import { recordsApi } from "@/records/api";
import { translateError, useTranslation } from "@/i18n";
import { CARRY_FORWARD_LINES, CARRY_PROBLEM_FIXED_FROM_ZERO, CARRY_PROBLEM_LEFT_BEHIND, CARRY_PROBLEM_MATCHES_NOTHING, CARRY_PROBLEM_MISSING_TARGET, CARRY_PROBLEM_QUANTITY_NOT_CARRIED, CARRY_PROBLEM_REST_CONFLICT, CARRY_PROBLEM_UNBALANCED, CARRY_PROBLEM_USED_TWICE, OPENING_FINAL, type AccountingPeriod, type CarryForward, type CarryForwardProblem } from "@/modules/accounting/lib/accounting";
import { isBalanced, periodLabel } from "@/modules/accounting/lib/accountingWorkspace";
import { carryReview, ledgerAction, removeLineReview } from "@/modules/accounting/lib/ledgerConfirmation";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { amountOf } from "@/shared/utils/money";
import { carryLineChanged, assignAccount, buildStreams, type CarryLine, type CarryLineShape, type CarrySign, type LineDraft, type SimpleLine, type Stream, type StreamEntry, type TypedLine } from "@/modules/accounting/lib/carryForwardStreams";
import { deleteCarryLine, loadCarryLines, saveCarryLine } from "@/modules/accounting/lib/carryForwardRecords";
import { AccountNumberInput } from "@/records/components/AccountNumberInput";
import { MoneySum } from "@/modules/accounting/components/MoneySum";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Badge } from "@/shared/ui/badge";
import { Hint } from "@/shared/ui/hint";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { useCarryEditor } from "./useCarryEditor";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { uiText } from "@/shared/utils/uiText";
import { uiTable } from "@/shared/utils/uiTable";

type T = (key: string, args?: Record<string, string>) => string;

/** Problems that name a predecessor account and say what of it is affected. */
const ACCOUNT_PROBLEMS = {
  [CARRY_PROBLEM_USED_TWICE]: "accounting-carry-issue-used-twice",
  [CARRY_PROBLEM_REST_CONFLICT]: "accounting-carry-issue-rest-conflict",
  [CARRY_PROBLEM_MISSING_TARGET]: "accounting-carry-issue-missing-target",
  [CARRY_PROBLEM_QUANTITY_NOT_CARRIED]: "accounting-carry-issue-quantity",
  [CARRY_PROBLEM_FIXED_FROM_ZERO]: "accounting-carry-issue-fixed-from-zero",
  [CARRY_PROBLEM_MATCHES_NOTHING]: "accounting-carry-issue-matches-nothing",
  [CARRY_PROBLEM_UNBALANCED]: "accounting-carry-issue-unbalanced",
} as const;

/** A line in plain words: what it reads, and its limits. */
function describe(line: Pick<CarryLine, "shape"> | undefined, id: string, t: T, display: (value: string) => string): string {
  const shape = line?.shape;
  if (!shape || shape.kind === "other") return t("accounting-carry-other-line", { id });
  if (shape.kind === "typed") return `${t("accounting-carry-typed")} ${shape.amount}`;
  const source = shape.source.kind === "balance-sheet" ? t("accounting-carry-source-balance-sheet")
    : shape.source.kind === "income" ? t("accounting-carry-source-income")
    : shape.source.accounts.map(display).join(", ") || "—";
  const parts = [source];
  if (shape.except.length) parts.push(t("accounting-carry-except", { accounts: shape.except.map(display).join(", ") }));
  if (shape.sign !== "any") parts.push(t(`accounting-carry-sign-${shape.sign}`));
  return parts.join(" · ");
}

function Amount({ entry, currency }: { entry: StreamEntry; currency: string }) {
  return <>{entry.amount} {currency}{entry.quantity && ` · ${entry.quantity} ${entry.denomination}`}</>;
}

/** Accounts typed one by one, each removable. */
function AccountList({ profile, accounts, draft, setDraft, onChange, label }: { profile: string; draft: string; setDraft: (value: string) => void; accounts: string[]; onChange: (accounts: string[]) => void; label: string }) {
  const { t } = useTranslation();
  const add = () => {
    const value = draft;
    if (value && !accounts.includes(value)) onChange([...accounts, value]);
    setDraft("");
  };
  return <div className="space-y-1">
    <Label>{label}</Label>
    {accounts.length > 0 && <div className="flex flex-wrap gap-1">{accounts.map((account) => <Badge key={account} variant="outline" className="gap-1">
      <AccountNumber value={account} /><button type="button" aria-label={t("common-remove")} onClick={() => onChange(accounts.filter((item) => item !== account))}>×</button>
    </Badge>)}</div>}
    <div className="flex gap-2"><AccountNumberInput profile={profile} value={draft} onChange={setDraft} /><Button type="button" variant="outline" size="sm" onClick={add}>{t("accounting-carry-add")}</Button></div>
  </div>;
}

/** Edits one line of a stream. The target is typed only for a new stream. */
function LineEditor({ profile, draft, targetEditable, busy, onSave, onCancel, onDelete }: {
  profile: string;
  draft: LineDraft;
  targetEditable: boolean;
  busy: boolean;
  onSave: (line: SimpleLine | TypedLine) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const { t } = useTranslation();
  const [line, setLine] = useState(draft.line);
  const [pendingSource, setPendingSource] = useState("");
  const [pendingException, setPendingException] = useState("");
  const pendingAccount = !!(pendingSource || pendingException);
  const dirty = pendingAccount || carryLineChanged(draft.line, line);
  useLayoutEffect(() => draft.onDirty(dirty), [dirty, draft]);
  const editLine = useDraftAction([profile, draft, line, pendingSource, pendingException, busy]);
  const [advanced, setAdvanced] = useState(draft.line.kind === "simple" && draft.line.sign !== "any");
  const [error, setError] = useState("");
  const target = line.kind === "typed" ? line.target : line.target.kind === "account" ? line.target.number : "";
  const setTarget = (number: string) => setLine(line.kind === "typed" ? { ...line, target: number } : { ...line, target: { kind: "account", number } });

  function changeKind(kind: string) {
    if (kind === (line.kind === "typed" ? "typed" : line.source.kind)) return;
    const dropsValues = line.kind === "typed" ? !!line.amount :
      !!(pendingSource || (line.source.kind === "accounts" && line.source.accounts.length)
        || (kind === "typed" && (pendingException || line.except.length || line.sign !== "any")));
    void editLine(dropsValues ? {
      title: t("accounting-carry-source"), description: t("carry-change-source-warning"),
      confirmLabel: t("common-discard"), destructive: true,
    } : null, () => {
      setPendingSource("");
      if (kind === "typed") setPendingException("");
      setLine(kind === "typed" ? { kind: "typed", amount: "", target, counterAccount: line.counterAccount }
        : { kind: "simple", counterAccount: line.counterAccount, except: line.kind === "simple" ? line.except : [], sign: line.kind === "simple" ? line.sign : "any",
          target: line.kind === "simple" ? line.target : { kind: "account", number: target },
          source: kind === "accounts" ? { kind: "accounts", accounts: [] } : { kind: kind as "balance-sheet" | "income" } });
    });
  }

  async function save() {
    if (busy || pendingAccount) return;
    if (targetEditable && !target.trim()) return setError(t("accounting-carry-need-target"));
    if (line.kind === "typed") {
      let value = "";
      return editLine(async () => {
        const amount = await accountingApi.decimalParse(line.amount.replace(/\s/g, "").replace(",", ".")).catch(() => null);
        if (!amount || amount.is_zero) { setError(t("accounting-carry-need-amount")); return false; }
        value = amount.value;
        return true;
      }, () => onSave({ ...line, amount: value, target }));
    }
    if (line.source.kind === "accounts" && line.source.accounts.length === 0) return setError(t("accounting-carry-need-account"));
    void editLine(null, () => onSave(line.target.kind === "account" ? { ...line, target: { kind: "account", number: target } } : line));
  }

  return <fieldset disabled={busy} className="min-w-0 space-y-3 rounded-md border bg-muted p-3">
    {targetEditable && <div className="space-y-1"><Label>{t("accounting-carry-target")}</Label><AccountNumberInput profile={profile} value={target} onChange={setTarget} autoFocus /></div>}
    <div className="space-y-1"><Label>{t("accounting-carry-counter-account")}</Label><AccountNumberInput profile={profile} value={line.counterAccount ?? ""} onChange={(counterAccount) => setLine({ ...line, counterAccount })} /></div>
    {(targetEditable || line.kind === "simple") && <div className="space-y-1"><Label>{t("accounting-carry-source")}</Label>
      <Select value={line.kind === "typed" ? "typed" : line.source.kind} onValueChange={changeKind}>
        <SelectTrigger className="h-8 max-w-72"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="accounts">{t("accounting-carry-source-accounts")}</SelectItem>
          <SelectItem value="balance-sheet">{t("accounting-carry-source-balance-sheet")}</SelectItem>
          <SelectItem value="income">{t("accounting-carry-source-income")}</SelectItem>
          {targetEditable && <SelectItem value="typed">{t("accounting-carry-typed")}</SelectItem>}
        </SelectContent>
      </Select>
    </div>}
    {line.kind === "typed" ? <div className="space-y-1"><Label>{t("accounting-carry-amount")}</Label>
      <Input value={line.amount} inputMode="decimal" onChange={(event) => setLine({ ...line, amount: event.target.value })} className="h-8 max-w-48" /></div>
    : <>
      {line.source.kind === "accounts" && <AccountList profile={profile} draft={pendingSource} setDraft={setPendingSource} label={t("accounting-carry-source-accounts")} accounts={line.source.accounts} onChange={(accounts) => setLine({ ...line, source: { kind: "accounts", accounts } })} />}
      <AccountList profile={profile} draft={pendingException} setDraft={setPendingException} label={t("accounting-carry-except-label")} accounts={line.except} onChange={(except) => setLine({ ...line, except })} />
      {advanced ? <div className="space-y-1"><Label>{t("accounting-carry-balance")}</Label>
        <Select value={line.sign} onValueChange={(sign) => setLine({ ...line, sign: sign as CarrySign })}>
          <SelectTrigger className="h-8 max-w-72"><SelectValue /></SelectTrigger>
          <SelectContent>{(["any", "positive", "negative"] as const).map((sign) => <SelectItem key={sign} value={sign}>{t(`accounting-carry-sign-${sign}`)}</SelectItem>)}</SelectContent>
        </Select>
      </div> : <Button type="button" variant="link" className="h-auto p-0" onClick={() => setAdvanced(true)}>{t("accounting-carry-advanced")} ›</Button>}
    </>}
    {pendingAccount && <p className={uiText.help}>{t("carry-add-pending-account")}</p>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" disabled={busy || pendingAccount} onClick={() => void save()}>{t("common-save")}</Button>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onCancel}>{t("common-cancel")}</Button>
      {onDelete && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onDelete}>{t("common-remove")}</Button>}
    </div>
  </fieldset>;
}

const newSource = (target: SimpleLine["target"]): SimpleLine => ({ kind: "simple", source: { kind: "accounts", accounts: [] }, except: [], sign: "any", target });

export function CarryForwardStreams({ profile, period, opening: initial, canEdit, onOpenLine }: {
  profile: string;
  period: AccountingPeriod;
  opening: CarryForward;
  canEdit: boolean;
  onOpenLine: (lineId: string) => void;
}) {
  const { t } = useTranslation();
  const periodId = period.id;
  const scope = periodLabel(period);
  const [opening, setOpening] = useState(initial);
  const [lines, setLines] = useState<CarryLine[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { editing, assigning, dirty, setEditing, setAssigning, finish } = useCarryEditor(profile, periodId, opening, lines, canEdit, busy);
  const [showUnchanged, setShowUnchanged] = useState<Record<string, boolean>>({});
  const guard = useGuardedAction(profile, period, initial, opening, canEdit, lines, editing, assigning, busy);

  useEffect(() => { setOpening(initial); }, [initial]);
  const reload = useCallback(async (fresh: boolean) => {
    const [loaded, next] = await Promise.all([loadCarryLines(profile), fresh ? accountingApi.listCarryForward(periodId) as Promise<CarryForward> : Promise.resolve(undefined)]);
    setLines(loaded);
    if (next) setOpening(next);
  }, [profile, periodId]);
  useEffect(() => { void reload(false).catch((cause) => setError(translateError(cause))); }, [reload]);

  async function run(action: () => Promise<void | "balance-sheet">) {
    if (busy || !canEdit) return;
    setBusy(true); setError("");
    try { finish(await action()); await reload(true); }
    catch (cause) { setError(translateError(cause)); }
    finally { setBusy(false); }
  }

  /** Carries every balance sheet account to the same account of this year. */
  async function carryBalanceSheet(transferId: string) {
    await saveCarryLine(profile, transferId, { kind: "simple", source: { kind: "balance-sheet" }, except: [], sign: "any", target: { kind: "same" } });
    return "balance-sheet" as const;
  }
  /** Starts the transfer from the previous year, with the balance sheet carried over. */
  const startCarryForward = () => guard(carryReview(scope), () => run(async () => {
    const created = await recordsApi.createRecord(profile, "carryovers", {});
    const transferId = created?.inserted_id == null ? "" : String(created.inserted_id);
    if (!transferId) throw new Error("Carry-forward transfer was saved without an id");
    await carryBalanceSheet(transferId);
  }));

  const displayAccount = useAccountLabels([
    ...(lines ?? []).flatMap((line) => [line.row.targetNumber, line.row.counterNumber, ...line.conditions.filter((condition) => condition.attribute === "account").map((condition) => condition.value)]),
    ...opening.problems.map((problem) => problem.account),
  ].filter(Boolean));

  if (!lines) return error ? <ErrorAlert>{error}</ErrorAlert> : <LoadingStatus label={t("accounting-loading")} />;

  function lineLabel(shape: CarryLineShape, id: string) {
    const source = describe({ shape }, id, t, value => value);
    if (shape.kind === "other") return source;
    const target = shape.kind === "typed" ? shape.target : shape.target.kind === "account" ? shape.target.number : t("accounting-carry-unchanged");
    const counter = shape.counterAccount ? ` · ${t("accounting-carry-counter-account")} ${shape.counterAccount}` : "";
    return `${source} → ${target}${counter}`;
  }
  function saveLine(transferId: string, line: SimpleLine | TypedLine, existing?: CarryLine) {
    const review = line.kind === "simple" ? ledgerAction(t("impact-ledger-save-mapping"),
      t("impact-ledger-mapping", { scope, id: transferId, label: lineLabel(line, "") })) : null;
    return guard(review, () => run(() => saveCarryLine(profile, transferId, line, existing)));
  }
  function removeLine(line: CarryLine) {
    return guard(removeLineReview(scope, line, lineLabel(line.shape, line.row.id)), () => run(() => deleteCarryLine(profile, line)));
  }

  const editor = (key: string, transferId: string) => editing?.key === key && <LineEditor key={`${key}:${editing.draft.line.kind}`} profile={profile} draft={editing.draft} targetEditable={editing.targetEditable} busy={busy || !canEdit}
    onCancel={() => setEditing(null)}
    onSave={(line) => void saveLine(transferId, line, editing.draft.existing)}
    onDelete={editing.draft.existing ? () => void removeLine(editing.draft.existing!) : undefined} />;

  const lineRow = (line: CarryLine, transferId: string) => {
    const shape: CarryLineShape = line.shape;
    const key = `line:${line.row.id}`;
    if (editing?.key === key) return <div key={key}>{editor(key, transferId)}</div>;
    return <div key={key} className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className={uiText.hint}>{describe(line, line.row.id, t, displayAccount)}{line.row.counterNumber && <> · {t("accounting-carry-counter-account")}: <AccountNumber value={line.row.counterNumber} /></>}</span>
      {canEdit && (shape.kind === "other"
        ? <Button type="button" variant="link" className="h-auto p-0" onClick={() => onOpenLine(line.row.id)}>{t("accounting-carry-open-record")}</Button>
        : <Button type="button" variant="link" className="h-auto p-0" disabled={busy} onClick={() => setEditing({ key, draft: { line: shape, existing: line }, targetEditable: false })}>{t("accounting-carry-edit")}</Button>)}
    </div>;
  };

  const box = (stream: Stream, transferId: string) => {
    const key = `stream:${transferId}:${stream.target}`;
    return <div key={key} className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><span className="font-semibold"><AccountNumber value={stream.target} /></span><span className="font-medium tabular-nums"><MoneySum currency={opening.currency} amounts={stream.entries.map((entry) => entry.amount)}>{(total) => `${total} ${opening.currency}`}</MoneySum></span></div>
      {stream.entries.length > 0 ? <table className="w-full text-sm"><tbody>
        {stream.entries.map((entry, index) => <tr key={`${entry.lineId}:${entry.source}:${index}`}><td className="py-0.5">{entry.source ? <AccountNumber value={entry.source} /> : t("accounting-carry-typed")}</td><td>{entry.isCounter && <Badge variant="outline">{t("accounting-carry-counter")}</Badge>}</td><td className={uiTable.numericCell}><Amount entry={entry} currency={opening.currency} /></td></tr>)}
      </tbody></table> : <p className={uiText.hint}>{t("accounting-carry-nothing-yet")}</p>}
      {stream.lines.length > 0 && <div className="space-y-1 border-t pt-2">{stream.lines.map((line) => lineRow(line, transferId))}</div>}
      {editor(`${key}:new`, transferId)}
      {canEdit && editing?.key !== `${key}:new` && <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setEditing({ key: `${key}:new`, draft: { line: newSource({ kind: "account", number: stream.target }) }, targetEditable: false })}>{t("accounting-carry-add-source")}</Button>
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setEditing({ key: `${key}:new`, draft: { line: { kind: "typed", amount: "", target: stream.target } }, targetEditable: false })}>{t("accounting-carry-add-typed")}</Button>
      </div>}
    </div>;
  };

  return <div className="space-y-4" data-dirty={dirty || undefined}>
    <h3 className="flex items-center gap-1.5 font-semibold">{t("accounting-mappings")}<Hint id="accounting-carry-streams-help" /></h3>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {assigning && dirty && !opening.problems.some(problem => problem.kind === CARRY_PROBLEM_LEFT_BEHIND
      && assigning.key === `assign:${problem.transfer_id}:${problem.account}`) && <FeedbackAlert tone="warning">
      <p>{t("carry-assignment-resolved", { account: assigning.initial, target: assigning.target || "—" })}</p>
      <Button type="button" variant="outline" disabled={busy} onClick={() => setAssigning(null)}>{t("common-discard")}</Button>
    </FeedbackAlert>}
    {opening.sources.length === 0 && <div className="space-y-2">
      <p className={uiText.help}>{t("accounting-no-explicit-assignments")}</p>
      {canEdit && <div className="flex items-center gap-1.5"><Button type="button" disabled={busy} onClick={() => void startCarryForward()}>{t("accounting-carry-start")}</Button><Hint id="accounting-carry-start-help" /></div>}
    </div>}
    {opening.sources.map((source) => {
      const transferId = source.transfer_id;
      const own = lines.filter((line) => line.row.transferId === transferId);
      const byId = new Map(own.map((line) => [line.row.id, line]));
      const view = buildStreams(own, opening.allocations.filter((allocation) => allocation.transfer_id === transferId));
      const problems = opening.problems.filter((problem) => problem.transfer_id === transferId);
      const leftBehind = problems.filter((problem) => problem.kind === CARRY_PROBLEM_LEFT_BEHIND);
      const unchangedKey = `unchanged:${transferId}`;
      const newKey = `new:${transferId}`;
      const problemText = (problem: CarryForwardProblem) => {
        const key = ACCOUNT_PROBLEMS[problem.kind as keyof typeof ACCOUNT_PROBLEMS];
        return key ? t(key, {
          account: problem.account ? displayAccount(problem.account) : "", lines: problem.line_ids.map((id) => describe(byId.get(String(id)), String(id), t, displayAccount)).join("; "),
          amount: problem.amount?.amount ?? "", currency: problem.amount?.currency ?? "", quantity: amountOf(problem.quantity), denomination: problem.denomination_currency,
        }) : "";
      };
      return <div key={transferId} className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">{source.source_profile_name || t("accounting-carry-first-year")}</span>
          <Badge variant="outline">{t(source.status === OPENING_FINAL ? "accounting-final" : "accounting-provisional")}</Badge>
          {source.conversion_rate && <span className={uiText.hint}>{t("accounting-carry-rate", { rate: source.conversion_rate })}</span>}
        </div>
        {problems.filter((problem) => problem.kind !== CARRY_PROBLEM_LEFT_BEHIND && problemText(problem)).map((problem, index) => <FeedbackAlert key={`${problem.kind}:${problem.account}:${index}`} tone="warning">{problemText(problem)}</FeedbackAlert>)}

        {leftBehind.length > 0 && <div className="space-y-2 rounded-lg border border-dashed p-3">
          <div className="font-semibold">{t("accounting-unassigned-balances")}</div>
          <div className="max-md:overflow-x-auto"><table className="w-full text-sm"><tbody>{leftBehind.map((problem) => {
            const key = `assign:${transferId}:${problem.account}`;
            return <tr key={key}><td className="py-0.5 align-top"><AccountNumber value={problem.account} /></td>
              <td className={`${uiTable.numericCell} align-top`}>{problem.amount?.amount} {problem.amount?.currency}{problem.quantity && ` · ${amountOf(problem.quantity)} ${problem.denomination_currency}`}</td>
              {canEdit && <td className="py-0.5 pl-2 text-right align-top">{assigning?.key === key
                ? <div className="ml-auto max-w-80 space-y-1"><div className="flex items-center gap-2 max-sm:flex-wrap max-sm:justify-end"><AccountNumberInput profile={profile} value={assigning.target} onChange={(target) => setAssigning({ key, target })} autoFocus />
                    <Hint id="accounting-carry-to-account-help" />
                    <Button type="button" size="sm" disabled={busy || !assigning.target.trim()} onClick={() => {
                      const plan = assignAccount(own, problem.account, assigning.target);
                      void saveLine(transferId, plan.shape, plan.line);
                    }}>{t("accounting-carry-add")}</Button>
                    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setAssigning(null)}>{t("common-cancel")}</Button></div></div>
                : <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setAssigning({ key, target: problem.account })}>{t("accounting-carry-to-account-action")}</Button>}</td>}
            </tr>;
          })}</tbody></table></div>
        </div>}

        {canEdit && own.length === 0 && <Button type="button" disabled={busy} onClick={() => void guard(
          carryReview(scope, { source: source.source_profile_name || t("accounting-carry-first-year"), id: transferId }),
          () => run(() => carryBalanceSheet(transferId)))}>{t("accounting-carry-balance-sheet-action")}</Button>}

        {opening.allocations.some((allocation) => allocation.transfer_id === transferId && allocation.is_counter) && <div className="max-md:overflow-x-auto"><table className="w-full text-sm">
          <caption className="text-left font-semibold">{t("accounting-carry-allocations")}</caption>
          <thead><tr><th className="text-left">{t("accounting-carry-source")}</th><th className="text-left">{t("accounting-carry-target")}</th><th><span className="sr-only">{t("accounting-carry-counter")}</span></th><th className="text-right">{t("accounting-carry-amount")}</th></tr></thead>
          <tbody>{opening.allocations.filter((allocation) => allocation.transfer_id === transferId).map((allocation, index) => <tr key={index}>
            <td>{allocation.source_account ? <AccountNumber value={allocation.source_account} /> : t("accounting-carry-typed")}</td>
            <td><AccountNumber value={allocation.target_account} /></td>
            <td>{allocation.is_counter && <Badge variant="outline">{t("accounting-carry-counter")}</Badge>}</td>
            <td className={uiTable.numericCell}>{amountOf(allocation.amount)} {opening.currency}{allocation.quantity && ` · ${amountOf(allocation.quantity)} ${allocation.denomination_currency}`}</td>
          </tr>)}</tbody>
        </table></div>}

        {view.streams.map((stream) => box(stream, transferId))}

        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><span className="font-semibold">{t("accounting-carry-unchanged")}</span>
            <span className="font-medium tabular-nums"><MoneySum currency={opening.currency} amounts={view.unchanged.entries.map((entry) => entry.amount)}>
              {(total) => t("accounting-carry-unchanged-count", { count: String(view.unchanged.entries.length), amount: total, currency: opening.currency })}</MoneySum></span></div>
          {view.unchanged.entries.length > 0 && <Button type="button" variant="link" className="h-auto p-0" onClick={() => setShowUnchanged({ ...showUnchanged, [transferId]: !showUnchanged[transferId] })}>{t(showUnchanged[transferId] ? "accounting-carry-hide-accounts" : "accounting-carry-show-accounts")}</Button>}
          {showUnchanged[transferId] && <div className="max-md:overflow-x-auto"><table className="w-full text-sm"><tbody>
            {view.unchanged.entries.map((entry, index) => <tr key={`${entry.lineId}:${entry.source}:${index}`}><td className="py-0.5">{entry.source}</td><td>{entry.isCounter && <Badge variant="outline">{t("accounting-carry-counter")}</Badge>}</td><td className={uiTable.numericCell}><Amount entry={entry} currency={opening.currency} /></td></tr>)}
          </tbody></table></div>}
          {view.unchanged.lines.length > 0 && <div className="space-y-1 border-t pt-2">{view.unchanged.lines.map((line) => lineRow(line, transferId))}</div>}
          {editor(unchangedKey, transferId)}
          {canEdit && editing?.key !== unchangedKey && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setEditing({ key: unchangedKey, draft: { line: newSource({ kind: "same" }) }, targetEditable: false })}>{t("accounting-carry-add-source")}</Button>}
        </div>

        {view.others.length > 0 && <div className="space-y-1 rounded-lg border p-3">
          <div className="font-semibold">{t("accounting-carry-others")}</div>
          {view.others.map((line) => lineRow(line, transferId))}
        </div>}

        {canEdit && (editing?.key === newKey ? editor(newKey, transferId)
          : <Button type="button" disabled={busy} onClick={() => setEditing({ key: newKey, draft: { line: newSource({ kind: "account", number: "" }) }, targetEditable: true })}>{t("accounting-carry-new-target")}</Button>)}
      </div>;
    })}
    {!isBalanced(amountOf(opening.opening_total)) && <FeedbackAlert tone="warning">{t("accounting-carry-not-balanced", { amount: amountOf(opening.opening_total), currency: opening.currency })}</FeedbackAlert>}
  </div>;
}
