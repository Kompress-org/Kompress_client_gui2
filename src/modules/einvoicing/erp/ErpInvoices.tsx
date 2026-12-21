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
import { invoiceBlueprint, invoiceTable, presetName, type Layout } from "./setup";
import { blankMapping, type Columns, type Mapping } from "./draft";
import { createInvoice, invoiceSourcesApi, prepareInvoice, sourceColumns, type Prepared } from "./api";
import { InvoiceProblem } from "./wire";
import { MappingEditor, selectClass } from "./MappingEditor";
import { canCreateInvoice } from "./permissions";
import { problemText } from "./labels";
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
  if (tables.includes(invoiceTable)) return <Workspace key={params.toString()} profile={profile} admin={admin}
    tables={tables.filter(t => t !== invoiceTable && !t.startsWith("einvoice_"))}
    initialSource={source ?? ""} initialRecord={source ? params.get("record") ?? "" : ""} />;
  if (!admin || !preset) return null;
  const typst = modules.includes("documents_typst");
  async function apply(preset: Preset) {
    return run(async () => {
      let layout: Layout = { kind: "text" };
      if (typst) {
        const status = await documentsApi.getTypstStatus();
        if (!status.available) throw new Error(tr("invoice-typst-unavailable", { error: status.error }));
        layout = { kind: "typst", version: status.version.replace(/^typst\s+/i, "").trim() };
      }
      const blueprint_json = await invoiceBlueprint(preset.blueprint_json, layout);
      if (alive.current && session?.isCurrent()) await install({ ...preset, name: "eFaktúra SK", blueprint_json });
    });
  }
  return <section className="grid gap-2 rounded-md border p-4">
    <h2 className="text-lg font-semibold">{tr("erp-title")}</h2>
    <p className="text-sm">{tr("erp-setup", { layout: typst ? "Typst" : "Text" })}</p>
    <Button className="justify-self-start" disabled={busy} onClick={() => void apply(preset)}>{tr("erp-install")}</Button>
  </section>;
}

function Workspace({ profile, tables, admin, initialSource, initialRecord }: {
  profile: string; tables: string[]; admin: boolean; initialSource: string; initialRecord: string;
}) {
  const permitted = useAuth(s => canCreateInvoice(s.permissions, profile));
  const busyRef = useRef(false);
  const [attempt, retry] = useState(0);
  const [saved, setSaved] = useState<Map<string, Mapping>>();
  const [mapping, setMapping] = useState<Mapping>(blankMapping);
  const [id, setId] = useState(initialRecord);
  const [root, setRoot] = useState<Columns>();
  const [detail, setDetail] = useState<Columns>();
  const [review, setReview] = useState<Prepared & { record: string }>();
  const [created, setCreated] = useState<{ id: string; number: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [changed, setChanged] = useState(false);
  const alive = useRef(true);
  const report = (e: unknown) => setError(e instanceof InvoiceProblem ? problemText(e.problem) : translateError(e));
  async function run(work: () => Promise<void>) {
    if (!alive.current || busyRef.current) return;
    busyRef.current = true;
    setError(""); setBusy(true);
    try { await work(); } catch (e) { if (alive.current) report(e); }
    finally { busyRef.current = false; if (alive.current) setBusy(false); }
  }
  function select(source: string, all = saved) {
    const next = all?.get(source);
    setMapping(next ?? { ...blankMapping(), source });
    setEditing(!next);
    setChanged(false);
    setError("");
    setCreated(undefined);
  }
  async function reload(source: string) {
    if (!alive.current) return;
    useWorkspace.getState().bumpRecordDataRevision();
    const all = await invoiceSourcesApi.list(profile);
    if (!alive.current) return;
    setSaved(all); select(source, all);
  }
  useEffect(() => {
    let current = true;
    alive.current = true;
    setError("");
    void invoiceSourcesApi.list(profile).then(all => {
      if (!current) return;
      setSaved(all);
      select(initialSource ? (all.has(initialSource) ? initialSource : "") : all.keys().next().value || "", all);
    }).catch(e => { if (current) report(e); });
    return () => { current = false; alive.current = false; };
  }, [profile, initialSource, attempt]);
  useEffect(() => {
    let current = true;
    setRoot(undefined);
    if (editing && mapping.source) void sourceColumns(profile, mapping.source).then(c => { if (current) setRoot(c); })
      .catch(e => { if (current) report(e); });
    return () => { current = false; };
  }, [profile, mapping.source, editing]);
  useEffect(() => {
    let current = true;
    setDetail(undefined);
    if (editing && mapping.detail) void sourceColumns(profile, mapping.detail).then(c => { if (current) setDetail(c); })
      .catch(e => { if (current) report(e); });
    return () => { current = false; };
  }, [profile, mapping.detail, editing]);
  useEffect(() => registerUnsavedDiscardHandler(() => {
    if (changed) select(mapping.source);
    setReview(undefined);
  }), [changed, mapping.source, saved]);
  const sourceId = normalizeRecordId(id);
  const canLoad = permitted && saved?.has(mapping.source) && !editing && sourceId;
  function load() {
    return run(async () => {
      if (!sourceId) return;
      setCreated(undefined);
      const prepared = await prepareInvoice(profile, mapping.source, sourceId);
      if (alive.current) setReview({ ...prepared, record: sourceId });
    });
  }
  const fromRecord = useRef(Boolean(initialSource && initialRecord));
  useEffect(() => {
    if (fromRecord.current && canLoad && !busy) {
      fromRecord.current = false;
      void load();
    }
  }, [canLoad, busy]);

  if (!admin && saved?.size === 0) return null;
  return <section className="grid gap-3 rounded-md border p-4" data-dirty={changed || !!review}>
    <h2 className="text-lg font-semibold">{tr("erp-title")}</h2>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {!saved && error && <Button variant="outline" onClick={() => retry(n => n + 1)}>{tr("common-retry")}</Button>}
    {!permitted && <ErrorAlert>{tr("erp-insert-required")}</ErrorAlert>}
    {created && <FeedbackAlert tone="success">{tr("erp-created", { number: created.number })}{" "}
      <Link className="underline" to={recordDocumentRoute(profile, invoiceTable, created.id)}>{tr("nav-documents")}</Link>
    </FeedbackAlert>}
    {busy && <p role="status">{tr("common-loading")}</p>}
    <fieldset className="grid min-w-0 gap-3" disabled={busy || !saved}>
      {!review && <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">{tr("erp-source")}
          <select className={selectClass} disabled={changed} value={mapping.source} onChange={e => { fromRecord.current = false; setId(""); select(e.target.value); }}>
            <option value="" />
            {tables.filter(t => admin || saved?.has(t)).map(t => <option key={t}>{t}</option>)}
          </select>
        </label>
        {admin && mapping.source && saved?.has(mapping.source) && <Button variant="outline" onClick={() => {
          if (editing) select(mapping.source); else setEditing(true);
        }}>{tr(editing ? "common-cancel" : "erp-edit")}</Button>}
        {admin && editing && saved?.has(mapping.source) && <Button variant="outline" onClick={() => run(async () => {
          await invoiceSourcesApi.delete(profile, mapping.source);
          await reload("");
        })}>{tr("erp-delete")}</Button>}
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
            await invoiceSourcesApi.put(profile, mapping);
            await reload(mapping.source);
          })} />
        {changed && !saved?.has(mapping.source) && <Button variant="outline" className="justify-self-start" onClick={() => select("")}>{tr("common-cancel")}</Button>}
      </>}
      {permitted && review && <Review record={review.record} invoice={review.invoice} missing={review.missing} existing={review.invoiceIds}
        update={invoice => { setReview(invoice ? { ...review, invoice } : undefined); setError(""); }} save={repeat => run(async () => {
        const outcome = await createInvoice(profile, mapping.source, review.record, review.invoice, repeat);
        if (!alive.current) return;
        // Someone else was faster. The operator decides about a second invoice.
        if ("existing" in outcome) return setReview({ ...review, invoiceIds: [...review.invoiceIds, outcome.existing] });
        setCreated({ id: outcome.created, number: review.invoice.header.Number });
        setReview(undefined); setId("");
        useWorkspace.getState().bumpRecordDataRevision();
      })} />}
    </fieldset>
  </section>;
}
