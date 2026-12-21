import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@/auth/store";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { translate as tr, translateError } from "@/i18n";
import { registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { documentsApi } from "@/documents/api";
import { recordDocumentRoute } from "@/documents/lib/recordDocuments";
import { useEnabledModules, useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { workspaceTableName } from "@/workspace/workspaceCache";
import { useWorkspace } from "@/workspace/store";
import { normalizeRecordId } from "@/records/lib/openExactRecord";
import type { Preset } from "../api";
import { erpBlueprint, invoiceBlueprint, invoiceTable, mappingTable, presetName, type Layout } from "./setup";
import { blankMapping, InvoiceProblem, type Columns, type Invoice, type Mapping } from "./draft";
import { commitDraft, loadInvoice, savedMappings, saveMapping, sourceColumns, type SavedMapping } from "./sources";
import { MappingEditor, selectClass } from "./MappingEditor";
import { canImportInvoice } from "./permissions";
import { problemLabel } from "./labels";
import { Review } from "./Review";

export function ErpInvoices({ profile, presets, install, run, busy }: {
  run: (work: () => Promise<void>) => Promise<void>;
  profile: string; presets: Preset[]; install: (preset: Preset) => Promise<void>; busy: boolean;
}) {
  const session = useWorkspaceSession();
  const tree = useWorkspaceResource(session?.profileTree);
  const modules = useEnabledModules(profile);
  const [params] = useSearchParams();
  const admin = useAuth(s => canManage(s.permissions, STRUCT_TABLE));
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const preset = presets.find(p => p.name === presetName);
  const tables = tree?.profiles?.find(p => p.name === profile)?.tables?.filter(t => !t.global).map(workspaceTableName);
  if (!tables) return null;
  const source = params.get("profile") === profile ? params.get("source") : null;
  if (tables.includes(mappingTable)) return <Workspace key={params.toString()} profile={profile} admin={admin}
    tables={tables.filter(t => t !== invoiceTable && !t.startsWith("einvoice_"))}
    initialSource={source ?? ""} initialRecord={source ? params.get("record") ?? "" : ""} />;
  if (!admin || !preset || tables.includes(invoiceTable)) return null;
  const typst = modules.includes("documents_typst");
  async function apply(preset: Preset, mapped: boolean) {
    return run(async () => {
      let layout: Layout = { kind: "text" };
      if (typst) {
        const status = await documentsApi.getTypstStatus();
        if (!status.available) throw new Error(tr("invoice-typst-unavailable", { error: status.error }));
        layout = { kind: "typst", version: status.version.replace(/^typst\s+/i, "").trim() };
      }
      const blueprint_json = await (mapped ? erpBlueprint : invoiceBlueprint)(preset.blueprint_json, layout);
      if (alive.current && session?.isCurrent()) await install({ ...preset, name: mapped ? "ERP eFaktúra" : "eFaktúra SK", blueprint_json });
    });
  }
  return <section className="grid gap-2 rounded-md border p-4">
    <h2 className="text-lg font-semibold">{tr("erp-title")}</h2>
    <p className="text-sm">{tr("erp-setup", { layout: typst ? "Typst" : "Text" })}</p>
    <div className="flex flex-wrap gap-2">
      <Button disabled={busy} onClick={() => void apply(preset, false)}>{tr("erp-standalone")}</Button>
      <Button variant="outline" disabled={busy} onClick={() => void apply(preset, true)}>{tr("erp-install")}</Button>
    </div>
  </section>;
}

function Workspace({ profile, tables, admin, initialSource, initialRecord }: {
  profile: string; tables: string[]; admin: boolean; initialSource: string; initialRecord: string;
}) {
  const permitted = useAuth(s => canImportInvoice(s.permissions, profile));
  const busyRef = useRef(false);
  const [attempt, retry] = useState(0);
  const [invalid, setInvalid] = useState(new Set<string>());
  const [saved, setSaved] = useState<Map<string, SavedMapping>>();
  const [mapping, setMapping] = useState<Mapping>(blankMapping);
  const [id, setId] = useState(initialRecord);
  const [root, setRoot] = useState<Columns>();
  const [detail, setDetail] = useState<Columns>();
  const [review, setReview] = useState<Invoice | null>(null);
  const canSave = useAuth(s => canImportInvoice(s.permissions, profile, review ?? undefined));
  const [created, setCreated] = useState<{ id: string | null; number: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [changed, setChanged] = useState(false);
  const alive = useRef(true);
  const report = (e: unknown) => setError(e instanceof InvoiceProblem ? tr(e.message, { field: problemLabel(e.field) }) : translateError(e));
  async function run(work: () => Promise<void>) {
    if (!alive.current || busyRef.current) return;
    busyRef.current = true;
    setError(""); setBusy(true);
    try { await work(); } catch (e) { if (alive.current) report(e); }
    finally { busyRef.current = false; if (alive.current) setBusy(false); }
  }
  function select(source: string, all = saved) {
    const next = all?.get(source)?.value;
    setMapping(next ?? { ...blankMapping(), source });
    setEditing(!next);
    setChanged(false);
    setError("");
    setCreated(undefined);
  }
  useEffect(() => {
    let current = true;
    alive.current = true;
    setError("");
    void savedMappings(profile).then(({ mappings: all, invalid }) => {
      if (!current) return;
      setInvalid(invalid);
      setSaved(all);
      select(initialSource ? (all.has(initialSource) ? initialSource : "") : all.keys().next().value || "", all);
    }).catch(e => { if (current) report(e); });
    return () => { current = false; alive.current = false; };
  }, [profile, initialSource, attempt]);
  useEffect(() => {
    let current = true;
    setRoot(undefined);
    if (mapping.source) void sourceColumns(profile, mapping.source).then(c => { if (current) setRoot(c); })
      .catch(e => { if (current) report(e); });
    return () => { current = false; };
  }, [profile, mapping.source]);
  useEffect(() => {
    let current = true;
    setDetail(undefined);
    if (mapping.detail) void sourceColumns(profile, mapping.detail).then(c => { if (current) setDetail(c); })
      .catch(e => { if (current) report(e); });
    return () => { current = false; };
  }, [profile, mapping.detail]);
  useEffect(() => registerUnsavedDiscardHandler(() => {
    if (changed) select(mapping.source);
    setReview(null);
  }), [changed, mapping.source, saved]);
  const sourceId = normalizeRecordId(id);
  const canLoad = permitted && saved?.has(mapping.source) && !editing && root && detail && sourceId;
  function load() {
    return run(async () => {
      if (!root || !detail || !sourceId) return;
      setCreated(undefined);
      const loaded = await loadInvoice(profile, mapping, sourceId, root, detail);
      if (alive.current) setReview(loaded);
    });
  }
  const fromRecord = useRef(Boolean(initialSource && initialRecord));
  useEffect(() => {
    if (fromRecord.current && canLoad && !busy) {
      fromRecord.current = false;
      void load();
    }
  }, [canLoad, busy]);

  return <section className="grid gap-3 rounded-md border p-4" data-dirty={changed || !!review}>
    <h2 className="text-lg font-semibold">{tr("erp-title")}</h2>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {!saved && error && <Button variant="outline" onClick={() => retry(n => n + 1)}>{tr("common-retry")}</Button>}
    {!canSave && <ErrorAlert>{tr("erp-import-required")}</ErrorAlert>}
    {invalid.size > 0 && <ErrorAlert>{tr("erp-corrupt-mapping", { sources: [...invalid].join(", ") })}</ErrorAlert>}
    {created && <FeedbackAlert tone="success">{tr("erp-created", { number: created.number })}{" "}
      {created.id && <Link className="underline" to={recordDocumentRoute(profile, invoiceTable, created.id)}>{tr("nav-documents")}</Link>}
    </FeedbackAlert>}
    {busy && <p role="status">{tr("common-loading")}</p>}
    <fieldset className="grid min-w-0 gap-3" disabled={busy || !saved}>
      {!review && <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">{tr("erp-source")}
          <select className={selectClass} disabled={changed} value={mapping.source} onChange={e => { fromRecord.current = false; setId(""); select(e.target.value); }}>
            <option value="" />
            {tables.filter(t => !invalid.has(t) && (admin || saved?.has(t))).map(t => <option key={t}>{t}</option>)}
          </select>
        </label>
        {admin && mapping.source && saved?.has(mapping.source) && <Button variant="outline" onClick={() => {
          if (editing) select(mapping.source); else setEditing(true);
        }}>{tr(editing ? "common-cancel" : "erp-edit")}</Button>}
        {!editing && <>
          <label className="grid gap-1 text-sm">{tr("einvoicing-record")}
            <Input className="w-36" value={id} onChange={e => { fromRecord.current = false; setId(e.target.value); setCreated(undefined); }} inputMode="numeric" />
          </label>
          <Button disabled={!canLoad} onClick={() => void load()}>{tr("erp-load")}</Button>
        </>}
      </div>}
      {admin && editing && mapping.source && <>
        <MappingEditor mapping={mapping} tables={tables} root={root} detail={detail}
          change={next => { setMapping(next); setChanged(true); }}
          save={() => run(async () => {
            await saveMapping(profile, mapping, saved?.get(mapping.source));
            if (!alive.current) return;
            useWorkspace.getState().bumpRecordDataRevision();
            const { mappings: all, invalid } = await savedMappings(profile);
            if (!alive.current) return;
            setInvalid(invalid);
            setSaved(all); select(mapping.source, all);
          })} />
        {changed && !saved?.has(mapping.source) && <Button variant="outline" className="justify-self-start" onClick={() => select("")}>{tr("common-cancel")}</Button>}
      </>}
      {permitted && review && <Review invoice={review} canSave={canSave} update={next => { setReview(next); setError(""); }} save={draft => run(async () => {
        const record = await commitDraft(profile, draft);
        if (!alive.current) return;
        setCreated({ id: record, number: draft.header.Number });
        setReview(null); setId("");
        useWorkspace.getState().bumpRecordDataRevision();
      })} />}
    </fieldset>
  </section>;
}
