import { unlockWithReview } from "@/records/components/OwnerMoveReview";
import { amountOf } from "@/shared/utils/money";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { accountingApi } from "@/modules/accounting/api";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { useTranslation, translateError } from "@/i18n";
import { useAuth } from "@/auth/store";
import { canOpenRecord, chooseProfile, openInProfile } from "@/workspace/profile_switch/profileSwitch";
import { useWorkspace } from "@/workspace/store";
import { permitsTable } from "@/auth/authz";
import { formatTemporal } from "@/shared/temporal/temporal";
import { confirmDiscardUnsavedChanges, preparePageReview, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { settingsImpact, setupReview } from "@/modules/accounting/lib/ledgerConfirmation";
import * as book from "@/modules/accounting/lib/singleEntryAccounting";
import { addStandardLines, newLine, revaluationRule, sectionLines, standardCategories, standardClasses, standardLineId, standardLineLabel, standardLines, standardTransitLine, type BookEditor } from "@/modules/accounting/lib/singleEntryDrafts";
import { SingleEntryEditor } from "@/modules/accounting/components/SingleEntryEditor";
import { SingleEntryComparativesEditor } from "./SingleEntryComparativesEditor";
import { SingleEntryCountEditor } from "./SingleEntryCountEditor";
import { PageLayout } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { useConfirm } from "@/shared/layout/ConfirmDialogProvider";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Hint } from "@/shared/ui/hint";

const empty: book.Workspace = { accounting_currency: "", settings: null, comparatives: null, periods: [], cash_accounts: [], postings: [], obligations: [], register_items: [], inventory_counts: [], categories: [], classes: [], revaluation_rules: [], form_lines: [] };
const selectClass = "h-9 rounded-md border bg-background px-2 text-sm";
type Section = "journal" | "obligations" | "accounts" | "categories" | "classes" | "form" | "registers" | "books" | "statements";

function workspacePeriod(workspace: book.Workspace, periodId: string) {
  return periodId ? workspace.periods.find(period => period.id === periodId) : workspace.periods.at(-1);
}

async function loadPreview(profile: string, periodId: string) {
  const request = { profile_name: profile, period_id: periodId };
  const [statements, summary, checklist] = await Promise.all([accountingApi.singleEntryGetStatements(request), accountingApi.singleEntryGetBookSummary(request), accountingApi.singleEntryGetClosingChecklist(request)]);
  return { periodId, statements, summary, checklist };
}

function Grid({ headings, rows }: { headings: string[]; rows: { key: string; cells: ReactNode[] }[] }) {
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{headings.map((heading, i) => <th className="border-b p-2" key={i}>{heading}</th>)}</tr></thead><tbody>{rows.map(row => <tr key={row.key}>{row.cells.map((cell, i) => <td className="border-b p-2 align-top" key={i}>{cell}</td>)}</tr>)}</tbody></table></div>;
}
export function SingleEntryWorkspace({ profile, profiles }: { profile: string; profiles: string[] }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const session = useWorkspaceSession();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [loaded, setLoaded] = useState<{ session: typeof session; profile: string; periodId: string; workspace: book.Workspace; tables: { id: string; name: string }[] }>();
  const [params] = useSearchParams();
  const openingPeriods = params.get("view") === "periods";
  const [periodId, setPeriodId] = useState(openingPeriods ? params.get("period") ?? "" : "");
  const [section, setSection] = useState<Section>(openingPeriods ? "statements" : "journal");
  const [editor, setEditor] = useState<BookEditor | null>(null);
  const [comparatives, setComparatives] = useState(false);
  const [previewData, setPreviewData] = useState<Awaited<ReturnType<typeof loadPreview>>>();
  const [counting, setCounting] = useState(false);
  const [reopen, setReopen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const saving = useRef(false);
  const alive = useRef(true);
  const sequence = useRef(0);
  const loadedProfile = loaded && loaded.session === session && loaded.profile === profile ? loaded : undefined;
  const current = loadedProfile?.periodId === periodId ? loadedProfile : undefined;
  const workspace = current?.workspace ?? empty;
  const tables = current?.tables ?? [];
  const loading = !session || (pending && !current);
  const busy = pending || actionBusy;
  const period = workspacePeriod(workspace, periodId);
  const currentPreview = previewData?.periodId === period?.id ? previewData : undefined;
  const statements = currentPreview?.statements;
  const summary = currentPreview?.summary;
  const checklist = currentPreview?.checklist;
  const open = period?.state === book.PeriodState.Open;
  const may = (table: string, action: string) => permitsTable(auth.permissions, profile, `single_entry_${table}`, action);
  const canPost = may("postings", "insert");
  const entryBlocked = editor?.kind === "obligation" ? !open || !may("obligations", editor.obligation ? "update" : "insert")
    : (editor?.kind === "posting" || editor?.kind === "reverse" || editor?.kind === "revalue") && (!open || !canPost);
  const guard = useGuardedAction(profile, session, auth.permissions, workspace, periodId, editor, comparatives, counting, reopen, reason, busy, section);
  const changed = () => { setPending(true); setRevision(value => value + 1); };
  useEffect(() => { alive.current = true; return () => { alive.current = false; sequence.current++; }; }, []);
  useEffect(() => registerUnsavedDiscardHandler(() => { setReopen(false); setReason(""); }), []);
  useEffect(() => {
    if (!session) return;
    const request = ++sequence.current;
    const isCurrent = () => request === sequence.current && session.isCurrent();
    setPending(true); setError("");
    if (!current) setPreviewData(undefined);
    void Promise.all([accountingApi.singleEntryGetWorkspace({ profile_name: profile, period_id: periodId }), session.tableCatalog(profile).fetch()]).then(async ([workspace, catalog]) => {
      if (!isCurrent()) return;
      setLoaded({ session, profile, periodId, workspace, tables: catalog.flatMap(table => table.id != null && table.name ? [{ id: String(table.id), name: table.name }] : []) });
      const nextPeriod = workspacePeriod(workspace, periodId);
      if (nextPeriod && ((current && previewData?.periodId === nextPeriod.id) || (!current && openingPeriods))) {
        const nextPreview = await loadPreview(profile, nextPeriod.id);
        if (isCurrent()) setPreviewData(nextPreview);
      } else {
        setPreviewData(undefined);
      }
    }).catch(cause => {
      if (isCurrent()) { setPreviewData(undefined); setError(translateError(cause)); }
    }).finally(() => { if (isCurrent()) setPending(false); });
    return () => { sequence.current++; };
  }, [session, profile, periodId, revision]);
  async function save(operation: () => Promise<unknown>) {
    if (!session?.isCurrent() || saving.current || pending) return;
    saving.current = true; setActionBusy(true); setError("");
    try {
      if (await operation() === null || !session.isCurrent()) return;
      useWorkspace.getState().bumpRecordDataRevision();
      if (!alive.current) return;
      if (editor?.kind === "period") setPeriodId("");
      setEditor(null); setComparatives(false); setCounting(false); setReopen(false); setReason(""); changed();
    } catch (cause) { if (alive.current && session.isCurrent()) setError(translateError(cause)); }
    finally { saving.current = false; if (alive.current) setActionBusy(false); }
  }
  async function edit(value: BookEditor) {
    if (!await confirmDiscardUnsavedChanges()) return;
    setComparatives(false); setCounting(false); setReopen(false); setEditor(value); setError("");
  }
  async function preview() {
    if (!session?.isCurrent() || !period || saving.current) return;
    const request = sequence.current;
    if (!await confirmDiscardUnsavedChanges() || !session.isCurrent() || request !== sequence.current || saving.current) return;
    saving.current = true; setActionBusy(true); setError("");
    try {
      const nextPreview = await loadPreview(profile, period.id);
      if (request === sequence.current && session.isCurrent()) { setPreviewData(nextPreview); setSection(section === "books" ? "books" : "statements"); }
    } catch (cause) { if (request === sequence.current && session.isCurrent()) setError(translateError(cause)); }
    finally { saving.current = false; if (alive.current) setActionBusy(false); }
  }
  function source(value: book.SourceRecord | null) {
    if (!value) return "—";
    const table = tables.find(table => table.id === value.table_id);
    if (!table) return `${value.table_id} / ${value.record_id} · ${t("single-entry-revision")} ${value.revision}`;
    const label = `${table.name} / ${value.record_id} · ${t("single-entry-revision")} ${value.revision}`;
    if (!canOpenRecord(profile, table.name, value.record_id)) return label;
    return <Button type="button" variant="link" className="h-auto p-0" onClick={() => {
      void openInProfile(profile, () => useWorkspace.getState().openExactRecord(profile, table.name, value.record_id), confirmDiscardUnsavedChanges)
        .then(opened => { if (opened) navigate("/record"); });
    }}>{label}</Button>;
  }
  function item(line: book.PostingLine) {
    switch (line.target) {
      case book.LineTarget.CashAccount: { const account = workspace.cash_accounts.find(value => value.id === line.item_id); return account ? `${account.name} · ${account.currency}` : line.item_id; }
      case book.LineTarget.Obligation: { const obligation = workspace.obligations.find(value => value.id === line.item_id); return obligation ? `${obligation.document_number} · ${obligation.counterparty}` : line.item_id; }
      case book.LineTarget.RegisterItem: { const value = workspace.register_items.find(value => value.id === line.item_id); return value ? `${value.reference} ${value.name}`.trim() : line.item_id; }
      case book.LineTarget.Transit: return line.transfer_reference;
      case book.LineTarget.Category: return workspace.categories.find(value => value.id === line.category_id)?.name ?? line.category_id;
    }
  }
  const reversible = (posting: book.Posting) => posting.kind !== book.PostingKind.Reversal && !posting.closes_posting_id && !workspace.postings.some(value => value.reverses_posting_id === posting.id);
  const actions = (children: ReactNode) => <div className="flex flex-wrap gap-2">{children}</div>;
  const blocked = checklist?.checks.some(check => check.blocking && !check.passed) ?? false;
  const latestCount = workspace.inventory_counts.at(-1);
  const currency = workspace.accounting_currency;
  const bookGrid = (lines: book.BookLine[]) => <Grid headings={[t("single-entry-book-item"), t("single-entry-book-opening"), t("single-entry-book-increases"), t("single-entry-book-decreases"), t("single-entry-book-closing"), t("single-entry-quantity")]}
    rows={lines.map(line => ({ key: `${line.book}-${line.item_id}`, cells: [<>{line.label}<div className="text-muted-foreground">{line.counterparty || lineLabel(line.line_id)}</div></>,
      ...([["opening", "opening_accounting"], ["increases", "increases_accounting"], ["decreases", "decreases_accounting"], ["closing", "closing_accounting"]] as const).map(([amount, accounting]) => line.currency === currency ? amountOf(line[accounting]) : <>{amountOf(line[amount])} {line.currency}<div>{amountOf(line[accounting])} {currency}</div></>),
      line.opening_quantity ? `${line.opening_quantity} → ${line.closing_quantity} ${line.quantity_unit}` : "—"] }))} />;
  const lineLabel = (id: string) => workspace.form_lines.find(line => line.id === id)?.label ?? id;
  const standardLabel = (key: number) => t(standardLineLabel(key));
  const missingLines = standardLines.filter(value => !standardLineId(workspace.form_lines, value.key, standardLabel));
  function saveSetup(label: string, change: string, operation: () => Promise<unknown>) {
    if (busy || !session?.isCurrent()) return;
    const state = preparePageReview();
    if (state === "blocked") return;
    return guard(setupReview(label, change, state === "dirty"), () => save(operation));
  }
  function changeSettings(settings: book.Settings) {
    const current = workspace.settings;
    if (!current || !may("periods", "update")) return;
    const impact = settingsImpact(profile, current, settings, lineLabel);
    if (impact) return saveSetup(impact.label, impact.change, () => accountingApi.singleEntrySaveSettings({ profile_name: profile, settings }));
  }
  const setStandardTransit = workspace.settings && !workspace.settings.transit_line_id && may("periods", "update");
  function addPreset(label: string, operation: () => Promise<unknown>) {
    const change = setStandardTransit ? t("impact-ledger-standard-transit", { profile, line: standardLabel(standardTransitLine), count: missingLines.length }) : "";
    return saveSetup(label, change, operation);
  }
  /** Creates the missing standard lines under the user's language and selects the standard line of money in transit
   * when none is selected; returns the line of every standard key. */
  const addForm = async () => {
    const ids = await addStandardLines(workspace.form_lines, standardLabel, line => accountingApi.singleEntrySaveFormLine({ profile_name: profile, line }));
    const transit = ids.get(standardTransitLine);
    if (workspace.settings && setStandardTransit && transit) {
      await accountingApi.singleEntrySaveSettings({ profile_name: profile, settings: { ...workspace.settings, transit_line_id: transit } });
    }
    return ids;
  };
  const missingStandard = standardCategories.filter(value => !workspace.categories.some(category => category.name === t(value.label)));
  /** Creates the standard set under the user's language, with the standard lines it feeds; existing names are kept. */
  const addStandard = () => addPreset(t("single-entry-add-standard-categories"), async () => {
    const lines = await addForm();
    for (const value of missingStandard) {
      await accountingApi.singleEntrySaveCategory({ profile_name: profile, category: { id: "", revision: "", name: t(value.label), kind: value.kind, line_id: value.line ? lines.get(value.line)! : "", archived: false } });
    }
  });
  const missingClasses = standardClasses.filter(value => !workspace.classes.some(bookClass => bookClass.name === t(value.label)));
  /** Creates the standard classes under the user's language; advance classes keep their recorded valuation. */
  const addClasses = () => addPreset(t("single-entry-add-standard-classes"), async () => {
    const lines = await addForm();
    for (const value of missingClasses) {
      const created = await accountingApi.singleEntrySaveBookClass({ profile_name: profile, book_class: { id: "", revision: "", name: t(value.label), book: value.book, line_id: lines.get(value.line)!, archived: false } });
      if (value.advance && may("revaluation_rules", "insert")) await accountingApi.singleEntrySaveRevaluationRule({ profile_name: profile, rule: { id: "", revision: "", cash_account_id: "", class_id: created.id,
        mode: book.RevaluationMode.NotApplicable, reason: t("single-entry-advance-reason"), rate_policy: 0, rate_source: "", gain_category_id: "", loss_category_id: "" } });
    }
  });
  const className = (id: string) => workspace.classes.find(value => value.id === id)?.name ?? id;
  /** Opens the revaluation rule of a foreign cash account or a receivable or payable class, or a new one. */
  const ruleAction = (target: { cash_account_id?: string; class_id?: string }, label: string) => {
    const rule = revaluationRule(workspace, target);
    return may("revaluation_rules", rule ? "update" : "insert") && <Button variant="outline" onClick={() => void edit({ kind: "rule", rule, cash_account_id: target.cash_account_id ?? "", class_id: target.class_id ?? "", label })}>
      {t("single-entry-editor-rule")}{rule && ` · ${t(`single-entry-revaluation-mode-${rule.mode}`)}`}</Button>;
  };
  const categoryLine = (id: string) => id ? lineLabel(id) : t("single-entry-outside-tax-base");
  /** A produced statement shows the labels it was produced with; totals are emphasized. */
  const statementGrid = (lines: book.StatementLine[]) => <Grid headings={[t("single-entry-form-row"), t("single-entry-statement-line"), t("single-entry-accounting-amount", { currency }), t("single-entry-previous-accounting", { currency })]} rows={lines.map(line => ({ key: line.line_id,
    cells: [line.form_row, line.total ? <strong>{line.label}</strong> : line.label, amountOf(line.amount_accounting), amountOf(line.previous_amount_accounting) || "—"] }))} />;
  const formGrid = (statement: book.Statement) => <Grid headings={[t("single-entry-form-row"), t("single-entry-label"), t("single-entry-line-section"), t("single-entry-actions")]}
    rows={workspace.form_lines.filter(line => line.statement === statement).sort((a, b) => Number(a.archived) - Number(b.archived) || a.form_row - b.form_row).map(line => ({ key: line.id, cells: [
      line.form_row, line.archived ? <>{line.label}<div className="text-muted-foreground">{t("single-entry-archived")}</div></> : line.label,
      line.section ? t(`single-entry-line-section-${line.section}`) : <>{t("single-entry-line-total")}<div className="text-muted-foreground">{line.parts.map(part => `${part.subtract ? "−" : "+"} ${lineLabel(part.line_id)}`).join(" ")}</div></>,
      actions(may("form_lines", "update") && <Button variant="outline" onClick={() => void edit({ kind: "line", line })}>{t("single-entry-edit")}</Button>)] }))} />;
  return <PageLayout>
    <PageHeader title={t("single-entry-title")} hint="single-entry-workspace-help" />
    <fieldset disabled={busy || loading} className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm">{t("single-entry-profile")}<select className={selectClass} value={profile} onChange={event => { const value = event.target.value; void chooseProfile(value).then(chosen => { if (chosen) navigate("/accounting", { replace: true }); }); }}>{profiles.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      <label className="grid gap-1 text-sm">{t("single-entry-period")}<select className={selectClass} value={period?.id ?? periodId} onChange={event => { const value = event.target.value; void confirmDiscardUnsavedChanges().then(proceed => { if (proceed) { setEditor(null); setComparatives(false); setPeriodId(value); } }); }}><option value="" disabled>{t("single-entry-select")}</option>{loadedProfile?.workspace.periods.map(value => <option key={value.id} value={value.id}>{formatTemporal(value.starts_on)} – {formatTemporal(value.ends_on)} · {t(`single-entry-period-state-${value.state}`)}</option>)}</select></label>
      <RefreshButton loading={pending} onRefresh={async () => {
        if (!await confirmDiscardUnsavedChanges()) return;
        setEditor(null); setComparatives(false); changed();
      }} />
      {may("periods", "insert") && <Button variant="outline" onClick={() => void edit({ kind: "period" })}>{t("single-entry-editor-period")}</Button>}
      <Button variant="outline" disabled={!period} onClick={() => void preview()}>{t("single-entry-preview")}</Button>
    </fieldset>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {loading && <p role="status">{t("single-entry-loading")}</p>}
    {!loading && <>
      {workspace.settings && may("periods", "update") && <details className="rounded border p-3">
        <summary className="cursor-pointer font-medium">{t("single-entry-settings")}</summary>
        <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy} checked={workspace.settings.allow_reopening} onChange={event => {
          void changeSettings({ ...workspace.settings!, allow_reopening: event.target.checked });
        }} />{t("single-entry-allow-reopening")}</label>
        <p className="mt-2 text-sm text-muted-foreground">{t("single-entry-allow-reopening-help")}</p>
        <label className="mt-3 grid gap-1 text-sm">{t("single-entry-transit-line")}<select className={selectClass} disabled={busy} value={workspace.settings.transit_line_id} onChange={event => {
          void changeSettings({ ...workspace.settings!, transit_line_id: event.target.value });
        }}><option value="">{t("single-entry-not-selected")}</option>
          {sectionLines(workspace.form_lines, [book.LineSection.Asset], workspace.settings.transit_line_id).map(line => <option key={line.id} value={line.id}>{line.label}</option>)}</select></label>
      </details>}
      {!period && <p>{t("single-entry-no-period")}</p>}
      {editor && <SingleEntryEditor key={JSON.stringify(editor)} editor={editor} profile={profile} period={period} workspace={workspace} busy={busy} entryBlocked={entryBlocked} onSave={save} onCancel={() => setEditor(null)} />}
      {counting && period && <SingleEntryCountEditor profile={profile} period={period} items={workspace.register_items} currency={workspace.accounting_currency} busy={busy} onSave={save} onCancel={() => setCounting(false)} />}
      {comparatives && period && <SingleEntryComparativesEditor key={period.id} profile={profile} profiles={profiles} period={period} current={workspace.comparatives} lines={workspace.form_lines} currency={workspace.accounting_currency} busy={busy} onSave={save} onCancel={() => setComparatives(false)} />}
      <fieldset disabled={busy} className="space-y-4">
        <nav className="flex flex-wrap gap-2" aria-label={t("single-entry-title")}>{(["journal", "obligations", "accounts", "categories", "classes", "form", "registers", "books", "statements"] as const).map(value => <Button key={value} reserveBorder variant={section === value ? "default" : "outline"} onClick={() => setSection(value)}>{t(`single-entry-section-${value}`)}</Button>)}</nav>
        {section === "journal" && <>
          {open && canPost && <Button onClick={() => void edit({ kind: "posting" })}>{t("single-entry-editor-posting")}</Button>}
          <Grid headings={[t("single-entry-date"), t("single-entry-document"), t("single-entry-kind"), t("single-entry-lines"), t("single-entry-source"), t("single-entry-actions")]} rows={workspace.postings.map(posting => ({ key: posting.id, cells: [formatTemporal(posting.booked_on), <>{posting.document_number}<div>{posting.description}</div></>, t(`single-entry-posting-kind-${posting.kind}`),
            posting.lines.map((line, index) => <div key={index}>{t(`single-entry-line-target-${line.target}`)} · {item(line)}: {amountOf(line.amount_accounting)} {currency}{amountOf(line.amount) && ` · ${amountOf(line.amount)}`}{line.quantity && ` · ${line.quantity}`}</div>),
            source(posting.source), open && canPost && reversible(posting) ? <Button variant="outline" onClick={() => void edit({ kind: "reverse", posting })}>{t("single-entry-editor-reverse")}</Button> : null] }))} />
        </>}
        {section === "obligations" && <>
          {actions(<>{open && may("obligations", "insert") && <Button onClick={() => void edit({ kind: "obligation" })}>{t("single-entry-editor-obligation")}</Button>}{open && canPost && <Button variant="outline" onClick={() => void edit({ kind: "posting", lines: [newLine(book.LineTarget.Obligation), newLine(book.LineTarget.Obligation)] })}>{t("single-entry-offset")}</Button>}</>)}
          <Grid headings={[t("single-entry-document"), t("single-entry-counterparty"), t("single-entry-kind"), t("single-entry-due"), t("single-entry-outstanding"), t("single-entry-outstanding-accounting", { currency }), t("single-entry-source"), t("single-entry-actions")]} rows={workspace.obligations.map(obligation => ({ key: obligation.id, cells: [obligation.document_number, obligation.counterparty, t(`single-entry-obligation-kind-${obligation.kind}`), formatTemporal(obligation.due_on), `${amountOf(obligation.outstanding)} ${obligation.currency}`, amountOf(obligation.outstanding_accounting), source(obligation.source), actions(<>
            {open && canPost && !/^0(?:\.0+)?$/.test(amountOf(obligation.outstanding)) && <Button variant="outline" onClick={() => void edit({ kind: "posting", lines: [{ ...newLine(book.LineTarget.Obligation), item_id: obligation.id }, newLine(book.LineTarget.CashAccount)] })}>{t("single-entry-editor-settle")}</Button>}
            {open && may("obligations", "update") && <Button variant="outline" onClick={() => void edit({ kind: "obligation", obligation })}>{t("single-entry-edit")}</Button>}
            {open && canPost && obligation.currency !== currency && revaluationRule(workspace, { class_id: obligation.class_id })?.mode !== book.RevaluationMode.NotApplicable && <Button variant="outline" onClick={() => void edit({ kind: "revalue", target: book.LineTarget.Obligation, id: obligation.id, label: `${obligation.document_number} · ${obligation.currency}` })}>{t("single-entry-editor-revalue")}</Button>}
          </>)] }))} />
        </>}
        {section === "accounts" && <>
          {may("cash_accounts", "insert") && <Button onClick={() => void edit({ kind: "account" })}>{t("single-entry-editor-account")}</Button>}
          <Grid headings={[t("single-entry-name"), t("single-entry-kind"), t("single-entry-amount"), t("single-entry-accounting-amount", { currency }), t("single-entry-actions")]} rows={workspace.cash_accounts.map(account => ({ key: account.id, cells: [account.name, t(`single-entry-account-kind-${account.kind}`), `${amountOf(account.balance)} ${account.currency}`, amountOf(account.balance_accounting), actions(<>
            {may("cash_accounts", "update") && <Button variant="outline" onClick={() => void edit({ kind: "account", account })}>{t("single-entry-edit")}</Button>}
            {account.currency !== currency && ruleAction({ cash_account_id: account.id }, `${account.name} · ${account.currency}`)}
            {open && canPost && account.currency !== currency && revaluationRule(workspace, { cash_account_id: account.id })?.mode !== book.RevaluationMode.NotApplicable && <Button variant="outline" onClick={() => void edit({ kind: "revalue", target: book.LineTarget.CashAccount, id: account.id, label: `${account.name} · ${account.currency}` })}>{t("single-entry-editor-revalue")}</Button>}
          </>)] }))} />
        </>}
        {section === "categories" && <>
          <h2 className="flex items-center gap-1.5 font-semibold">{t("single-entry-section-categories")}<Hint id="single-entry-categories-help" /></h2>
          {actions(<>{may("categories", "insert") && <Button onClick={() => void edit({ kind: "category" })}>{t("single-entry-editor-category")}</Button>}
            {may("categories", "insert") && missingStandard.length > 0 && <Button variant="outline" onClick={() => void addStandard()}>{t("single-entry-add-standard-categories")}</Button>}</>)}
          <Grid headings={[t("single-entry-name"), t("single-entry-kind"), t("single-entry-statement-line"), t("single-entry-actions")]} rows={workspace.categories.map(category => ({ key: category.id, cells: [
            category.archived ? <>{category.name}<div className="text-muted-foreground">{t("single-entry-archived")}</div></> : category.name,
            t(`single-entry-category-kind-${category.kind}`), categoryLine(category.line_id),
            actions(may("categories", "update") && <Button variant="outline" onClick={() => void edit({ kind: "category", category })}>{t("single-entry-edit")}</Button>)] }))} />
        </>}
        {section === "classes" && <>
          {actions(<>{may("book_classes", "insert") && <Button onClick={() => void edit({ kind: "class" })}>{t("single-entry-editor-class")}</Button>}
            {may("book_classes", "insert") && missingClasses.length > 0 && <Button variant="outline" onClick={() => void addClasses()}>{t("single-entry-add-standard-classes")}</Button>}</>)}
          <h2 className="flex items-center gap-1.5 font-semibold">{t("single-entry-section-classes")}<Hint id="single-entry-classes-help" /></h2>
          <Grid headings={[t("single-entry-name"), t("single-entry-class-book"), t("single-entry-statement-line"), t("single-entry-actions")]} rows={workspace.classes.map(bookClass => ({ key: bookClass.id, cells: [
            bookClass.archived ? <>{bookClass.name}<div className="text-muted-foreground">{t("single-entry-archived")}</div></> : bookClass.name,
            t(`single-entry-class-book-${bookClass.book}`), lineLabel(bookClass.line_id),
            actions(<>{may("book_classes", "update") && <Button variant="outline" onClick={() => void edit({ kind: "class", bookClass })}>{t("single-entry-edit")}</Button>}
              {bookClass.book !== book.ClassBook.Register && ruleAction({ class_id: bookClass.id }, bookClass.name)}</>)] }))} />
        </>}
        {section === "form" && <>
          <h2 className="flex items-center gap-1.5 font-semibold">{t("single-entry-section-form")}<Hint id="single-entry-form-help" /></h2>
          {actions(<>{may("form_lines", "insert") && <Button onClick={() => void edit({ kind: "line" })}>{t("single-entry-editor-line")}</Button>}
            {may("form_lines", "insert") && missingLines.length > 0 && <Button variant="outline" onClick={() => void addPreset(t("single-entry-add-standard-form"), addForm)}>{t("single-entry-add-standard-form")}</Button>}</>)}
          <h2 className="font-semibold">{t("single-entry-income-expenses")}</h2>{formGrid(book.Statement.IncomeAndExpenses)}
          <h2 className="font-semibold">{t("single-entry-assets-liabilities")}</h2>{formGrid(book.Statement.AssetsAndLiabilities)}
        </>}
        {section === "registers" && <>
          {actions(<>{may("register_items", "insert") && <Button onClick={() => void edit({ kind: "register" })}>{t("single-entry-editor-register")}</Button>}
            {open && may("inventory_counts", "insert") && workspace.register_items.length > 0 && <Button variant="outline" onClick={() => {
              void confirmDiscardUnsavedChanges().then(proceed => { if (proceed) { setEditor(null); setComparatives(false); setCounting(true); } });
            }}>{t("single-entry-count")}</Button>}</>)}
          <Grid headings={[t("single-entry-name"), t("single-entry-class"), t("single-entry-quantity"), t("single-entry-accounting-amount", { currency }), t("single-entry-actions")]} rows={workspace.register_items.map(item => ({ key: item.id, cells: [item.name, className(item.class_id), `${item.quantity} ${item.quantity_unit}`, amountOf(item.value_accounting), actions(<>
            {open && canPost && <Button variant="outline" onClick={() => void edit({ kind: "posting", lines: [{ ...newLine(book.LineTarget.RegisterItem), item_id: item.id }] })}>{t("single-entry-editor-movement")}</Button>}
            {may("register_items", "update") && <Button variant="outline" onClick={() => void edit({ kind: "register", item })}>{t("single-entry-edit")}</Button>}
          </>)] }))} />
          {latestCount && <>
            <h2 className="font-semibold">{t("single-entry-count-latest")} · {latestCount.document_number} · {formatTemporal(latestCount.counted_on)} · {latestCount.responsible}</h2>
            <Grid headings={[t("single-entry-name"), t("single-entry-count-book"), t("single-entry-count-counted")]} rows={latestCount.lines.map(line => {
              const item = workspace.register_items.find(value => value.id === line.item_id);
              return { key: line.item_id, cells: [item ? `${item.reference} ${item.name}` : line.item_id, `${line.book_quantity} ${item?.quantity_unit ?? ""} · ${amountOf(line.book_value_accounting)}`, `${line.counted_quantity} ${item?.quantity_unit ?? ""} · ${amountOf(line.counted_value_accounting)}`] };
            })} />
          </>}
        </>}
        {section === "books" && <>
          <h2 className="flex items-center gap-1.5 font-semibold">{t("single-entry-section-books")}<Hint id="single-entry-books-help" /></h2>
          {!summary && <p>{t("single-entry-preview-help")}</p>}
          {summary && ([book.BookKind.CashAccount, book.BookKind.Transit, book.BookKind.Receivable, book.BookKind.Payable, book.BookKind.Register] as const).map(kind => {
            const lines = summary.lines.filter(line => line.book === kind);
            return lines.length > 0 && <div key={kind} className="space-y-2"><h2 className="font-semibold">{t(`single-entry-book-kind-${kind}`)}</h2>{bookGrid(lines)}</div>;
          })}
        </>}
        {section === "statements" && <>
          {open && period?.id === workspace.periods[0]?.id && may("periods", "update") && <Button variant="outline" onClick={() => {
            void confirmDiscardUnsavedChanges().then(proceed => { if (proceed) { setEditor(null); setReopen(false); setComparatives(true); } });
          }}>{t("single-entry-comparatives")}</Button>}
          {workspace.comparatives && <p className="text-sm text-muted-foreground">{t(workspace.comparatives.omitted ? "single-entry-omit-comparatives" : "single-entry-source-reference")}{workspace.comparatives.source_reference && `: ${workspace.comparatives.source_reference}`}</p>}
          {!statements && <p>{t("single-entry-preview-help")}</p>}
          {statements && <>
            <p>{t(statements.final ? "single-entry-statement-final" : "single-entry-statement-preview")} · {formatTemporal(statements.generated_at)}</p>
            <h2 className="font-semibold">{t("single-entry-income-expenses")}</h2>{statementGrid(statements.income_and_expenses)}
            <h2 className="font-semibold">{t("single-entry-assets-liabilities")}</h2>{statementGrid(statements.assets_and_liabilities)}
            <h2 className="font-semibold">{t("single-entry-section-categories")}</h2>
            <Grid headings={[t("single-entry-name"), t("single-entry-kind"), t("single-entry-statement-line"), t("single-entry-accounting-amount", { currency })]} rows={statements.categories.map(total => ({ key: total.category_id,
              cells: [total.name, t(`single-entry-category-kind-${total.kind}`), categoryLine(total.line_id), amountOf(total.amount_accounting)] }))} />
            {checklist && !statements.final && <>
              <h2 className="font-semibold">{t("single-entry-checklist")}</h2>
              <ul className="space-y-1 text-sm">{checklist.checks.map(check => <li key={check.kind}>
                {check.passed ? "✓" : check.blocking ? "✗" : "!"} {t(`single-entry-check-${check.kind}`)}{!check.passed && !check.blocking && ` (${t("single-entry-check-warning")})`}
                {check.items.length > 0 && <div className="text-muted-foreground">{check.items.join(", ")}</div>}
              </li>)}</ul>
            </>}
            {period && may("periods", "update") && (!statements.final || workspace.settings?.allow_reopening) && <Button disabled={!statements.final && blocked} onClick={() => {
              void (async () => {
                if (!await confirmDiscardUnsavedChanges()) return;
                if (statements.final) { setReopen(true); return; }
                if (await confirm({ title: t("single-entry-close"), description: t("single-entry-close-confirm"), confirmLabel: t("single-entry-close") })) {
                  await save(() => accountingApi.singleEntryClosePeriod({ profile_name: profile, period_id: period.id, expected_fingerprint: statements.fingerprint }));
                }
              })();
            }}>{t(statements.final ? "single-entry-reopen" : "single-entry-close")}</Button>}
          </>}
          {reopen && period && statements?.final && <form className="grid gap-3 rounded border p-3" data-dirty={reason ? "true" : undefined} onSubmit={event => {
            event.preventDefault();
            const payload = { profile_name: profile, period_id: period.id, expected_fingerprint: statements.fingerprint, reason };
            void save(() => unlockWithReview(t("single-entry-reopen"), period.id,
              token => accountingApi.singleEntryReopenPeriod(payload, token),
              () => accountingApi.previewSingleEntryReopenPeriod(payload)));
          }}>
            <p>{t("single-entry-reopen-help")}</p><label className="grid gap-1">{t("single-entry-reason")}<Input required value={reason} onChange={event => setReason(event.target.value)} /></label><div className="flex gap-2"><Button type="submit">{t("single-entry-reopen")}</Button><Button type="button" variant="outline" onClick={() => { setReopen(false); setReason(""); }}>{t("common-cancel")}</Button></div>
          </form>}
        </>}
      </fieldset>
    </>}
  </PageLayout>;
}
