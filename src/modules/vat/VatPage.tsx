import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/store";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { useConnection } from "@/connection_management/store";
import { useWorkspace } from "@/workspace/store";
import { useModuleConfiguration, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { moduleScope } from "@/modules/shared/modules";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { PageLayout } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import {
  candidates, documentRequest, lineFields, linked, selectAmount, selectChild, selectHeader, summaryFields, totals,
  type Draft, type Field, type Setup, type Table,
} from "./configuration";

function Choice({ label, value, options, empty, change }: {
  label: string; value: string; options: { name: string }[]; empty?: string; change: (name: string) => void;
}) {
  return <div className="min-w-0 space-y-1">
    <div className="text-sm font-medium">{label}</div>
    <Select value={value ? "@" + value : "none"} onValueChange={v => change(v === "none" ? "" : v.slice(1))}>
      <SelectTrigger aria-label={label} className="w-full min-w-0"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="none">{empty ?? tr("vat-select")}</SelectItem>
        {options.map(({ name }) => <SelectItem key={name} value={"@" + name}>{name}</SelectItem>)}
      </SelectContent>
    </Select>
  </div>;
}

function Configure({ tables, busy, save }: {
  tables: Table[]; busy: boolean; save: (doc: NonNullable<ReturnType<typeof documentRequest>>) => void;
}) {
  const headers = tables.filter(t => candidates(t, "date", t.name).length && linked(tables, t.name).length);
  const [draft, setDraft] = useState<Draft>(() => selectHeader(tables, headers.length === 1 ? headers[0].name : ""));
  const find = (name: string) => tables.find(t => t.name === name);
  const children = linked(tables, draft.header);
  const document = documentRequest(draft);
  function column(field: Field) {
    const table = lineFields.includes(field) ? draft.lines : summaryFields.includes(field) ? draft.summary : draft.header;
    const empty = field === "currency" ? tr("vat-fixed")
      : ["lineTotal", "payable", "reason", "reasonCode"].includes(field) ? tr("vat-unused")
      : totals.includes(field) ? tr("vat-create") : undefined;
    return <Choice key={field} label={tr("vat-" + field)} value={draft.fields[field] ?? ""} empty={empty}
      options={candidates(find(table), field, draft.header)}
      change={name => setDraft(field === "amount"
        ? selectAmount(draft, find(table), name)
        : { ...draft, fields: { ...draft.fields, [field]: name } })} />;
  }
  const grid = "grid gap-3 sm:grid-cols-2 lg:grid-cols-3";
  return <fieldset disabled={busy} className="min-w-0 space-y-4 rounded-lg border p-4">
    <h2 className="font-semibold">{tr("vat-enable")}</h2>
    {!headers.length && <p className="text-sm text-muted-foreground">{tr("vat-no-tables")}</p>}
    <div className={grid}>
      <Choice label={tr("vat-header")} options={headers} value={draft.header} change={name => setDraft(selectHeader(tables, name))} />
      {draft.header && <>{column("date")}{column("currency")}
        {!draft.fields.currency && <label className="space-y-1 text-sm font-medium">{tr("vat-fixed")}
          <Input maxLength={3} value={draft.fixed} onChange={e => setDraft({ ...draft, fixed: e.target.value.toUpperCase() })} />
        </label>}
      </>}
    </div>
    {draft.header && <>
      <div className={grid}>
        <Choice label={tr("vat-lines")} options={children.filter(t => t.name !== draft.summary)} value={draft.lines}
          change={name => setDraft(selectChild(draft, "lines", find(name)))} />
        {draft.lines && lineFields.map(column)}
      </div>
      <h3 className="border-t pt-3 font-medium">{tr("vat-output")}</h3>
      <div className={grid}>{totals.map(column)}</div>
      <div className={grid}>
        <Choice label={tr("vat-summary")} options={children.filter(t => t.name !== draft.lines)} value={draft.summary}
          empty={tr("vat-create")} change={name => setDraft(selectChild(draft, "summary", find(name)))} />
        {draft.summary && summaryFields.map(column)}
      </div>
      <p className="text-sm text-muted-foreground">{tr("vat-warning")}</p>
      <Button disabled={!document || busy} onClick={() => document && save(document)}>{tr("vat-enable")}</Button>
    </>}
  </fieldset>;
}

export default function VatPage() {
  const profile = useWorkspace(s => s.selectedProfile);
  const auth = useAuth();
  const endpoint = useConnection(s => s.endpoint);
  return <VatScope key={JSON.stringify([profile, auth.serverId, auth.userId, auth.role, auth.permissions, endpoint])}
    profile={profile} manage={canManage(auth.permissions, STRUCT_TABLE)} />;
}

function VatScope({ profile, manage }: { profile: string; manage: boolean }) {
  useTranslation();
  const navigate = useNavigate();
  const session = useWorkspaceSession();
  const modules = useModuleConfiguration(moduleScope(profile));
  const blocked = moduleUnavailable(modules, "vat");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!profile || blocked) { setSetup(null); return; }
    let current = true;
    invoke<Setup>("vat_setup", { payload: { profile_name: profile } })
      .then(result => { if (current) { setSetup(result); setError(""); } })
      .catch(e => { if (current) setError(translateError(e)); });
    return () => { current = false; };
  }, [profile, blocked, revision, modules.revision]);
  async function change(command: "enable_vat" | "disable_vat", args: object) {
    if (busy || !manage || !await confirmDiscardUnsavedChanges() || !alive.current) return;
    setBusy(true);
    setError("");
    try {
      await invoke(command, { payload: { profile_name: profile, ...args } });
      session?.invalidateProfile(profile);
      if (alive.current) { setSetup(null); setRevision(value => value + 1); }
    } catch (e) { if (alive.current) setError(translateError(e)); }
    finally { if (alive.current) setBusy(false); }
  }
  async function open(name: string) {
    if (!await confirmDiscardUnsavedChanges() || !alive.current) return;
    if (useWorkspace.getState().openRecordBuffer(profile, name)) navigate("/record?view=grid");
  }
  return <PageLayout>
    <PageHeader title={tr("vat-title")} description={tr("vat-description")} />
    {!profile ? <p>{tr("modules-choose-profile")}</p> : <ModuleNotice state={modules} module="vat" />}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {!blocked && setup?.enabled && <>
      <div className="flex flex-wrap gap-2">
        {setup.rates && <Button variant="outline" onClick={() => void open(setup.rates)}>{tr("vat-rates")}</Button>}
        <Button variant="outline" disabled={busy} onClick={() => setRevision(v => v + 1)}>{tr("msg-refresh")}</Button>
      </div>
      {!setup.documents.length && <p>{tr("vat-empty")}</p>}
      {setup.documents.map(doc => <div key={doc.header} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
        <Button variant="link" onClick={() => void open(doc.header)}>{doc.header}</Button>
        <span className="text-sm">{doc.lines}</span>
        <Button variant="link" onClick={() => void open(doc.summary)}>{doc.summary}</Button>
        {manage && <Button variant="outline" className="ml-auto" disabled={busy}
          onClick={() => void change("disable_vat", { header: doc.header })}>{tr("vat-disable")}</Button>}
      </div>)}
      {manage && <Configure key={revision} busy={busy} save={document => void change("enable_vat", { document })}
        tables={setup.tables.filter(t => t.name !== setup.rates && !setup.documents.some(d => [d.header, d.summary].includes(t.name)))} />}
    </>}
  </PageLayout>;
}
