import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { BANK_RECONCILIATION_MODULE, moduleScope } from "@/lib/modules";
import { ModuleNotice, moduleUnavailable } from "@/components/modules/ModuleNotice";
import { canManage, permissionsPermit, STRUCT_TABLE } from "@/lib/authz";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/lib/temporal";
import { confirmDiscardUnsavedChanges, registerUnsavedDiscardHandler } from "@/lib/unsaved";
import { SourceKind, EntryState, MatchState, bankNames, emptyBinding, entryState, candidateKey, selectedAllocations, canCommitPreview, type DuplicateDecision,
  type BankWorkspace, type BankBinding, type BankPreview, type BankDetail, type BankSuggestions, type BankReconciliation, type BankIssue } from "@/lib/bankReconciliation";
import { BankBindingEditor, BankSelect } from "@/components/modules/BankBindingEditor";
import { PageLayout, PageHeaderRow } from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

function Issues({ issues }: { issues: BankIssue[] }) {
  return issues.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm">{issues.map((issue, index) =>
    <li key={index} className={issue.blocking ? "text-destructive" : "text-muted-foreground"}>{issue.message}</li>)}</ul>;
}

export default function BankReconciliationPage() {
  const profile = useWorkspace((state) => state.selectedProfile);
  const auth = useAuth();
  const connection = useConnection();
  useTranslation();
  const modules = useModuleConfiguration(moduleScope(profile));
  const blocked = moduleUnavailable(modules, BANK_RECONCILIATION_MODULE);
  const context = JSON.stringify([profile, auth.serverId, auth.userId, auth.role, auth.permissions, connection.endpoint, connection.status, modules.revision, blocked]);
  return <PageLayout>
    <PageHeaderRow><PageHeader title={tr("bank-title")} description={tr("bank-description")} /></PageHeaderRow>
    {!profile && <p>{tr("modules-choose-profile")}</p>}
    {profile && <ModuleNotice state={modules} module={BANK_RECONCILIATION_MODULE} />}
    {profile && !blocked && <BankWorkspaceView key={context} profile={profile} />}
  </PageLayout>;
}

function BankWorkspaceView({ profile }: { profile: string }) {
  const auth = useAuth();
  const navigate = useNavigate();
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [workspace, setWorkspace] = useState<BankWorkspace | null>(null);
  const [bindingId, setBindingId] = useState("");
  const [editor, setEditor] = useState<BankBinding | null>(null);
  const [preview, setPreview] = useState<BankPreview | null>(null);
  const [duplicateDecisions, setDuplicateDecisions] = useState<DuplicateDecision[]>([]);
  const [matchQuery, setMatchQuery] = useState("");
  const [detail, setDetail] = useState<BankDetail | null>(null);
  const [entryId, setEntryId] = useState("");
  const [kind, setKind] = useState<SourceKind>(SourceKind.Invoice);
  const [filter, setFilter] = useState("all");
  const [suggestions, setSuggestions] = useState<BankSuggestions | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [throughDate, setThroughDate] = useState("");
  const [report, setReport] = useState<BankReconciliation | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const running = useRef(false);
  const operation = useRef<{ input: string; id: string } | null>(null);
  const binding = workspace?.bindings.find((binding) => binding.id === bindingId);
  const entry = detail?.entries.find((entry) => entry.id === entryId);
  const dirty = Object.values(amounts).some(Boolean) || !!reason || duplicateDecisions.length > 0;
  const permission = (table: string, action: string) => permissionsPermit(auth.permissions, `data:${profile}/${table}`, action);
  const manage = canManage(auth.permissions, STRUCT_TABLE);

  async function perform<T>(task: () => Promise<T>, accept: (result: T) => void = () => {}) {
    if (running.current) return;
    running.current = true; setBusy(true); setError("");
    try { const result = await task(); if (alive.current) accept(result); }
    catch (error) { if (alive.current) setError(translateError(error)); }
    finally { running.current = false; if (alive.current) setBusy(false); }
  }

  function resetReview() { setEntryId(""); setMatchQuery(""); setSuggestions(null); setAmounts({}); setReason(""); operation.current = null; }
  useEffect(() => registerUnsavedDiscardHandler(() => { resetReview(); setDuplicateDecisions([]); setEditor(null); }), []);
  useEffect(() => {
    alive.current = true;
    void perform(() => api.bankWorkspace(profile), (workspace) => { setWorkspace(workspace); setBindingId(workspace.bindings[0]?.id ?? ""); });
    return () => { alive.current = false; };
  }, [profile]);

  async function refresh() {
    if (!await confirmDiscardUnsavedChanges()) return;
    setPreview(null); setDuplicateDecisions([]); setReport(null); setDetail(null); resetReview();
    await perform(() => api.bankWorkspace(profile), setWorkspace);
  }

  async function selectBinding(id: string) {
    if (!await confirmDiscardUnsavedChanges()) return;
    setBindingId(id); setPreview(null); setDuplicateDecisions([]); setDetail(null); setReport(null); resetReview();
  }

  async function upload(file: File | undefined) {
    if (!file || !bindingId) return;
    if (file.size > 8 * 1024 * 1024 || file.size === 0) { setError(tr("bank-file-size")); return; }
    if (!await confirmDiscardUnsavedChanges() || !alive.current) return;
    setPreview(null); setDuplicateDecisions([]);
    await perform(async () => api.bankPreviewImport(profile, bindingId, file.name, Array.from(new Uint8Array(await file.arrayBuffer()))), setPreview);
  }

  async function selectStatement(id: string) {
    if (!await confirmDiscardUnsavedChanges()) return;
    resetReview(); setDetail(null);
    await perform(() => api.bankStatement(profile, id), setDetail);
  }

  async function suggest(id: string, selectedKind: SourceKind, query = "") {
    if (!await confirmDiscardUnsavedChanges()) return;
    setMatchQuery(query); setEntryId(id); setKind(selectedKind); setSuggestions(null); setAmounts({}); setReason(""); operation.current = null;
    await perform(() => api.bankSuggestMatches(profile, id, selectedKind, query), setSuggestions);
  }

  async function confirm() {
    if (!entry || !detail) return;
    let allocations;
    try { allocations = selectedAllocations(suggestions?.candidates ?? [], amounts); }
    catch (error) { setError(translateError(error)); return; }
    if (!allocations.length) { setError(tr("bank-choose-allocations")); return; }
    const input = JSON.stringify([entry.id, kind, allocations, reason]);
    if (operation.current?.input !== input) operation.current = { input, id: crypto.randomUUID() };
    const operationId = operation.current.id;
    await perform(async () => {
      await api.bankConfirmMatch(profile, entry.id, kind, allocations, reason, operationId);
      return api.bankStatement(profile, detail.statement.id);
    }, (detail) => { setDetail(detail); resetReview(); setReport(null); });
  }

  async function undo(id: string) {
    if (!detail || !reason.trim()) { setError(tr("bank-undo-reason")); return; }
    await perform(async () => { await api.bankUndoMatch(profile, id, reason); return api.bankStatement(profile, detail.statement.id); },
      (detail) => { setDetail(detail); resetReview(); setReport(null); });
  }

  async function download() {
    if (!detail) return;
    await perform(() => api.bankSourceFile(profile, detail.statement.import_id), (file) => {
      const url = URL.createObjectURL(new Blob([Uint8Array.from(file.contents)], { type: "application/xml" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = file.filename; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  async function openTable(id: string) {
    const table = workspace?.tables.find((table) => table.id === id);
    if (table && await confirmDiscardUnsavedChanges() && alive.current && useWorkspace.getState().openRecordBuffer(profile, table.name)) navigate("/record?view=grid");
  }

  return <div className="grid gap-5" data-dirty={dirty ? "true" : undefined}>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {busy && <p role="status">{tr("msg-loading")}</p>}
    <fieldset disabled={busy} className="flex flex-wrap items-end gap-3">
      <div className="min-w-64 flex-1"><BankSelect label={tr("bank-account")} value={bindingId} options={workspace?.bindings.map((binding) => ({ value: binding.id, label: `${binding.name} · ${binding.iban} · ${binding.currency}` })) ?? []} onChange={(value) => void selectBinding(value)} /></div>
      <Button variant="outline" onClick={() => void refresh()}>{tr("msg-refresh")}</Button>
      {manage && <Button variant="outline" onClick={async () => { if (await confirmDiscardUnsavedChanges()) setEditor(emptyBinding()); }}>{tr("bank-add-account")}</Button>}
      {manage && binding && <Button variant="outline" onClick={async () => { if (await confirmDiscardUnsavedChanges()) setEditor(binding); }}>{tr("bank-edit-binding")}</Button>}
    </fieldset>
    {editor && <BankBindingEditor key={`${editor.id}:${editor.revision}`} profile={profile} initial={editor} tables={workspace?.tables ?? []} busy={busy}
      onCancel={() => { void confirmDiscardUnsavedChanges().then((confirmed) => { if (confirmed) setEditor(null); }); }}
      onSave={(draft) => void perform(async () => {
        const binding = await api.bankSaveBinding(profile, draft);
        const workspace = await api.bankWorkspace(profile);
        return { binding, workspace };
      }, ({ binding, workspace }) => { setWorkspace(workspace); setBindingId(binding.id); setEditor(null); setPreview(null); setDuplicateDecisions([]); setReport(null); setDetail(null); resetReview(); })} />}
    {workspace && <details className="rounded-md border p-3"><summary>{tr("bank-support")}</summary>
      <p className="my-2 text-sm">{tr("bank-support-help")}</p>
      <ul className="grid gap-1 text-sm">{workspace.support.map((support) => <li key={support.bank}>{bankNames[support.bank]} · camt.053 · {tr(support.state === 2 ? "bank-confirmed-support" : "bank-unverified")}</li>)}</ul>
    </details>}
    {binding && <>
      <fieldset disabled={busy || !permission("bank_imports", "import")} className="grid gap-2 rounded-md border p-4">
        <legend className="px-1 font-medium">{tr("bank-upload")}</legend>
        <Input aria-label={tr("bank-upload")} type="file" accept=".xml,application/xml,text/xml" onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ""; }} />
        <p className="text-sm text-muted-foreground">{tr("bank-upload-help")}</p>
      </fieldset>
      {preview && <div className="grid gap-3 rounded-md border p-4">
        <h2 className="font-medium">{tr("bank-preview")}</h2><Issues issues={preview.issues} />
        {preview.statements.map((preview, index) => <div key={index} className="grid gap-2">
          <p>{preview.statement.bank_reference} · {formatTemporal(preview.statement.from_date)} – {formatTemporal(preview.statement.to_date)} · {preview.statement.currency}</p>
          <p>{tr("bank-opening")}: {preview.statement.opening_balance} · {tr("bank-closing")}: {preview.statement.closing_balance} · {tr("bank-transactions")}: {preview.entries.length}</p>
          <Issues issues={preview.issues} />
          {preview.issues.filter((issue) => issue.kind === 4).map((issue) => {
            const reference = preview.statement.bank_reference;
            const decision = duplicateDecisions.find((decision) => decision.statement_reference === reference && String(decision.entry_index) === issue.entry_id);
            const change = (patch: Partial<DuplicateDecision>) => setDuplicateDecisions((decisions) => {
              const next = { statement_reference: reference, entry_index: Number(issue.entry_id), choice: 0 as const, existing_entry_id: "", reason: "", existing_statement_reference: "", existing_entry_index: 0, ...decision, ...patch };
              return [...decisions.filter((decision) => !(decision.statement_reference === reference && String(decision.entry_index) === issue.entry_id)), next];
            });
            return <fieldset key={issue.entry_id} disabled={busy} className="grid gap-2 rounded border p-3">
              <legend>{tr("bank-duplicate")} · {Number(issue.entry_id) + 1}</legend>
              <BankSelect label={tr("bank-decision")} value={decision ? String(decision.choice) : ""} options={[{ value: "1", label: tr("bank-keep-separate") }, { value: "2", label: tr("bank-use-existing") }]}
                onChange={(value) => { if (value === "1" || value === "2") change({ choice: Number(value) as 1 | 2, existing_entry_id: value === "2" ? issue.record_id : "", existing_statement_reference: value === "2" ? issue.duplicate_statement_reference : "", existing_entry_index: value === "2" ? issue.duplicate_entry_index : 0 }); }} />
              <label className="grid gap-1 text-sm">{tr("bank-reason")}<Input value={decision?.reason ?? ""} maxLength={2000} onChange={(event) => change({ reason: event.target.value })} /></label>
            </fieldset>;
          })}
          <details><summary>{tr("bank-transactions")}</summary><div className="max-h-80 overflow-auto"><Table><TableHeader><TableRow><TableHead>{tr("bank-booking-date")}</TableHead><TableHead>{tr("bank-amount")}</TableHead><TableHead>{tr("bank-reference")}</TableHead><TableHead>{tr("bank-counterparty")}</TableHead></TableRow></TableHeader>
            <TableBody>{preview.entries.map((entry, index) => <TableRow key={index}><TableCell>{formatTemporal(entry.booking_date)}</TableCell><TableCell>{entry.amount}</TableCell><TableCell>{entry.reference}</TableCell><TableCell>{entry.counterparty}</TableCell></TableRow>)}</TableBody></Table></div></details>
        </div>)}
        <Button disabled={busy || !canCommitPreview(preview, duplicateDecisions) || !permission("bank_imports", "import")} onClick={() => void perform(async () => {
          await api.bankCommitImport(profile, preview.token, duplicateDecisions); return api.bankWorkspace(profile);
        }, (workspace) => { setWorkspace(workspace); setPreview(null); setDuplicateDecisions([]); setReport(null); })}>{tr("bank-commit")}</Button>
      </div>}
      <section className="grid gap-3"><h2 className="font-medium">{tr("bank-statements")}</h2>
        <Table><TableHeader><TableRow><TableHead>{tr("bank-reference")}</TableHead><TableHead>{tr("bank-period")}</TableHead><TableHead>{tr("bank-opening")}</TableHead><TableHead>{tr("bank-closing")}</TableHead><TableHead>{tr("bank-review")}</TableHead></TableRow></TableHeader>
          <TableBody>{workspace?.statements.filter((statement) => statement.binding_id === binding.id).map((statement) => <TableRow key={statement.id}>
            <TableCell>{statement.bank_reference}</TableCell><TableCell>{formatTemporal(statement.from_date)} – {formatTemporal(statement.to_date)}</TableCell><TableCell>{statement.opening_balance}</TableCell><TableCell>{statement.closing_balance}</TableCell>
            <TableCell><Button variant="outline" disabled={busy} onClick={() => void selectStatement(statement.id)}>{tr("bank-review")}</Button></TableCell>
          </TableRow>)}</TableBody></Table>
      </section>
      {detail && <section className="grid gap-3 rounded-md border p-4">
        <div className="flex flex-wrap items-center gap-3"><h2 className="font-medium">{detail.statement.bank_reference}</h2><Button variant="outline" disabled={busy || !permission("bank_imports", "read")} onClick={() => void download()}>{tr("bank-download")}</Button></div>
        <div className="flex flex-wrap gap-3"><BankSelect disabled={busy} label={tr("bank-match-kind")} value={String(kind)} options={[1, 2, 3].map((value) => ({ value: String(value), label: tr(`bank-kind-${value}`) }))} onChange={(value) => {
          const selected = Number(value) as SourceKind;
          if (![1, 2, 3].includes(selected)) return;
          if (entryId) void suggest(entryId, selected); else setKind(selected);
        }} /><BankSelect disabled={busy} label={tr("bank-filter")} value={filter} options={["all", "1", "2", "3", "4"].map((value) => ({ value, label: tr(value === "all" ? "bank-all" : `bank-state-${value}`) }))} onChange={setFilter} /></div>
        <div className="max-h-96 overflow-auto"><Table><TableHeader><TableRow><TableHead>{tr("bank-booking-date")}</TableHead><TableHead>{tr("bank-amount")}</TableHead><TableHead>{tr("bank-reference")}</TableHead><TableHead>{tr("bank-counterparty")}</TableHead><TableHead>{tr("bank-status")}</TableHead><TableHead>{tr("bank-review")}</TableHead></TableRow></TableHeader>
          <TableBody>{detail.entries.filter((entry) => filter === "all" || entryState(entry, kind) === Number(filter)).map((entry) => <TableRow key={entry.id} data-state={entry.id === entryId ? "selected" : undefined}>
            <TableCell>{formatTemporal(entry.booking_date)}</TableCell><TableCell>{entry.amount} {entry.currency}</TableCell><TableCell>{entry.reference}<p className="text-xs text-muted-foreground">{entry.bank_reference}</p></TableCell><TableCell>{entry.counterparty}</TableCell>
            <TableCell>{tr(`bank-state-${entryState(entry, kind)}`)}</TableCell><TableCell><Button variant="outline" disabled={busy} onClick={() => void suggest(entry.id, kind)}>{tr("bank-review")}</Button></TableCell>
          </TableRow>)}</TableBody></Table></div>
        {entry && <fieldset disabled={busy} className="grid gap-3 rounded-md border p-3">
          <legend className="px-1 font-medium">{entry.amount} {entry.currency} · {entry.reference || entry.bank_reference}</legend>
          <p className="text-sm">{entry.description}</p>
          <div className="flex gap-2"><Input aria-label={tr("bank-search-match")} placeholder={tr("bank-search-match")} value={matchQuery} onChange={(event) => setMatchQuery(event.target.value)} />
            <Button variant="outline" onClick={() => void suggest(entry.id, kind, matchQuery)}>{tr("bank-search")}</Button></div>
          {suggestions?.ambiguous && <p className="text-sm text-muted-foreground">{tr("bank-ambiguous")}</p>}
          {suggestions && !suggestions.candidates.length && <p>{tr("bank-no-candidates")}</p>}
          {suggestions?.candidates.map((candidate) => <div key={candidateKey(candidate.record)} className="grid gap-2 rounded-md border p-3 md:grid-cols-3">
            <div><Button variant="link" onClick={() => void openTable(candidate.record.table_id)}>{workspace?.tables.find((table) => table.id === candidate.record.table_id)?.name} · {candidate.record.row_id}</Button><p>{candidate.reference} · {candidate.counterparty}</p><p>{formatTemporal(candidate.date)}</p></div>
            <div><p>{tr("bank-remaining")}: {candidate.remaining_amount} {entry.currency}</p><p className="text-xs text-muted-foreground">{candidate.evidence.join(" · ")}</p></div>
            <label className="grid gap-1 text-sm">{tr("bank-allocation")}<Input inputMode="decimal" value={amounts[candidateKey(candidate.record)] ?? ""} onChange={(event) => setAmounts((amounts) => ({ ...amounts, [candidateKey(candidate.record)]: event.target.value }))} /></label>
          </div>)}
          <label className="grid gap-1 text-sm">{tr("bank-reason")}<Input maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
          <Button disabled={!permission("bank_matches", "insert") || !Object.values(amounts).some(Boolean)} onClick={() => void confirm()}>{tr("bank-confirm-match")}</Button>
          {detail.matches.filter((match) => match.entry_id === entry.id && match.kind === kind).map((match) => <div key={match.id} className="flex flex-wrap items-center gap-3 text-sm">
            <span>{formatTemporal(match.created_at)} · {match.allocations.map((allocation) => `${allocation.amount} → ${allocation.record.row_id}`).join("; ")} · {tr(match.state === MatchState.Confirmed ? "bank-confirmed" : "bank-reversed")}</span>
            {match.state === MatchState.Confirmed && <Button variant="outline" disabled={!permission("bank_matches", "update")} onClick={() => void undo(match.id)}>{tr("bank-undo")}</Button>}
          </div>)}
          <p className="text-sm text-muted-foreground">{tr("bank-corrections-explicit")}</p>
          <div className="flex flex-wrap gap-2">{binding.sources.filter((source) => source.kind === kind).map((source) =>
            <Button key={source.table_id} variant="outline" onClick={() => void openTable(source.table_id)}>{tr("bank-open-source")} · {workspace?.tables.find((table) => table.id === source.table_id)?.name}</Button>)}</div>
        </fieldset>}
        <details><summary>{tr("bank-history")}</summary><ul className="mt-2 grid gap-2 text-sm">{detail.history.map((event) => <li key={event.id}>{formatTemporal(event.created_at)} · {event.actor} · {tr(`bank-action-${event.action}`)} {event.reason}</li>)}</ul></details>
      </section>}
      <fieldset disabled={busy} className="grid gap-3 rounded-md border p-4">
        <legend className="px-1 font-medium">{tr("bank-reconcile")}</legend>
        <label className="grid gap-1 text-sm">{tr("bank-through-date")}<Input type="date" value={throughDate} onChange={(event) => { setThroughDate(event.target.value); setReport(null); }} /></label>
        <Button disabled={!throughDate || !permission("bank_reconciliation_runs", "insert")} onClick={() => { setReport(null); void perform(() => api.bankReconcile(profile, bindingId, throughDate), setReport); }}>{tr("bank-reconcile")}</Button>
        {report && <>
          <p className="font-medium">{tr("bank-reconciled-through")}: {report.reconciled_through ? formatTemporal(report.reconciled_through) : tr("bank-not-reconciled")}</p>
          <p className="text-sm text-muted-foreground">{tr("bank-calculated-at")}: {formatTemporal(report.created_at)} · {tr("bank-rerun-help")}</p>
          <Table><TableHeader><TableRow><TableHead>{tr("bank-source")}</TableHead><TableHead>{tr("bank-opening")}</TableHead><TableHead>{tr("bank-closing")}</TableHead></TableRow></TableHeader><TableBody>
            <TableRow><TableCell>{tr("bank-statements")}</TableCell><TableCell>{report.statement_opening_balance || "—"}</TableCell><TableCell>{report.statement_closing_balance || "—"}</TableCell></TableRow>
            <TableRow><TableCell>{tr("bank-kind-3")}</TableCell><TableCell>{report.ledger_opening_balance}</TableCell><TableCell>{report.ledger_closing_balance}</TableCell></TableRow>
          </TableBody></Table>
          <Issues issues={report.issues} />
        </>}
      </fieldset>
    </>}
  </div>;
}
