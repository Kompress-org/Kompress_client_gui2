import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useTranslation, translateError } from "@/i18n";
import { useAuth, useWorkspace } from "@/stores/app";
import { permitsTable } from "@/lib/authz";
import { formatTemporal } from "@/lib/temporal";
import { confirmDiscardUnsavedChanges, registerUnsavedDiscardHandler } from "@/lib/unsaved";
import * as book from "@/lib/singleEntryAccounting";
import type { BookEditor } from "@/lib/singleEntryDrafts";
import { SingleEntryEditor } from "@/components/modules/SingleEntryEditor";
import { SingleEntryOffsetEditor } from "./SingleEntryOffsetEditor";
import { SingleEntryComparativesEditor } from "./SingleEntryComparativesEditor";
import { SingleEntryCountEditor } from "./SingleEntryCountEditor";
import { PageLayout } from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { useConfirm } from "@/components/layout/ConfirmDialogProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const empty: book.Workspace = { settings: null, comparatives: null, periods: [], cash_accounts: [], entries: [], obligations: [], register_items: [], register_movements: [], inventory_counts: [] };
const selectClass = "h-9 rounded-md border bg-background px-2 text-sm";
type Section = "journal" | "obligations" | "accounts" | "registers" | "books" | "statements";
function Grid({ headings, rows }: { headings: string[]; rows: { key: string; cells: ReactNode[] }[] }) {
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{headings.map((heading, i) => <th className="border-b p-2" key={i}>{heading}</th>)}</tr></thead><tbody>{rows.map(row => <tr key={row.key}>{row.cells.map((cell, i) => <td className="border-b p-2 align-top" key={i}>{cell}</td>)}</tr>)}</tbody></table></div>;
}
export function SingleEntryWorkspace({ profile, profiles }: { profile: string; profiles: string[] }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [workspace, setWorkspace] = useState<book.Workspace>(empty);
  const [periodId, setPeriodId] = useState("");
  const [section, setSection] = useState<Section>("journal");
  const [editor, setEditor] = useState<BookEditor | null>(null);
  const [offset, setOffset] = useState(false);
  const [comparatives, setComparatives] = useState(false);
  const [statements, setStatements] = useState<book.Statements | null>(null);
  const [summary, setSummary] = useState<book.BookSummary | null>(null);
  const [checklist, setChecklist] = useState<book.ClosingChecklist | null>(null);
  const [counting, setCounting] = useState(false);
  const [reopen, setReopen] = useState(false);
  const [reason, setReason] = useState("");
  const [tables, setTables] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const saving = useRef(false);
  const alive = useRef(true);
  const sequence = useRef(0);
  const period = workspace.periods.find(period => period.id === periodId) ?? (!periodId ? workspace.periods.at(-1) : undefined);
  const open = period?.state === book.PeriodState.Open;
  const may = (table: string, action: string) => permitsTable(auth.permissions, profile, `single_entry_${table}`, action);
  const canPost = may("journal", "insert");
  const canSettle = canPost && may("obligations", "update");
  const changed = () => { setStatements(null); setSummary(null); setChecklist(null); setRevision(value => value + 1); };
  useEffect(() => { alive.current = true; return () => { alive.current = false; sequence.current++; }; }, []);
  useEffect(() => registerUnsavedDiscardHandler(() => { setReopen(false); setReason(""); }), []);
  useEffect(() => {
    const request = ++sequence.current;
    setLoading(true); setError(""); setStatements(null); setSummary(null); setChecklist(null);
    void Promise.all([api.singleEntryGetWorkspace({ profile_name: profile, period_id: periodId }), api.getTableCatalog(profile)]).then(([workspace, catalog]) => {
      if (request !== sequence.current) return;
      setWorkspace(workspace);
      setTables((catalog.tables ?? []).map((table: { id: string | number; name: string }) => ({ id: String(table.id), name: table.name })));
    }).catch(cause => { if (request === sequence.current) setError(translateError(cause)); })
      .finally(() => { if (request === sequence.current) setLoading(false); });
    return () => { sequence.current++; };
  }, [profile, periodId, revision]);
  async function save(operation: () => Promise<unknown>) {
    if (saving.current) return;
    saving.current = true; setBusy(true); setError("");
    try {
      await operation();
      if (!alive.current) return;
      if (editor?.kind === "period") setPeriodId("");
      setEditor(null); setOffset(false); setComparatives(false); setCounting(false); setReopen(false); setReason(""); changed();
    } catch (cause) { if (alive.current) setError(translateError(cause)); }
    finally { saving.current = false; if (alive.current) setBusy(false); }
  }
  async function edit(value: BookEditor) {
    if (!await confirmDiscardUnsavedChanges()) return;
    setOffset(false); setComparatives(false); setCounting(false); setReopen(false); setEditor(value); setError("");
  }
  async function preview() {
    if (!period || saving.current || !await confirmDiscardUnsavedChanges()) return;
    saving.current = true; setBusy(true); setError("");
    try {
      const request = { profile_name: profile, period_id: period.id };
      const [result, books, checks] = await Promise.all([api.singleEntryGetStatements(request), api.singleEntryGetBookSummary(request), api.singleEntryGetClosingChecklist(request)]);
      if (alive.current) { setStatements(result); setSummary(books); setChecklist(checks); setSection(section === "books" ? "books" : "statements"); }
    } catch (cause) { if (alive.current) setError(translateError(cause)); }
    finally { saving.current = false; if (alive.current) setBusy(false); }
  }
  function source(value: book.SourceRecord | null) {
    if (!value) return "—";
    const table = tables.find(table => table.id === value.table_id);
    if (!table) return `${value.table_id} / ${value.record_id} · ${t("single-entry-revision")} ${value.revision}`;
    return <Button type="button" variant="link" className="h-auto p-0" onClick={() => {
      void confirmDiscardUnsavedChanges().then(proceed => {
        if (proceed && useWorkspace.getState().openExactRecord(profile, table.name, value.record_id)) navigate("/record");
      });
    }}>{table.name} / {value.record_id} · {t("single-entry-revision")} {value.revision}</Button>;
  }
  const actions = (children: ReactNode) => <div className="flex flex-wrap gap-2">{children}</div>;
  const blocked = checklist?.checks.some(check => check.blocking && !check.passed) ?? false;
  const latestCount = workspace.inventory_counts.at(-1);
  const bookGrid = (lines: book.BookLine[]) => <Grid headings={[t("single-entry-book-item"), t("single-entry-book-opening"), t("single-entry-book-increases"), t("single-entry-book-decreases"), t("single-entry-book-closing"), t("single-entry-quantity")]}
    rows={lines.map(line => ({ key: `${line.book}-${line.item_id}`, cells: [<>{line.label}<div className="text-muted-foreground">{line.counterparty || (line.statement_item ? t(`single-entry-statement-${line.statement_item}`) : "")}</div></>,
      ...([["opening", "opening_eur"], ["increases", "increases_eur"], ["decreases", "decreases_eur"], ["closing", "closing_eur"]] as const).map(([amount, eur]) => line.currency === "EUR" ? line[eur] : <>{line[amount]} {line.currency}<div>{line[eur]} EUR</div></>),
      line.opening_quantity ? `${line.opening_quantity} → ${line.closing_quantity} ${line.quantity_unit}` : "—"] }))} />;
  const statementGrid = (lines: book.StatementLine[]) => <Grid headings={[t("single-entry-statement-line"), t("single-entry-eur"), t("single-entry-previous-eur")]} rows={lines.map(line => ({ key: String(line.item), cells: [t(`single-entry-statement-${line.item}`), line.amount_eur, line.previous_amount_eur || "—"] }))} />;
  return <PageLayout>
    <PageHeader title={t("single-entry-title")} description={t("single-entry-workspace-help")} />
    <fieldset disabled={busy || loading} className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm">{t("single-entry-profile")}<select className={selectClass} value={profile} onChange={event => { const value = event.target.value; void confirmDiscardUnsavedChanges().then(proceed => { if (proceed) navigate(`/accounting?profile=${encodeURIComponent(value)}`); }); }}>{profiles.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      <label className="grid gap-1 text-sm">{t("single-entry-period")}<select className={selectClass} value={period?.id ?? ""} onChange={event => { const value = event.target.value; void confirmDiscardUnsavedChanges().then(proceed => { if (proceed) { setEditor(null); setOffset(false); setComparatives(false); setPeriodId(value); } }); }}><option value="" disabled>{t("single-entry-select")}</option>{workspace.periods.map(value => <option key={value.id} value={value.id}>{formatTemporal(value.starts_on)} – {formatTemporal(value.ends_on)} · {t(`single-entry-period-state-${value.state}`)}</option>)}</select></label>
      <Button variant="outline" onClick={() => { void confirmDiscardUnsavedChanges().then(proceed => { if (proceed) { setEditor(null); setOffset(false); setComparatives(false); changed(); } }); }}>{t("single-entry-refresh")}</Button>
      {may("periods", "insert") && <Button variant="outline" onClick={() => void edit({ kind: "period" })}>{t("single-entry-editor-period")}</Button>}
      <Button variant="outline" disabled={!period} onClick={() => void preview()}>{t("single-entry-preview")}</Button>
    </fieldset>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {loading && <p role="status">{t("single-entry-loading")}</p>}
    {!loading && <>
      {workspace.settings && may("periods", "update") && <details className="rounded border p-3">
        <summary className="cursor-pointer font-medium">{t("single-entry-settings")}</summary>
        <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy} checked={workspace.settings.allow_reopening} onChange={event => {
          const settings = { ...workspace.settings!, allow_reopening: event.target.checked };
          void confirmDiscardUnsavedChanges().then(proceed => { if (proceed) void save(() => api.singleEntrySaveSettings({ profile_name: profile, settings })); });
        }} />{t("single-entry-allow-reopening")}</label>
        <p className="mt-2 text-sm text-muted-foreground">{t("single-entry-allow-reopening-help")}</p>
      </details>}
      {!period && <p>{t("single-entry-no-period")}</p>}
      {editor && <SingleEntryEditor key={JSON.stringify(editor)} editor={editor} profile={profile} period={period} workspace={workspace} busy={busy} onSave={save} onCancel={() => setEditor(null)} />}
      {offset && period && <SingleEntryOffsetEditor profile={profile} period={period} obligations={workspace.obligations} busy={busy} onSave={save} onCancel={() => setOffset(false)} />}
      {counting && period && <SingleEntryCountEditor profile={profile} period={period} items={workspace.register_items} busy={busy} onSave={save} onCancel={() => setCounting(false)} />}
      {comparatives && period && <SingleEntryComparativesEditor key={period.id} profile={profile} profiles={profiles} period={period} current={workspace.comparatives} busy={busy} onSave={save} onCancel={() => setComparatives(false)} />}
      <fieldset disabled={busy} className="space-y-4">
        <nav className="flex flex-wrap gap-2" aria-label={t("single-entry-title")}>{(["journal", "obligations", "accounts", "registers", "books", "statements"] as const).map(value => <Button key={value} variant={section === value ? "default" : "outline"} onClick={() => setSection(value)}>{t(`single-entry-section-${value}`)}</Button>)}</nav>
        {section === "journal" && <>
          {open && canPost && <Button onClick={() => void edit({ kind: "entry" })}>{t("single-entry-editor-entry")}</Button>}
          <Grid headings={[t("single-entry-date"), t("single-entry-document"), t("single-entry-kind"), t("single-entry-amount"), t("single-entry-eur"), t("single-entry-classification"), t("single-entry-source"), t("single-entry-actions")]} rows={workspace.entries.map(entry => ({ key: entry.id, cells: [formatTemporal(entry.booked_on), <>{entry.document_number}<div>{entry.description}</div></>, <>{t(`single-entry-entry-kind-${entry.kind}`)}{entry.closing_case !== 0 && <div className="text-muted-foreground">{t(`single-entry-closing-case-${entry.closing_case}`)}</div>}</>, `${entry.amount} ${workspace.cash_accounts.find(account => account.id === entry.cash_account_id)?.currency ?? ""}`, entry.amount_eur,
            entry.allocations.map(value => <div key={value.category}>{t(`single-entry-tax-${value.category}`)}: {value.amount_eur}</div>), source(entry.source), open && canPost && entry.kind !== book.EntryKind.Reversal && !entry.closes_entry_id && !workspace.entries.some(value => value.reverses_entry_id === entry.id) ? <Button variant="outline" onClick={() => void edit({ kind: "reverse", entry })}>{t("single-entry-editor-reverse")}</Button> : null] }))} />
        </>}
        {section === "obligations" && <>
          {actions(<>{open && may("obligations", "insert") && <Button onClick={() => void edit({ kind: "obligation" })}>{t("single-entry-editor-obligation")}</Button>}{open && canSettle && <Button variant="outline" onClick={() => { void confirmDiscardUnsavedChanges().then(proceed => { if (proceed) { setEditor(null); setComparatives(false); setOffset(true); } }); }}>{t("single-entry-offset")}</Button>}</>)}
          <Grid headings={[t("single-entry-document"), t("single-entry-counterparty"), t("single-entry-kind"), t("single-entry-due"), t("single-entry-outstanding"), t("single-entry-outstanding-eur"), t("single-entry-source"), t("single-entry-actions")]} rows={workspace.obligations.map(obligation => ({ key: obligation.id, cells: [obligation.document_number, obligation.counterparty, t(`single-entry-obligation-kind-${obligation.kind}`), formatTemporal(obligation.due_on), `${obligation.outstanding} ${obligation.currency}`, obligation.outstanding_eur, source(obligation.source), actions(<>
            {open && canSettle && !/^0(?:\.0+)?$/.test(obligation.outstanding) && <Button variant="outline" onClick={() => void edit({ kind: "settle", obligation })}>{t("single-entry-editor-settle")}</Button>}
            {open && may("obligations", "update") && <Button variant="outline" onClick={() => void edit({ kind: "obligation", obligation })}>{t("single-entry-edit")}</Button>}
            {open && may("obligations", "update") && obligation.currency !== "EUR" && obligation.classification !== book.ObligationClass.Advance && <Button variant="outline" onClick={() => void edit({ kind: "revalue", obligation })}>{t("single-entry-editor-revalue")}</Button>}
          </>)] }))} />
        </>}
        {section === "accounts" && <>
          {may("cash_accounts", "insert") && <Button onClick={() => void edit({ kind: "account" })}>{t("single-entry-editor-account")}</Button>}
          <Grid headings={[t("single-entry-name"), t("single-entry-kind"), t("single-entry-amount"), t("single-entry-eur"), t("single-entry-actions")]} rows={workspace.cash_accounts.map(account => ({ key: account.id, cells: [account.name, t(`single-entry-account-kind-${account.kind}`), `${account.balance} ${account.currency}`, account.balance_eur, may("cash_accounts", "update") && <Button variant="outline" onClick={() => void edit({ kind: "account", account })}>{t("single-entry-edit")}</Button>] }))} />
        </>}
        {section === "registers" && <>
          {actions(<>{may("register_items", "insert") && <Button onClick={() => void edit({ kind: "register" })}>{t("single-entry-editor-register")}</Button>}
            {open && may("inventory_counts", "insert") && workspace.register_items.length > 0 && <Button variant="outline" onClick={() => {
              void confirmDiscardUnsavedChanges().then(proceed => { if (proceed) { setEditor(null); setOffset(false); setComparatives(false); setCounting(true); } });
            }}>{t("single-entry-count")}</Button>}</>)}
          <Grid headings={[t("single-entry-name"), t("single-entry-kind"), t("single-entry-quantity"), t("single-entry-eur"), t("single-entry-actions")]} rows={workspace.register_items.map(item => ({ key: item.id, cells: [item.name, t(`single-entry-register-kind-${item.kind}`), `${item.quantity} ${item.quantity_unit}`, item.value_eur, actions(<>
            {open && may("register_movements", "insert") && <Button variant="outline" onClick={() => void edit({ kind: "movement", item })}>{t("single-entry-editor-movement")}</Button>}
            {may("register_items", "update") && <Button variant="outline" onClick={() => void edit({ kind: "register", item })}>{t("single-entry-edit")}</Button>}
          </>)] }))} />
          <Grid headings={[t("single-entry-date"), t("single-entry-document"), t("single-entry-kind"), t("single-entry-quantity-change"), t("single-entry-value-change"), t("single-entry-source")]} rows={workspace.register_movements.map(movement => ({ key: movement.id, cells: [formatTemporal(movement.effective_on), <>{movement.document_number}<div>{movement.reason}</div></>, <>{t(`single-entry-movement-kind-${movement.kind}`)}{movement.closing_case !== 0 && <div className="text-muted-foreground">{t(`single-entry-closing-case-${movement.closing_case}`)}</div>}</>, movement.quantity_change, movement.value_change_eur, source(movement.source)] }))} />
          {latestCount && <>
            <h2 className="font-semibold">{t("single-entry-count-latest")} · {latestCount.document_number} · {formatTemporal(latestCount.counted_on)} · {latestCount.responsible}</h2>
            <Grid headings={[t("single-entry-name"), t("single-entry-count-book"), t("single-entry-count-counted")]} rows={latestCount.lines.map(line => {
              const item = workspace.register_items.find(value => value.id === line.item_id);
              return { key: line.item_id, cells: [item ? `${item.reference} ${item.name}` : line.item_id, `${line.book_quantity} ${item?.quantity_unit ?? ""} · ${line.book_value_eur}`, `${line.counted_quantity} ${item?.quantity_unit ?? ""} · ${line.counted_value_eur}`] };
            })} />
          </>}
        </>}
        {section === "books" && <>
          <p className="text-sm text-muted-foreground">{t("single-entry-books-help")}</p>
          {!summary && <p>{t("single-entry-preview-help")}</p>}
          {summary && ([book.BookKind.CashAccount, book.BookKind.Transit, book.BookKind.Receivable, book.BookKind.Payable, book.BookKind.Register] as const).map(kind => {
            const lines = summary.lines.filter(line => line.book === kind);
            return lines.length > 0 && <div key={kind} className="space-y-2"><h2 className="font-semibold">{t(`single-entry-book-kind-${kind}`)}</h2>{bookGrid(lines)}</div>;
          })}
        </>}
        {section === "statements" && <>
          {open && period?.id === workspace.periods[0]?.id && may("periods", "update") && <Button variant="outline" onClick={() => {
            void confirmDiscardUnsavedChanges().then(proceed => { if (proceed) { setEditor(null); setOffset(false); setReopen(false); setComparatives(true); } });
          }}>{t("single-entry-comparatives")}</Button>}
          {workspace.comparatives && <p className="text-sm text-muted-foreground">{t(workspace.comparatives.omitted ? "single-entry-omit-comparatives" : "single-entry-source-reference")}{workspace.comparatives.source_reference && `: ${workspace.comparatives.source_reference}`}</p>}
          {!statements && <p>{t("single-entry-preview-help")}</p>}
          {statements && <>
            <p>{t(statements.final ? "single-entry-statement-final" : "single-entry-statement-preview")} · {formatTemporal(statements.generated_at)}</p>
            <h2 className="font-semibold">{t("single-entry-income-expenses")}</h2>{statementGrid(statements.income_and_expenses)}
            <h2 className="font-semibold">{t("single-entry-assets-liabilities")}</h2>{statementGrid(statements.assets_and_liabilities)}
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
                  await save(() => api.singleEntryClosePeriod({ profile_name: profile, period_id: period.id, expected_fingerprint: statements.fingerprint }));
                }
              })();
            }}>{t(statements.final ? "single-entry-reopen" : "single-entry-close")}</Button>}
          </>}
          {reopen && period && statements?.final && <form className="grid gap-3 rounded border p-3" data-dirty={reason ? "true" : undefined} onSubmit={event => { event.preventDefault(); void save(() => api.singleEntryReopenPeriod({ profile_name: profile, period_id: period.id, expected_fingerprint: statements.fingerprint, reason })); }}>
            <p>{t("single-entry-reopen-help")}</p><label className="grid gap-1">{t("single-entry-reason")}<Input required value={reason} onChange={event => setReason(event.target.value)} /></label><div className="flex gap-2"><Button type="submit">{t("single-entry-reopen")}</Button><Button type="button" variant="outline" onClick={() => { setReopen(false); setReason(""); }}>{t("common-cancel")}</Button></div>
          </form>}
        </>}
      </fieldset>
    </>}
  </PageLayout>;
}
