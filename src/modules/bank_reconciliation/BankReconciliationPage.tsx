import { useLocation } from "react-router-dom";
import type { ProtectedRecord } from "@/records/protection/model";
import { unlockWithReview } from "@/records/components/OwnerMoveReview";
import { translateSystemMessage } from "@/i18n";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CheckCircle2, CircleAlert, Upload } from "lucide-react";
import { bankReconciliationApi } from "@/modules/bank_reconciliation/api";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { BANK_RECONCILIATION_MODULE, moduleScope } from "@/modules/shared/modules";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { permissionsPermit } from "@/auth/authz";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { confirmDiscardUnsavedChanges, preparePageChange, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { chooseAnalysisMode, workspaceForPreview } from "./analysisChoice";
import { BANK_BINDINGS_TABLE, BANK_BINDING_SOURCES_TABLE, MatchState, ReviewState, bankNames, emptyBinding, canCommitPreview, needsAttention,
  type DuplicateDecision, type BankWorkspace, type BankBinding, type BankPreview, type BankDetail, type BankEntry,
  type AccountReview, type ResolutionGroup, type SourceBinding } from "@/modules/bank_reconciliation/bankReconciliation";
import { BankBindingEditor, BankSelect, saveBankBinding } from "@/modules/bank_reconciliation/components/BankBindingEditor";
import { BankTransactionReview } from "@/modules/bank_reconciliation/components/BankTransactionReview";
import { BankRecordDraft } from "@/modules/bank_reconciliation/components/BankRecordDraft";
import { PageLayout, PageHeaderRow } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { PendingLabel } from "@/shared/ui/pending-label";
import { Input } from "@/shared/ui/input";
import { Hint } from "@/shared/ui/hint";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

export default function BankReconciliationPage() {
  const profile = useWorkspace((state) => state.selectedProfile);
  const record: ProtectedRecord | undefined = useLocation().state?.protectedRecord;
  const target = record?.profile === profile ? record : undefined;
  const auth = useAuth();
  const connection = useConnection();
  useTranslation();
  const modules = useModuleConfiguration(moduleScope(profile));
  const blocked = moduleUnavailable(modules, BANK_RECONCILIATION_MODULE);
  const context = JSON.stringify([profile, auth.serverId, auth.userId, auth.role, auth.permissions, connection.endpoint, connection.status, modules.revision, blocked]);
  return <PageLayout>
    <PageHeaderRow><PageHeader title={tr("bank-title")} hint="bank-simple-description" /></PageHeaderRow>
    {!profile && <p>{tr("modules-choose-profile")}</p>}
    {profile && <ModuleNotice state={modules} module={BANK_RECONCILIATION_MODULE} />}
    {profile && !blocked && <BankWorkspaceView key={context} profile={profile} target={target} />}
  </PageLayout>;
}

function BankWorkspaceView({ profile, target }: { profile: string; target?: ProtectedRecord }) {
  const auth = useAuth();
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [workspace, setWorkspace] = useState<BankWorkspace | null>(null);
  const [bindingId, setBindingId] = useState("");
  const [review, setReview] = useState<AccountReview | null>(null);
  const [selectedEntry, setSelectedEntry] = useState("");
  const [matchedEntry, setMatchedEntry] = useState("");
  const [preview, setPreview] = useState<BankPreview | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateDecision[]>([]);
  const [editor, setEditor] = useState<BankBinding | null>(null);
  const [setup, setSetup] = useState(false);
  const [detail, setDetail] = useState<BankDetail | null>(null);
  const [draft, setDraft] = useState<{ entry: BankEntry; source: SourceBinding; amount: string } | null>(null);
  const [generation, setGeneration] = useState(0);
  const [error, setError] = useState("");
  const [savedImport, setSavedImport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [historyAction, setHistoryAction] = useState("");
  const [progress, setProgress] = useState("bank-loading");
  const alive = useRef(true);
  const occupied = useRef(false);
  const uploadInput = useRef<HTMLInputElement>(null);
  const operation = useRef<{ body: string; id: string } | null>(null);
  const binding = workspace?.bindings.find((binding) => binding.id === bindingId);
  const reviewArea = useRef<HTMLDivElement>(null);
  const guardAnalysis = useActionGuard(binding, preview, duplicates, selectedEntry, generation, draft);
  const permission = (table: string, action: string) => permissionsPermit(auth.permissions, `data:${profile}/${table}`, action);
  const manage = ["insert", "update"].every((action) => permission(BANK_BINDINGS_TABLE, action))
    && ["insert", "update", "delete"].every((action) => permission(BANK_BINDING_SOURCES_TABLE, action));
  const canAnalyse = permission("bank_runs", "insert") && permission("bank_matches", "read") && permission("bank_statements", "read");
  const canConfirm = permission("bank_matches", "insert");
  const exceptions = review?.items.filter(needsAttention) ?? [];
  const selected = review?.items.find((item) => item.entry.id === selectedEntry);
  const periodIssues = review?.issues.filter((issue) => !issue.entry_id) ?? [];

  function acceptReview(value: AccountReview, preferredEntry?: string) {
    const next = value.items.find((item) => item.entry.id === preferredEntry) ?? value.items.find(needsAttention);
    setReview(value); setSelectedEntry(next?.entry.id ?? ""); setDraft(null); setGeneration((value) => value + 1);
  }
  function workBusy(value: boolean) { occupied.current = value; if (alive.current) setBusy(value); }
  async function perform(task: () => Promise<void>, label: string, action = "") {
    if (occupied.current || !alive.current) return;
    workBusy(true); setHistoryAction(action); setProgress(label); setError("");
    try { await task(); }
    catch (error) { if (alive.current) setError(translateError(error)); }
    finally { if (alive.current) setHistoryAction(""); workBusy(false); }
  }
  async function analyse(id: string, mode: 1 | 2 = 1, refreshing = false) {
    if (!alive.current) return;
    const retain = refreshing && review?.binding_id === id;
    if (!retain) setReview(null);
    setProgress("bank-analysing");
    try {
      const result = await bankReconciliationApi.bankReviewAccount(profile, id, canConfirm ? mode : 1);
      if (alive.current) acceptReview(result, retain ? selectedEntry : undefined);
    } catch (error) {
      if (alive.current) setReview(null);
      throw error;
    }
  }
  useEffect(() => registerUnsavedDiscardHandler(() => { setDuplicates([]); setEditor(null); setDraft(null); setGeneration((value) => value + 1); }), []);
  useEffect(() => {
    alive.current = true;
    void perform(async () => {
      const value = await bankReconciliationApi.bankWorkspace(profile);
      if (!alive.current) return;
      setWorkspace(value);
      const table = value.tables.find(item => item.name === target?.table);
      if (target && table && canAnalyse) {
        for (const binding of value.bindings.filter(item => item.sources.some(source => source.table_id === table.id))) {
          if (!value.statements.some(statement => statement.binding_id === binding.id)) continue;
          const account = await bankReconciliationApi.bankReviewAccount(profile, binding.id, 1);
          if (!alive.current) return;
          const found = account.items.find(item => item.matches.some(match => match.state === MatchState.Confirmed &&
            match.allocations.some(({ record }) => record.table_id === table.id && record.row_id === target.id)));
          if (found) {
            setBindingId(binding.id);
            setMatchedEntry(found.entry.id);
            acceptReview(account, found.entry.id);
            return;
          }
        }
      }
      const id = value.bindings[0]?.id ?? "";
      setBindingId(id); setSetup(!id);
      if (id && canAnalyse && value.statements.some((statement) => statement.binding_id === id)) await analyse(id);
    }, "bank-loading");
    return () => { alive.current = false; };
  }, [profile]);

  async function selectAccount(id: string) {
    if (!await confirmDiscardUnsavedChanges() || !alive.current) return;
    setBindingId(id); setReview(null); setPreview(null); setDuplicates([]); setDetail(null); setSavedImport(false); setSelectedEntry("");
    if (id && canAnalyse) await perform(() => analyse(id), "bank-analysing");
  }
  async function upload(file: File | undefined) {
    if (!file) return;
    if (file.size === 0 || file.size > 8 * 1024 * 1024) { setError(tr("bank-file-size")); return; }
    if (!await confirmDiscardUnsavedChanges() || !alive.current) return;
    setPreview(null); setDuplicates([]); setReview(null); setDetail(null); setSavedImport(false);
    await perform(async () => {
      const contents = Array.from(new Uint8Array(await file.arrayBuffer()));
      if (!alive.current) return;
      const value = await bankReconciliationApi.bankPreviewImport(profile, "", file.name, contents);
      if (!alive.current) return;
      const current = await workspaceForPreview(workspace, value.binding_id, () => bankReconciliationApi.bankWorkspace(profile));
      if (!alive.current) return;
      setWorkspace(current);
      setBindingId(value.binding_id); setPreview(value);
      if (value.existing_import_id && canAnalyse) await analyse(value.binding_id);
    }, "bank-reading-file");
  }
  function runAnalysis(importing: BankPreview | null) {
    if (!binding || !canAnalyse || occupied.current) return;
    if (importing && (importing.binding_id !== binding.id || importing.existing_import_id
      || !permission("bank_imports", "import") || !canCommitPreview(importing, duplicates))) return;
    return guardAnalysis(async isCurrent => {
      if (!preparePageChange()) return;
      // Only a new review replaces these drafts. Keep setup and pending duplicate decisions intact.
      const dirtyReview = () => !!reviewArea.current?.querySelector("[data-dirty='true']");
      const dirty = dirtyReview();
      const mode = await chooseAnalysisMode(binding, importing, canConfirm, dirty);
      if (!mode || !isCurrent() || dirty !== dirtyReview()) return;
      await perform(async () => {
        const sameAccount = (latest: BankWorkspace) =>
          JSON.stringify(latest.bindings.find(item => item.id === binding.id)) === JSON.stringify(binding);
        if (importing) {
          const before = await bankReconciliationApi.bankWorkspace(profile);
          if (!isCurrent()) return;
          if (!sameAccount(before)) throw new Error(tr("bank-binding-changed"));
          await bankReconciliationApi.bankCommitImport(profile, importing.token, duplicates);
          if (!alive.current) return;
          setPreview(null); setDuplicates([]); setSavedImport(true); setReview(null); setDraft(null);
        }
        const value = await bankReconciliationApi.bankWorkspace(profile);
        if (!alive.current || (!importing && !isCurrent())) return;
        if (!sameAccount(value)) throw new Error(tr("bank-binding-changed"));
        setWorkspace(value);
        await analyse(binding.id, mode, !importing);
      }, importing ? "bank-saving-import" : "bank-analysing");
    });
  }
  async function resolve(entryId: string, groups: ResolutionGroup[], reason: string) {
    const body = JSON.stringify([entryId, groups, reason]);
    if (operation.current?.body !== body) operation.current = { body, id: crypto.randomUUID() };
    const id = operation.current.id;
    await perform(async () => {
      await bankReconciliationApi.bankResolveTransaction(profile, entryId, groups, reason, id);
      operation.current = null;
      if (alive.current) await analyse(bindingId);
    }, "bank-saving-resolution");
  }
  async function undo(id: string, reason: string) {
    await perform(async () => {
      const match = await unlockWithReview(tr("bank-undo"), id,
        token => bankReconciliationApi.bankUndoMatch(profile, id, reason, token),
        () => bankReconciliationApi.previewBankUndoMatch(profile, id, reason));
      if (!match) return;
      operation.current = null;
      if (alive.current) await analyse(bindingId);
    }, "bank-saving-resolution");
  }
  async function openItem(id: string) {
    if (await confirmDiscardUnsavedChanges() && alive.current) { setSelectedEntry(id); setDraft(null); }
  }
  async function download(importId: string, statementId: string) {
    await perform(async () => {
      const file = await bankReconciliationApi.bankSourceFile(profile, importId);
      if (!alive.current) return;
      const url = URL.createObjectURL(new Blob([Uint8Array.from(file.contents)], { type: "application/xml" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = file.filename; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "bank-loading", `download:${statementId}`);
  }

  return <div className="grid gap-5" aria-busy={busy} data-dirty={duplicates.length ? "true" : undefined}>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {savedImport && !review && <p role="status" className="text-sm">{tr("bank-import-saved")}</p>}
    <div className="flex flex-wrap items-end gap-3">
      {!!workspace?.bindings.length && <div className="min-w-64 flex-1"><BankSelect disabled={busy} label={tr("bank-account")} value={bindingId}
        options={workspace.bindings.map((binding) => ({ value: binding.id, label: `${binding.name} · ${binding.currency}` }))} onChange={(id) => void selectAccount(id)} /></div>}
      <Button variant="outline" disabled={busy || !binding || !canAnalyse} onClick={() => void runAnalysis(null)}>
        <PendingLabel pending={busy && progress === "bank-analysing"} label={tr("bank-analyse-again")} pendingLabel={tr("bank-analysing")} />
      </Button>
      <Button variant="ghost" disabled={busy} onClick={async () => { if (!setup || await confirmDiscardUnsavedChanges()) { if (alive.current) setSetup((value) => !value); } }}>{tr("bank-setup")}</Button>
    </div>
    {setup && <section className="grid gap-3 rounded-xl border p-5 max-sm:p-3">
      <h2 className="flex items-center gap-1.5 font-semibold">{tr("bank-setup")}<Hint id="bank-setup-help" /></h2>
      {manage && <div className="flex gap-2 max-sm:flex-wrap"><Button disabled={busy} onClick={async () => { if (await confirmDiscardUnsavedChanges() && alive.current) setEditor(emptyBinding()); }}>{tr("bank-add-account")}</Button>
        {binding && <Button variant="outline" disabled={busy} onClick={async () => { if (await confirmDiscardUnsavedChanges() && alive.current) setEditor(binding); }}>{tr("bank-edit-binding")}</Button>}</div>}
      {!manage && <p>{tr("bank-setup-admin")}</p>}
      {editor && <BankBindingEditor key={`${editor.id}:${editor.revision}`} profile={profile} initial={editor} tables={workspace?.tables ?? []} busy={busy}
        onCancel={() => { void confirmDiscardUnsavedChanges().then((ok) => { if (ok && alive.current) setEditor(null); }); }}
        onSave={(value, openingBalance) => void perform(async () => {
          const savedId = await saveBankBinding(profile, value, openingBalance);
          if (!alive.current) return;
          setEditor(null); setReview(null); setPreview(null); setDuplicates([]);
          const workspace = await bankReconciliationApi.bankWorkspace(profile);
          if (!alive.current) return;
          setWorkspace(workspace); setBindingId(savedId); setSetup(false);
          if (workspace.statements.some((statement) => statement.binding_id === savedId) && canAnalyse) await analyse(savedId);
        }, "bank-saving-setup")} />}
      <details><summary className="cursor-pointer text-sm">{tr("bank-support")}<Hint id="bank-support-help" /></summary>
        <ul className="text-sm">{workspace?.support.map((support) => <li key={support.bank}>{bankNames[support.bank]} · camt.053 · {tr(support.state === 2 ? "bank-confirmed-support" : "bank-unverified")}</li>)}</ul></details>
    </section>}
    <section className="grid gap-3 rounded-xl border-2 border-dashed bg-muted p-6 max-sm:p-4">
      <div className="flex items-center gap-3"><Upload aria-hidden className="h-6 w-6 text-muted-foreground" /><div><h2 className="flex items-center gap-1.5 font-semibold">{tr("bank-upload")}<Hint id="bank-upload-recognise" /></h2></div></div>
      <Input ref={uploadInput} aria-label={tr("bank-upload")} type="file" accept=".xml,application/xml,text/xml" disabled={busy || !workspace?.bindings.length || !permission("bank_imports", "import") || !canAnalyse}
        onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ""; }} />
      {!workspace?.bindings.length && <p className="text-sm">{tr("bank-first-setup")}</p>}
      {workspace?.bindings.length && !canAnalyse ? <p className="text-sm">{tr("bank-review-permission")}</p> : null}
    </section>
    {busy && <p role="status" aria-live="polite" className={historyAction || (review && progress === "bank-analysing") ? "sr-only" : "rounded-lg bg-muted p-4"}>{tr(progress)}</p>}
    {preview && <section className="grid gap-3 rounded-xl border p-5 max-sm:p-3">
      <h2 className="font-semibold">{preview.existing_import_id ? tr("bank-already-imported") : tr("bank-ready-import")}</h2>
      {binding && <p className="max-sm:break-words">{binding.name} · {binding.iban}</p>}
      {preview.issues.map((issue, index) => <p key={index} className="text-sm">{translateSystemMessage(issue.message)}</p>)}
      {preview.statements.map((statement) => <div key={statement.statement.bank_reference} className="grid gap-2">
        <p>{formatTemporal(statement.statement.from_date)} – {formatTemporal(statement.statement.to_date)} · {statement.entries.length} {tr("bank-transactions")} · {statement.statement.closing_balance.amount} {statement.statement.closing_balance.currency}</p>
        {statement.issues.filter((issue) => issue.kind !== 4).map((issue, index) => <p key={index} className="text-sm text-muted-foreground">{translateSystemMessage(issue.message)}</p>)}
        {statement.issues.filter((issue) => issue.kind === 4).map((issue) => {
          const reference = statement.statement.bank_reference;
          const decision = duplicates.find((decision) => decision.statement_reference === reference && String(decision.entry_index) === issue.entry_id);
          const change = (patch: Partial<DuplicateDecision>) => setDuplicates((values) => {
            const next = { statement_reference: reference, entry_index: Number(issue.entry_id), choice: 0 as const, existing_entry_id: "", reason: "", existing_statement_reference: "", existing_entry_index: 0, ...decision, ...patch };
            return [...values.filter((value) => !(value.statement_reference === reference && String(value.entry_index) === issue.entry_id)), next];
          });
          const entry = statement.entries[Number(issue.entry_id)];
          return <fieldset key={issue.entry_id} disabled={busy} className="grid gap-2 rounded-lg border p-3">
            <legend>{tr("bank-duplicate")}</legend><p className="text-sm">{entry?.amount.amount} {entry?.amount.currency} · {entry?.counterparty} · {entry?.reference}</p>
            <BankSelect label={tr("bank-decision")} value={decision ? String(decision.choice) : ""} options={[{ value: "1", label: tr("bank-keep-separate") }, { value: "2", label: tr("bank-use-existing") }]}
              onChange={(value) => { if (value === "1" || value === "2") change({ choice: Number(value) as 1 | 2, existing_entry_id: value === "2" ? issue.record_id : "", existing_statement_reference: value === "2" ? issue.duplicate_statement_reference : "", existing_entry_index: value === "2" ? issue.duplicate_entry_index : 0 }); }} />
            <label className="grid gap-1 text-sm">{tr("bank-reason")}<Input value={decision?.reason ?? ""} maxLength={2000} onChange={(event) => change({ reason: event.target.value })} /></label>
          </fieldset>;
        })}
        <details><summary className="cursor-pointer text-sm">{tr("bank-details")}</summary><div className="max-h-64 overflow-auto"><Table><TableBody>
          {statement.entries.map((entry, index) => <TableRow key={index}><TableCell>{formatTemporal(entry.booking_date)}</TableCell><TableCell>{entry.amount.amount}</TableCell><TableCell>{entry.counterparty}</TableCell><TableCell>{entry.reference}</TableCell></TableRow>)}
        </TableBody></Table></div></details>
      </div>)}
      {!preview.existing_import_id && <Button className="justify-self-start" disabled={busy || !binding || !canAnalyse || !permission("bank_imports", "import") || !canCommitPreview(preview, duplicates)} onClick={() => void runAnalysis(preview)}>{tr("bank-import-analyse")}</Button>}
    </section>}
    {review && <div ref={reviewArea} className="contents" inert={busy}>
      <section aria-live="polite" className={`flex items-start gap-4 rounded-xl border p-5 max-sm:gap-3 max-sm:p-3 ${review.state === ReviewState.Complete ? "border-success-text bg-success-surface text-success-surface-foreground" : "bg-muted"}`}>
        {review.state === ReviewState.Complete ? <CheckCircle2 aria-hidden className="mt-1 h-7 w-7 shrink-0 text-success-text" /> : <CircleAlert aria-hidden className="mt-1 h-7 w-7 shrink-0 text-warning-text" />}
        <div className="grid min-w-0 gap-2"><h2 className="text-xl font-semibold max-sm:text-lg">{tr(review.state === ReviewState.Complete ? "bank-all-good" : review.state === ReviewState.Setup ? "bank-finish-setup" : review.total_count || periodIssues.length ? "bank-attention-title" : "bank-upload-first")}</h2>
          {review.through_date && <p>{tr(review.state === ReviewState.Complete ? "bank-reconciled-through" : "bank-through-date")}: {formatTemporal(review.through_date)}</p>}
          <p className="text-sm">{review.resolved_count} / {review.total_count} {tr("bank-resolved-transactions")}{review.automatically_resolved > 0 && ` · ${review.automatically_resolved} ${tr("bank-automatic-count")}`}</p>
          {review.state !== ReviewState.Complete && review.reconciliation?.reconciled_through && <p className="text-sm">{tr("bank-reconciled-through")}: {formatTemporal(review.reconciliation.reconciled_through)}</p>}
          <p className="text-xs text-muted-foreground">{tr("bank-calculated-at")}: {formatTemporal(review.calculated_at)}<Hint id="bank-rerun-help" /></p>
        </div>
      </section>
      {periodIssues.length > 0 && <section className="grid gap-3 rounded-xl border p-5 max-sm:p-3"><h3 className="font-medium">{tr("bank-period-attention")}</h3>
        {periodIssues.map((issue, index) => <div key={index} className="grid gap-2 text-sm"><p>{translateSystemMessage(issue.message)}</p>
          {issue.kind === 7 && <Button variant="outline" disabled={busy} className="justify-self-start" onClick={() => uploadInput.current?.click()}>{tr("bank-upload-missing")}</Button>}
          {review.state === ReviewState.Setup && <Button variant="outline" disabled={busy} className="justify-self-start" onClick={() => setSetup(true)}>{tr("bank-setup")}</Button>}
        </div>)}</section>}
      {exceptions.length > 0 && <section className="grid gap-3"><h2 className="font-semibold">{tr("bank-attention-title")} · {exceptions.length}</h2>
        {exceptions.map((item) => item.entry.id === selectedEntry ? null : <Button key={item.entry.id} variant="outline" disabled={busy} className="h-auto justify-between gap-4 whitespace-normal p-4 text-left max-sm:gap-2 max-sm:p-3" onClick={() => void openItem(item.entry.id)}>
          <span>{item.entry.counterparty || item.entry.reference || tr("bank-transaction")}<span className="ml-2 text-xs text-muted-foreground">{formatTemporal(item.entry.booking_date)}</span></span><span>{item.entry.amount.amount} {item.entry.amount.currency}</span>
        </Button>)}
      </section>}
      {selected && binding && <BankTransactionReview key={`${selected.entry.id}:${generation}`} profile={profile} item={selected} showMatches={matchedEntry === selected.entry.id} binding={binding} tables={workspace?.tables ?? []}
        issues={review.issues.filter((issue) => issue.entry_id === selected.entry.id)} busy={busy || !!draft} canConfirm={canConfirm} canUndo={permission("bank_matches", "update")}
        canCreate={(table) => permission(table, "insert")}
        onResolve={(groups, reason) => void resolve(selected.entry.id, groups, reason)} onUndo={(id, reason) => void undo(id, reason)}
        onCreate={(source, amount) => { void confirmDiscardUnsavedChanges().then((ok) => { if (ok && alive.current) setDraft({ entry: selected.entry, source, amount }); }); }} />}
      {draft && binding && workspace?.tables.some((table) => table.id === draft.source.table_id) && <BankRecordDraft key={`${draft.entry.id}:${draft.source.kind}:${draft.source.table_id}`} profile={profile} binding={binding}
        source={draft.source} table={workspace.tables.find((table) => table.id === draft.source.table_id)!} entry={draft.entry} amount={draft.amount} onBusy={workBusy}
        onCancel={() => { void confirmDiscardUnsavedChanges().then((ok) => { if (ok && alive.current) setDraft(null); }); }}
        onSaved={async () => { try { if (alive.current) await analyse(bindingId); } catch (error) { if (alive.current) setError(`${tr("bank-record-saved")} ${translateError(error)}`); } finally { workBusy(false); } }} />}
      <details className="rounded-xl border p-5 max-sm:p-3"><summary className="cursor-pointer font-medium">{tr("bank-details")} · {review.resolved_count} {tr("bank-resolved-transactions")}</summary>
        <div className="mt-3 grid gap-2">{review.items.filter((item) => !needsAttention(item)).map((item) => <Button key={item.entry.id} variant="ghost" disabled={busy} className="justify-between max-sm:h-auto max-sm:gap-2 max-sm:whitespace-normal max-sm:text-left" onClick={() => void openItem(item.entry.id)}>
          <span>{item.entry.counterparty || item.entry.reference || tr("bank-transaction")}</span><span>{item.entry.amount.amount} {item.entry.amount.currency}</span></Button>)}</div>
        {review.reconciliation && <Table><TableHeader><TableRow><TableHead>{tr("bank-source")}</TableHead><TableHead>{tr("bank-opening")}</TableHead><TableHead>{tr("bank-closing")}</TableHead></TableRow></TableHeader><TableBody>
          <TableRow><TableCell>{tr("bank-statements")}</TableCell><TableCell>{review.reconciliation.statement_opening_balance?.amount || "—"}</TableCell><TableCell>{review.reconciliation.statement_closing_balance?.amount || "—"}</TableCell></TableRow>
          <TableRow><TableCell>{tr("bank-kind-3")}</TableCell><TableCell>{review.reconciliation.ledger_opening_balance.amount}</TableCell><TableCell>{review.reconciliation.ledger_closing_balance.amount}</TableCell></TableRow>
        </TableBody></Table>}
      </details>
    </div>}
    {!!workspace?.statements.length && <details className="rounded-xl border p-5 max-sm:p-3"><summary className="cursor-pointer font-medium">{tr("bank-history")}</summary>
      <div className="mt-3 grid gap-3">{workspace.statements.filter((statement) => statement.binding_id === bindingId).map((statement) => <div key={statement.id} className="flex flex-wrap items-center gap-3 text-sm">
        <span className="flex-1 max-sm:basis-full max-sm:break-all">{statement.filename} · {formatTemporal(statement.from_date)} – {formatTemporal(statement.to_date)}</span>
        <Button variant="outline" disabled={busy || !permission("bank_imports", "read")} onClick={() => void download(statement.import_id, statement.id)}>
          <PendingLabel pending={historyAction === `download:${statement.id}`} label={tr("bank-download")} pendingLabel={tr("bank-loading")} />
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => void perform(async () => { const detail = await bankReconciliationApi.bankStatement(profile, statement.id); if (alive.current) setDetail(detail); }, "bank-loading", `details:${statement.id}`)}>
          <PendingLabel pending={historyAction === `details:${statement.id}`} label={tr("bank-details")} pendingLabel={tr("bank-loading")} />
        </Button>
      </div>)}</div>
      {detail && <ul className="mt-4 grid gap-2 text-sm">{detail.history.map((event) => <li key={event.id}>{formatTemporal(event.created_at)} · {event.actor} · {tr(`bank-action-${event.action}`)} · {event.reason}</li>)}</ul>}
    </details>}
  </div>;
}
