import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { canManage as canManageArea, STRUCT_TABLE } from "@/lib/authz";
import { moduleScope } from "@/lib/modules";
import { confirmDiscardUnsavedChanges, registerUnsavedDiscardHandler } from "@/lib/unsaved";
import { ModuleNotice, moduleUnavailable } from "@/components/modules/ModuleNotice";
import { PageLayout } from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { type Binding, type Setup, DocumentKind, businessSetupIssues, businessSetupWarnings } from "./contracts";

export default function SalesPage() {
  const profile = useWorkspace(s => s.selectedProfile); const auth = useAuth(); const connection = useConnection();
  return <SalesScope key={JSON.stringify([profile, auth.serverId, auth.userId, auth.role, auth.permissions, connection.endpoint])} profile={profile} />;
}
function SalesScope({ profile }: { profile: string }) {
  useTranslation(); const navigate = useNavigate(); const auth = useAuth();
  const modules = useModuleConfiguration(moduleScope(profile)); const blocked = moduleUnavailable(modules, "sales");
  const [setup, setSetup] = useState<Setup | null>(null); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const emptyBinding = (): Binding => ({ table_id: "", state_column_id: "", customer_column_id: "", total_column_id: "", kind: DocumentKind.Quote, line_link_column_ids: [], revision: "0" });
  const [draft, setDraft] = useState<Binding>(emptyBinding);
  const [removing, setRemoving] = useState<Binding | null>(null);
  const alive = useRef(true); const running = useRef(false); const sequence = useRef(0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; sequence.current++; }; }, []);
  const reset = () => setDraft(emptyBinding());
  useEffect(() => registerUnsavedDiscardHandler(reset), []);
  async function load() {
    const request = ++sequence.current;
    if (!profile || blocked) { setSetup(null); return; }
    try { const value = await api.salesSetup(profile); if (alive.current && request === sequence.current) { setSetup(value); setError(""); } }
    catch (error) { if (alive.current && request === sequence.current) setError(translateError(error)); }
  }
  useEffect(() => { void load(); return () => { sequence.current++; }; }, [profile, blocked, modules.revision]);
  async function save() {
    if (running.current) return; running.current = true; setBusy(true); setError("");
    try { await api.salesSaveBinding(profile, draft); if (alive.current) { reset(); await load(); } }
    catch (error) { if (alive.current) setError(translateError(error)); }
    finally { running.current = false; if (alive.current) setBusy(false); }
  }
  async function remove() {
    if (!removing || running.current) return; running.current = true; setBusy(true); setError("");
    try { const next = await api.salesRemoveBinding(profile, removing); if (alive.current) { setSetup(next); setRemoving(null); } }
    catch (error) { if (alive.current) setError(translateError(error)); }
    finally { running.current = false; if (alive.current) setBusy(false); }
  }
  async function open(name: string) {
    if (!await confirmDiscardUnsavedChanges() || !alive.current) return;
    if (useWorkspace.getState().openRecordBuffer(profile, name)) navigate("/record?view=grid");
  }
  const canManage = canManageArea(auth.permissions, STRUCT_TABLE);
  const table = setup?.tables.find(table => table.id === draft.table_id);
  const completing = draft.revision !== "0";
  const issues = table ? businessSetupIssues(draft, table) : [];
  const warnings = table ? businessSetupWarnings(draft, table) : [];
  const choices = setup?.tables.flatMap(table => table.columns.filter(column => column.linked_table_id === draft.table_id && table.id !== draft.table_id).map(column => ({ table, column }))) ?? [];
  const selectStyle = "rounded-md border bg-background p-2";
  return <PageLayout>
    <PageHeader title={tr("sales-title")} description={tr("sales-description")} />
    {profile && <ModuleNotice state={modules} module="sales" />}
    {!profile && <p>{tr("modules-choose-profile")}</p>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {setup?.enabled && !blocked && <>
      <p className="text-sm text-muted-foreground">{tr("sales-workflow-help")}</p>
      <div className="space-y-3">{setup.bindings.map(binding => {
        const table = setup.tables.find(table => table.id === binding.table_id);
        return <div key={binding.table_id} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
          <span>{tr(binding.kind === DocumentKind.Quote ? "sales-quotes" : "sales-orders")}</span>
          <Button variant="link" disabled={busy} onClick={() => table && void open(table.name)}>{table?.name}</Button>
          {table && businessSetupIssues(binding, table).length > 0 && <span className="text-sm text-destructive">{tr("sales-setup-incomplete")}</span>}
          {canManage && (!binding.customer_column_id || !binding.total_column_id) && <Button variant="outline" disabled={busy} onClick={async () => {
            if (await confirmDiscardUnsavedChanges() && alive.current) setDraft({ ...binding, line_link_column_ids: [...binding.line_link_column_ids] });
          }}>{tr("sales-complete-setup")}</Button>}
          {canManage && <Button variant="outline" disabled={busy} onClick={() => setRemoving(binding)}>{tr("sales-detach")}</Button>}
          {canManage && table && businessSetupWarnings(binding, table).map(warning => <FeedbackAlert key={warning} tone="warning">{tr(warning)}</FeedbackAlert>)}
        </div>;
      })}</div>
      {!setup.bindings.length && <p>{tr("sales-empty")}</p>}
      {canManage && <fieldset disabled={busy} data-dirty={draft.table_id ? "true" : undefined} className="space-y-3 rounded-md border p-4">
        <legend>{tr(completing ? "sales-complete-setup" : "sales-attach")}</legend>
        <p className="text-sm text-muted-foreground">{tr(completing ? "sales-complete-setup-help" : "sales-setup-help")}</p>
        <p className="text-sm text-muted-foreground">{tr("sales-business-setup-help")}</p>
        <Button variant="outline" onClick={() => void load()}>{tr("sales-refresh-setup")}</Button>
        <label className="flex flex-col gap-1">{tr("sales-document-table")}
          <select className={selectStyle} disabled={completing} value={draft.table_id} onChange={event => setDraft({ ...draft, table_id: event.target.value, state_column_id: "", customer_column_id: "", total_column_id: "", line_link_column_ids: [] })}>
            <option value="">{tr("sales-choose")}</option>{setup.tables.filter(table => (completing && table.id === draft.table_id) || !setup.bindings.some(binding => binding.table_id === table.id)).map(table => <option key={table.id} value={table.id}>{table.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">{tr("sales-workflow")}
          <select className={selectStyle} disabled={completing} value={draft.kind} onChange={event => setDraft({ ...draft, kind: Number(event.target.value) as 1 | 2 })}>
            <option value={DocumentKind.Quote}>{tr("sales-quotes")}</option><option value={DocumentKind.Order}>{tr("sales-orders")}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">{tr("sales-state-column")}
          <select className={selectStyle} disabled={completing} value={draft.state_column_id} onChange={event => setDraft({ ...draft, state_column_id: event.target.value })}>
            <option value="">{tr("sales-choose")}</option>{table?.columns.filter(column => column.field_type.toLowerCase() === "text").map(column => <option key={column.id} value={column.id}>{column.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">{tr("sales-customer-column")}
          <select className={selectStyle} disabled={completing && !!setup.bindings.find(binding => binding.table_id === draft.table_id)?.customer_column_id} value={draft.customer_column_id} onChange={event => setDraft({ ...draft, customer_column_id: event.target.value })}>
            <option value="">{tr("sales-choose")}</option>{table?.columns.filter(column => column.linked_table_id).map(column => <option key={column.id} value={column.id}>{column.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">{tr("sales-total-column")}
          <select className={selectStyle} disabled={completing && !!setup.bindings.find(binding => binding.table_id === draft.table_id)?.total_column_id} value={draft.total_column_id} onChange={event => setDraft({ ...draft, total_column_id: event.target.value })}>
            <option value="">{tr("sales-choose")}</option>{table?.columns.filter(column => column.field_type.toLowerCase() === "money").map(column => <option key={column.id} value={column.id}>{column.name} ({column.currency})</option>)}
          </select>
        </label>
        {issues.length > 0 && <ul className="list-disc pl-5 text-sm" aria-live="polite">{issues.map(issue => <li key={issue}>{tr(issue)}</li>)}</ul>}
        {warnings.map(warning => <FeedbackAlert key={warning} tone="warning">{tr(warning)}</FeedbackAlert>)}
        <p>{tr("sales-line-links")}</p>
        {choices.map(({ table, column }) => <label key={column.id} className="flex items-center gap-2">
          <input type="checkbox" disabled={completing} checked={draft.line_link_column_ids.includes(column.id)} onChange={event => setDraft({ ...draft, line_link_column_ids: event.target.checked ? [...draft.line_link_column_ids, column.id] : draft.line_link_column_ids.filter(id => id !== column.id) })} />{table.name} / {column.name}
        </label>)}
        <Button disabled={!table || !draft.state_column_id || issues.length > 0} onClick={() => void save()}>{tr(completing ? "sales-complete-setup" : "sales-attach")}</Button>
        {completing && <Button variant="outline" onClick={reset}>{tr("common-cancel")}</Button>}
      </fieldset>}
    </>}
    <Dialog open={!!removing} onOpenChange={open => { if (!open && !busy) setRemoving(null); }}><DialogContent>
      <DialogHeader><DialogTitle>{tr("sales-detach")}</DialogTitle><DialogDescription>{tr("sales-detach-help")}</DialogDescription></DialogHeader>
      <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setRemoving(null)}>{tr("common-cancel")}</Button><Button disabled={busy} onClick={() => void remove()}>{tr("sales-detach")}</Button></DialogFooter>
    </DialogContent></Dialog>
  </PageLayout>;
}
