import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { moduleScope } from "@/lib/modules";
import { canManage, STRUCT_TABLE } from "@/lib/authz";
import { confirmDiscardUnsavedChanges, registerUnsavedDiscardHandler } from "@/lib/unsaved";
import { ModuleNotice, moduleUnavailable } from "@/components/modules/ModuleNotice";
import { PageLayout } from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatLocalDateTime } from "@/lib/temporal";
import { Resolution, type Binding, type Conflict, type SyncResult, type Workspace } from "./api";

export default function EshopPage() {
  const profile = useWorkspace(s => s.selectedProfile); const auth = useAuth(); const connection = useConnection();
  return <EshopScope key={JSON.stringify([profile, auth.serverId, auth.userId, auth.role, connection.endpoint])} profile={profile} />;
}

function EshopScope({ profile }: { profile: string }) {
  useTranslation(); const navigate = useNavigate(); const auth = useAuth();
  const modules = useModuleConfiguration(moduleScope(profile)); const blocked = moduleUnavailable(modules, "eshop");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [endpoint, setEndpoint] = useState(""); const [token, setToken] = useState("");
  const [error, setError] = useState(""); const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false); const [draft, setDraft] = useState<Binding | null>(null);
  const [image, setImage] = useState(""); const alive = useRef(true); const running = useRef(false); const sequence = useRef(0);
  const manage = canManage(auth.permissions, STRUCT_TABLE);
  useEffect(() => { alive.current = true; return () => { alive.current = false; sequence.current++; }; }, []);
  useEffect(() => registerUnsavedDiscardHandler(() => { setDraft(null); setToken(""); }), []);
  async function run(work: () => Promise<void>) {
    if (running.current) return; running.current = true; sequence.current++; setBusy(true); setError(""); setMessage("");
    try { await work(); } catch (error) { if (alive.current) setError(translateError(error)); }
    finally { running.current = false; if (alive.current) setBusy(false); }
  }
  function accept(value: Workspace) { if (alive.current) setWorkspace(value); }
  async function load() {
    if (!profile || blocked || running.current) return;
    const serial = ++sequence.current;
    try {
      const value = await api.eshopWorkspace(profile);
      if (alive.current && sequence.current === serial) { accept(value); setEndpoint(value.endpoint); }
    } catch (error) { if (alive.current && sequence.current === serial) setError(translateError(error)); }
  }
  useEffect(() => { void load(); return () => { sequence.current++; }; }, [profile, blocked, modules.revision]);
  // Receives the shop's changes; queued ERP changes are sent in the
  // background and reported by the eshop toast.
  async function synchronize() {
    let result: SyncResult;
    let received = 0;
    do {
      result = await api.eshopSynchronize(profile); received += result.received;
      if (!alive.current) return;
      accept(result.workspace);
    } while (result.has_more);
    setMessage(tr(result.workspace.conflicts.length > 0 ? "eshop-synced-review" : "eshop-synced", { received }));
  }
  async function open(table: string) {
    if (await confirmDiscardUnsavedChanges() && alive.current && useWorkspace.getState().openRecordBuffer(profile, table)) navigate("/record?view=grid");
  }
  const selectedResource = workspace?.resources.find(r => r.name === draft?.resource);
  const selectedTable = workspace?.tables.find(t => t.id === draft?.table_id);
  const selectStyle = "rounded-md border bg-background p-2";
  return <PageLayout>
    <PageHeader title={tr("eshop-title")} description={tr("eshop-description")} />
    {profile && <ModuleNotice state={modules} module="eshop" />}
    {!profile && <p>{tr("modules-choose-profile")}</p>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {message && <FeedbackAlert tone="success">{message}</FeedbackAlert>}
    {workspace?.enabled && !blocked && <>
      {manage && <fieldset disabled={busy} className="space-y-3 rounded-md border p-4" data-dirty={token ? "true" : undefined}>
        <legend>{tr("eshop-connection")}</legend>
        <label className="block">{tr("eshop-url")}<Input value={endpoint} onChange={event => setEndpoint(event.target.value)} placeholder="https://shop.example.com" /></label>
        <label className="block">{tr("eshop-token")}<Input type="password" value={token} autoComplete="new-password" onChange={event => setToken(event.target.value)} /></label>
        <Button disabled={!endpoint || token.length < 32} onClick={() => void run(async () => {
          const saved = await api.eshopConnect(profile, endpoint, token, workspace.revision); accept(saved); if (alive.current) setToken("");
        })}>{tr("eshop-connect")}</Button>
      </fieldset>}
      {workspace.credential_configured && <>
        <div className="flex flex-wrap gap-3">
          <Button disabled={busy} onClick={() => void run(synchronize)}>{tr("eshop-sync")}</Button>
          <Button variant="outline" disabled={busy} onClick={() => void load()}>{tr("msg-refresh")}</Button>
          <a className="underline self-center" href={workspace.endpoint} target="_blank" rel="noreferrer">{tr("eshop-open")}</a>
          {manage && workspace.bindings.length < workspace.resources.length && <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
            accept(await api.eshopCreateTables(profile));
          })}>{tr("eshop-starter")}</Button>}
        </div>
        <p className="text-sm text-muted-foreground">{tr("eshop-offline-help")}</p>
        {(workspace.pending > 0 || workspace.next_retry_at) && <FeedbackAlert tone="warning">
          {tr("eshop-pending", { count: workspace.pending })}
          {workspace.next_retry_at && ` ${tr("eshop-next-retry", { time: formatLocalDateTime(workspace.next_retry_at) })}`}
        </FeedbackAlert>}
        {workspace.rejections.length > 0 && <div className="space-y-2"><h2 className="text-lg font-medium">{tr("eshop-rejected")}</h2>
          {workspace.rejections.map(rejection => {
            const table = workspace.tables.find(t => t.id === rejection.table_id);
            return <div key={`${rejection.table_id}-${rejection.row_id}`} className="space-y-1 rounded-md border p-3">
              <p>{rejection.resource.replaceAll("_", " ")} — {table && <Button variant="link" className="h-auto p-0" disabled={busy} onClick={() => void open(table.name)}>{table.name} #{rejection.row_id}</Button>}</p>
              <p className="text-sm">{translateError(rejection.explanation)}</p>
            </div>;
          })}
        </div>}
        <div className="space-y-2">{workspace.resources.map(resource => {
          const binding = workspace.bindings.find(b => b.resource === resource.name);
          const table = workspace.tables.find(t => t.id === binding?.table_id);
          return <div key={resource.name} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
            <span className="min-w-48">{resource.name.replaceAll("_", " ")}</span>
            {table && <Button variant="link" disabled={busy} onClick={() => void open(table.name)}>{table.name}</Button>}
            {table && resource.fields.some(f => f.writable) && <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
              const result = await api.eshopPublish(profile, resource.name, []);
              if (!alive.current) return;
              accept(result.workspace);
              setMessage(tr("eshop-published", { count: result.published }));
            })}>{tr("eshop-publish")}</Button>}
            {manage && <Button variant="outline" disabled={busy} onClick={async () => {
              if (await confirmDiscardUnsavedChanges() && alive.current) setDraft(binding ? { ...binding, fields: binding.fields.map(f => ({ ...f })) }
                : { resource: resource.name, table_id: "", revision: "0", fields: [] });
            }}>{tr("eshop-bind")}</Button>}
          </div>;
        })}</div>
        {draft && <fieldset disabled={busy} className="space-y-3 rounded-md border p-4" data-dirty="true">
          <legend>{tr("eshop-bind")} — {draft.resource}</legend>
          <label className="flex flex-col gap-1">{tr("eshop-table")}
            <select className={selectStyle} value={draft.table_id} onChange={event => setDraft({ ...draft, table_id: event.target.value, fields: [] })}>
              <option value="">{tr("eshop-choose")}</option>{workspace.tables.filter(t => !t.name.startsWith("eshop_")).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          {selectedTable && selectedResource?.fields.map(field => {
            const binding = draft.fields.find(f => f.field === field.name);
            return <div key={field.name} className="grid gap-2 md:grid-cols-3">
              <label htmlFor={`eshop-field-${field.name}`}>{field.name}{field.required_on_create ? " *" : ""}</label>
              <select id={`eshop-field-${field.name}`} className={selectStyle} value={binding?.column_id ?? ""} onChange={event => {
                const fields = draft.fields.filter(f => f.field !== field.name);
                if (event.target.value) fields.push({ field: field.name, column_id: event.target.value, conversion: binding?.conversion ?? 1 });
                setDraft({ ...draft, fields });
              }}><option value="">{tr("eshop-unmapped")}</option>{selectedTable.columns.map(c => <option key={c.id} value={c.id}>{c.name} ({c.field_type})</option>)}</select>
              <select className={selectStyle} disabled={!binding} aria-label={tr("eshop-conversion")} value={binding?.conversion ?? 1} onChange={event => setDraft({ ...draft,
                fields: draft.fields.map(f => f.field === field.name ? { ...f, conversion: Number(event.target.value) } : f) })}>
                <option value={1}>{tr("eshop-direct")}</option>{field.name.endsWith("_cents") && <option value={2}>{tr("eshop-money")}</option>}
                {field.reference && <option value={3}>{tr("eshop-link")}</option>}
              </select>
            </div>;
          })}
          <div className="flex gap-3"><Button disabled={!draft.table_id || !draft.fields.length} onClick={() => void run(async () => {
            accept(await api.eshopSaveBinding(profile, draft)); if (alive.current) setDraft(null);
          })}>{tr("eshop-save")}</Button><Button variant="outline" onClick={() => setDraft(null)}>{tr("eshop-close")}</Button></div>
        </fieldset>}
        {workspace.conflicts.length > 0 && <div className="space-y-3"><h2 className="text-lg font-medium">{tr("eshop-review")}</h2>
          {workspace.conflicts.map(conflict => <ConflictCard key={conflict.id} conflict={conflict} busy={busy}
            resolve={(resolution, fields) => void run(async () => { accept((await api.eshopResolve(profile, conflict, resolution, fields)).workspace); })} />)}
        </div>}
        {workspace.records.some(record => record.resource === "orders") && <section className="space-y-3">
          <h2 className="text-lg font-medium">{tr("eshop-orders")}</h2>
          {workspace.records.filter(record => record.resource === "orders").map(order => <div key={order.shop_key} className="space-y-2 rounded-md border p-3">
            <p>{order.label || order.shop_key} — {order.status}{order.shipment_state ? ` (${order.shipment_state})` : ""}</p>
            <div className="flex flex-wrap gap-2">{([1, 2, 3, 4, 5] as const).map(operation => <Button key={operation} variant="outline" disabled={busy} onClick={() => void run(async () => {
              const result = await api.eshopOrderAction(profile, order.shop_key, order.shop_revision, operation, crypto.randomUUID());
              accept(result.workspace);
            })}>{tr(`eshop-order-${operation}`)}</Button>)}</div>
          </div>)}
        </section>}
        <fieldset disabled={busy} className="space-y-3 rounded-md border p-4"><legend>{tr("eshop-image")}</legend>
          <Input type="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-label={tr("eshop-image")} onChange={event => {
            const file = event.target.files?.[0]; event.target.value = "";
            if (!file) return;
            void run(async () => {
              if (file.size > 10 * 1024 * 1024) throw new Error(tr("eshop-image-size"));
              const uploaded = await api.eshopUploadImage(profile, Array.from(new Uint8Array(await file.arrayBuffer())));
              if (alive.current) setImage(uploaded.filename);
            });
          }} />
          {image && <><p>{tr("eshop-image-help")}</p><Input readOnly value={image} onFocus={event => event.target.select()} /></>}
        </fieldset>
      </>}
    </>}
  </PageLayout>;
}


type Choice = 1 | 2;

/** One conflict: the fields both sides changed, side by side, decided one by one. */
function ConflictCard({ conflict, busy, resolve }: { conflict: Conflict; busy: boolean;
  resolve: (resolution: Choice, fields: { name: string; resolution: Choice }[]) => void }) {
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const shown = (value: string, empty: boolean) => empty ? "—" : value;
  const decided = conflict.fields.every(field => choices[field.name]);
  return <div className="space-y-2 rounded-md border p-3">
    <p>{conflict.resource.replaceAll("_", " ")} #{conflict.shop_key}</p>
    {conflict.fields.length === 0 && <p>{translateError(conflict.explanation)}</p>}
    {conflict.fields.length > 0 && <table className="w-full text-sm">
      <thead><tr><th className="text-left">{tr("eshop-field")}</th><th className="text-left">{tr("eshop-erp-value")}</th><th className="text-left">{tr("eshop-shop-value")}</th></tr></thead>
      <tbody>{conflict.fields.map(field => <tr key={field.name}>
        <td>{field.name}</td>
        {([[Resolution.UseErp, field.erp, field.erp_empty], [Resolution.UseShop, field.shop, field.shop_empty]] as const).map(([choice, value, empty]) =>
          <td key={choice}><label className="flex items-center gap-2">
            <input type="radio" name={`${conflict.id}-${field.name}`} checked={choices[field.name] === choice} disabled={busy}
              onChange={() => setChoices({ ...choices, [field.name]: choice })} />
            <span className="break-all">{shown(value, empty)}</span>
          </label></td>)}
      </tr>)}</tbody>
    </table>}
    <div className="flex flex-wrap gap-3">
      {conflict.fields.length > 0 && <Button disabled={busy || !decided}
        onClick={() => resolve(Resolution.UseErp, conflict.fields.map(field => ({ name: field.name, resolution: choices[field.name] })))}>{tr("eshop-apply-choices")}</Button>}
      <Button variant="outline" disabled={busy} onClick={() => resolve(Resolution.UseErp, [])}>{tr("eshop-use-erp")}</Button>
      <Button variant="outline" disabled={busy} onClick={() => resolve(Resolution.UseShop, [])}>{tr("eshop-use-shop")}</Button>
    </div>
  </div>;
}
