import type { RowRevision } from "@/records/lib/rowRevision";
import { useEffect, useRef, useState } from "react";
import { salesApi } from "@/modules/sales/api";
import { saveRecordWithReview } from "@/records/components/OwnerMoveReview";
import { recordsApi } from "@/records/api";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { moduleScope } from "@/modules/shared/modules";
import { permitsTable } from "@/auth/authz";
import type { FormStateShape } from "@/records/lib/state";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Hint } from "@/shared/ui/hint";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { type Setup, type SaleState, transitions, businessSetupIssues } from "./contracts";

export function SalesRecordTools({ form, disabled, onBusyChange, onReload }: {
  form: FormStateShape; disabled: boolean; onBusyChange: (busy: boolean) => void; onReload: () => Promise<void>;
}) {
  const auth = useAuth(); const connection = useConnection();
  return <RecordWorkflow key={JSON.stringify([form.profileName, form.tableName, form.id, auth.serverId, auth.userId, auth.role, auth.permissions, connection.endpoint])}
    form={form} disabled={disabled} onBusyChange={onBusyChange} onReload={onReload} />;
}
function RecordWorkflow({ form, disabled, onBusyChange, onReload }: {
  form: FormStateShape; disabled: boolean; onBusyChange: (busy: boolean) => void; onReload: () => Promise<void>;
}) {
  useTranslation(); const auth = useAuth();
  const modules = useModuleConfiguration(moduleScope(form.profileName));
  const enabled = !!modules.configuration?.effective_modules.includes("sales");
  const [setup, setSetup] = useState<Setup | null>(null); const [error, setError] = useState("");
  const [action, setAction] = useState<{ state: SaleState; revision: RowRevision; affectedProfiles: string[] } | null>(null); const [busy, setBusy] = useState(false);
  const [committedRevision, setCommittedRevision] = useState<RowRevision | null>(null);
  const alive = useRef(true); const running = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    let current = true; setSetup(null);
    if (enabled) void salesApi.salesSetup(form.profileName).then(value => { if (current) { setSetup(value); setError(""); } }).catch(error => { if (current) setError(translateError(error)); });
    return () => { current = false; };
  }, [enabled, modules.revision, form.profileName, form.rowRevision]);
  const table = setup?.tables.find(table => table.name === form.tableName);
  const binding = setup?.bindings.find(binding => binding.table_id === table?.id);
  const stateColumn = table?.columns.find(column => column.id === binding?.state_column_id);
  const stateIndex = form.fields.findIndex(field => field.dataKey === stateColumn?.name);
  const state = stateIndex >= 0 ? form.baselineValues[stateIndex] : "";
  const setupIssues = binding && table ? businessSetupIssues(binding, table) : [];
  const allowed = binding && !setupIssues.length ? transitions(binding.kind, state) : [];
  const stale = committedRevision === form.rowRevision;
  async function review(next: SaleState) {
    if (disabled || stale || running.current) return;
    running.current = true; setBusy(true); onBusyChange(true); setError("");
    try {
      const affectedProfiles = await recordsApi.getRecordUpdateImpact(form.profileName, form.tableName, form.id);
      if (alive.current) setAction({ state: next, revision: form.rowRevision, affectedProfiles });
    } catch (error) { if (alive.current) setError(translateError(error)); }
    finally { running.current = false; if (alive.current) { setBusy(false); onBusyChange(false); } }
  }
  async function apply() {
    if (!action || action.revision !== form.rowRevision || !stateColumn || disabled || stale || running.current) return;
    running.current = true; setBusy(true); onBusyChange(true); setError("");
    let committed = false;
    try {
      setAction(null);
      if (!await saveRecordWithReview(form.profileName, form.tableName, form.fields, form.id,
        { [stateColumn.name]: action.state }, action.revision, action.affectedProfiles)) return;
      committed = true;
      if (alive.current) { setAction(null); setCommittedRevision(form.rowRevision); await onReload(); }
    } catch (error) { if (alive.current) setError((committed ? tr("sales-refresh-after-save") + " " : "") + translateError(error)); }
    finally { running.current = false; if (alive.current) { setBusy(false); onBusyChange(false); } }
  }
  if (!enabled || !form.id) return null;
  if (!binding) return error ? <ErrorAlert>{error}</ErrorAlert> : null;
  return <div className="rounded-md border p-3 space-y-2">
    <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{tr("sales-title")}: {state ? tr(`sales-state-${state}`) : tr("sales-state-unavailable")}</span><Hint id="sales-record-help" />
      {permitsTable(auth.permissions, form.profileName, form.tableName, "update") && allowed.map(next =>
        <Button key={next} variant="outline" size="sm" disabled={disabled || busy || stale} onClick={() => void review(next)}>{tr(`sales-action-${next}`)}</Button>)}
    </div>
    {setupIssues.length > 0 && <ErrorAlert>{tr("sales-setup-incomplete")} {tr("sales-contact-admin")}</ErrorAlert>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    <Dialog open={!!action} onOpenChange={open => { if (!open && !busy) setAction(null); }}><DialogContent>
      <DialogHeader><DialogTitle>{action && tr(`sales-action-${action.state}`)}</DialogTitle><DialogDescription>{tr("sales-confirm-transition")}{!!action?.affectedProfiles.length && <> {tr("sales-affected-profiles")}: {action.affectedProfiles.join(", ")}</>}</DialogDescription></DialogHeader>
      <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setAction(null)}>{tr("common-cancel")}</Button><Button disabled={disabled || busy || stale || action?.revision !== form.rowRevision} onClick={() => void apply()}>{action && tr(`sales-action-${action.state}`)}</Button></DialogFooter>
    </DialogContent></Dialog>
  </div>;
}
