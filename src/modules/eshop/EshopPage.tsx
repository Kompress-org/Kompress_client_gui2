import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { eshopApi } from "@/modules/eshop/api";
import { synchronizeShop } from "./synchronizeShop";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { moduleScope } from "@/modules/shared/modules";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { confirmDiscardUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { PageLayout } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { shopConnectionConfirmation } from "./connectionConfirmation";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { Hint } from "@/shared/ui/hint";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Resolution, type Conflict, type Resource, type SyncResult, type Workspace } from "./api";
import { confirmShopAction } from "./confirmShopAction";
import { useActionGuard } from "@/shared/utils/useActionGuard";

/** Bindings and their field rows are records of these module tables. */
const BINDINGS = "shop_links";
const FIELDS = "shop_fields";

export default function EshopPage() {
  const profile = useWorkspace(s => s.selectedProfile); const auth = useAuth(); const connection = useConnection();
  return <EshopScope key={JSON.stringify([profile, auth.serverId, auth.userId, auth.role, connection.endpoint])} profile={profile} />;
}

function EshopScope({ profile }: { profile: string }) {
  useTranslation(); const navigate = useNavigate(); const auth = useAuth();
  const modules = useModuleConfiguration(moduleScope(profile)); const blocked = moduleUnavailable(modules, "eshop");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [endpoint, setEndpoint] = useState(""); const [token, setToken] = useState(""); const [currency, setCurrency] = useState("");
  const [error, setError] = useState(""); const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [image, setImage] = useState(""); const alive = useRef(true); const running = useRef(false); const sequence = useRef(0);
  const manage = canManage(auth.permissions, STRUCT_TABLE);
  const guardShopAction = useActionGuard(profile, workspace, blocked, modules.revision, auth.permissions);
  useEffect(() => { alive.current = true; return () => { alive.current = false; sequence.current++; }; }, []);
  useEffect(() => registerUnsavedDiscardHandler(() => setToken("")), []);
  const guardConnection = useGuardedAction(profile, workspace, endpoint, token, currency, busy, manage, blocked, modules.revision);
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
      const value = await eshopApi.eshopWorkspace(profile);
      if (alive.current && sequence.current === serial) { accept(value); setEndpoint(value.endpoint); setCurrency(value.currency); }
    } catch (error) { if (alive.current && sequence.current === serial) setError(translateError(error)); }
  }
  useEffect(() => { void load(); return () => { sequence.current++; }; }, [profile, blocked, modules.revision]);
  // Receives the shop's changes; queued ERP changes are sent in the
  // background and reported by the eshop toast.
  async function synchronize() {
    if (!workspace || blocked) return;
    const serial = sequence.current;
    const current = () => alive.current && sequence.current === serial;
    const result = await synchronizeShop(profile, current, workspace, accept);
    if (result && current()) showSyncResult(result);
  }
  function showSyncResult({ workspace, received }: Pick<SyncResult, "workspace" | "received">) {
    setMessage(tr(workspace.conflicts.length > 0 ? "eshop-synced-review" : "eshop-synced", { received }));
  }
  async function open(table: string) {
    if (await confirmDiscardUnsavedChanges() && alive.current && useWorkspace.getState().openRecordBuffer(profile, table)) navigate("/record?view=grid");
  }
  // Bindings are edited on the record page; saving checks each row against
  // the shop's resources, as the exchange reads them.
  async function edit(table: string, id?: string, lockedValues: Record<string, string> = {}) {
    if (!await confirmDiscardUnsavedChanges() || !alive.current) return;
    const ws = useWorkspace.getState();
    try {
      const opened = id ? ws.openExactRecord(profile, table, id)
        : ws.openRecordBuffer(profile, table, true, { mappings: {}, sources: {}, filter: { freeQuery: "", lockedValues } });
      if (opened) navigate("/record?view=form");
    } catch (error) { setError(translateError(error)); }
  }
  return <PageLayout>
    <PageHeader title={tr("eshop-title")} hint={["eshop-description", workspace?.enabled && !blocked && workspace.credential_configured && manage && "eshop-mapping-help"]} />
    {profile && <ModuleNotice state={modules} module="eshop" />}
    {!profile && <p>{tr("modules-choose-profile")}</p>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {message && <FeedbackAlert tone="success">{message}</FeedbackAlert>}
    {workspace?.enabled && !blocked && <>
      {manage && <fieldset disabled={busy} className="space-y-3 rounded-md border p-4 max-sm:min-w-0 max-sm:p-3" data-dirty={token ? "true" : undefined}>
        <legend>{tr("eshop-connection")}</legend>
        <label className="block">{tr("eshop-url")}<Input value={endpoint} onChange={event => setEndpoint(event.target.value)} placeholder="https://shop.example.com" /></label>
        <label className="block">{tr("eshop-token")}<Input type="password" value={token} autoComplete="new-password" onChange={event => setToken(event.target.value)} /></label>
        <label className="block">{tr("eshop-currency")}<Input value={currency} onChange={event => setCurrency(event.target.value.toUpperCase())} placeholder="EUR" maxLength={3} /></label>
        <Button disabled={!endpoint || token.length < 32 || !currency} onClick={() =>
          void guardConnection(shopConnectionConfirmation(profile, workspace, endpoint, currency), () => run(async () => {
            const saved = await eshopApi.eshopConnect(profile, endpoint, token, currency, workspace.revision);
            accept(saved);
            if (alive.current) setToken("");
          }))}>{tr("eshop-connect")}</Button>
      </fieldset>}
      {workspace.credential_configured && <>
        <div className="flex flex-wrap gap-3">
          <div className="flex items-center gap-1.5"><Button disabled={busy} onClick={() => void run(synchronize)}>{tr("eshop-sync")}</Button><Hint id="eshop-offline-help" /></div>
          <RefreshButton disabled={busy} onRefresh={load} />
          <a className="underline self-center" href={workspace.endpoint} target="_blank" rel="noreferrer">{tr("eshop-open")}</a>
          {manage && workspace.bindings.length < workspace.resources.length && <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
            accept(await eshopApi.eshopCreateTables(profile));
          })}>{tr("eshop-starter")}</Button>}
        </div>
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
        <div className="space-y-2">
          {workspace.resources.map(resource => {
            const binding = workspace.bindings.find(b => b.resource === resource.name);
            const table = workspace.tables.find(t => t.id === binding?.table_id);
            return <div key={resource.name} className="space-y-2 rounded-md border p-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="min-w-48 max-sm:min-w-0 max-sm:basis-full max-sm:font-medium">{resource.name.replaceAll("_", " ")}</span>
                {table && <Button variant="link" disabled={busy} className="max-sm:h-auto max-sm:whitespace-normal max-sm:break-all max-sm:text-left" onClick={() => void open(table.name)}>{table.name}</Button>}
                <span className="text-sm text-muted-foreground">{!binding ? tr("eshop-not-bound")
                  : binding.enabled ? tr("eshop-binding-enabled", { count: binding.field_count }) : tr("eshop-binding-disabled", { count: binding.field_count })}</span>
                {table && binding?.enabled && resource.fields.some(f => f.writable) && <Button variant="outline" disabled={busy} onClick={() => void guardShopAction(isCurrent => run(async () => {
                  if (!await confirmShopAction(workspace, { kind: "publish", binding, table }, isCurrent, () => eshopApi.eshopWorkspace(profile)) || !isCurrent()) return;
                  const result = await eshopApi.eshopPublish(profile, resource.name, []);
                  if (!alive.current) return;
                  accept(result.workspace);
                  setMessage(tr("eshop-published", { count: result.published }));
                }))}>{tr("eshop-publish")}</Button>}
                {manage && <Button variant="outline" disabled={busy} onClick={() => void (binding ? edit(BINDINGS, binding.id)
                  : edit(BINDINGS, undefined, { resource: resource.name }))}>{tr(binding ? "eshop-edit-binding" : "eshop-create-binding")}</Button>}
                {manage && binding && <Button variant="outline" disabled={busy} onClick={() => void edit(FIELDS, undefined, { binding_id: binding.id })}>{tr("eshop-map-fields")}</Button>}
              </div>
              {manage && <ShopFields resource={resource} />}
            </div>;
          })}</div>
        {workspace.conflicts.length > 0 && <div className="space-y-3"><h2 className="text-lg font-medium">{tr("eshop-review")}</h2>
          {workspace.conflicts.map(conflict => <ConflictCard key={conflict.id} conflict={conflict} busy={busy}
            resolve={(resolution, fields) => void run(async () => { accept((await eshopApi.eshopResolve(profile, conflict, resolution, fields)).workspace); })} />)}
        </div>}
        {workspace.records.some(record => record.resource === "orders") && <section className="space-y-3">
          <h2 className="text-lg font-medium">{tr("eshop-orders")}</h2>
          {workspace.records.filter(record => record.resource === "orders").map(order => <div key={order.shop_key} className="space-y-2 rounded-md border p-3">
            <p>{order.label || order.shop_key} — {order.status}{order.shipment_state ? ` (${order.shipment_state})` : ""}</p>
            <div className="flex flex-wrap gap-2">{([1, 2, 3, 4, 5] as const).map(operation => <Button key={operation} variant="outline" disabled={busy} onClick={() => void guardShopAction(isCurrent => run(async () => {
              if (!await confirmShopAction(workspace, { kind: "order", order, operation }, isCurrent, () => eshopApi.eshopWorkspace(profile)) || !isCurrent()) return;
              const result = await eshopApi.eshopOrderAction(profile, order.shop_key, order.shop_revision, operation, crypto.randomUUID());
              accept(result.workspace);
            }))}>{tr(`eshop-order-${operation}`)}</Button>)}</div>
          </div>)}
        </section>}
        <fieldset disabled={busy} className="space-y-3 rounded-md border p-4 max-sm:min-w-0 max-sm:p-3"><legend>{tr("eshop-image")}</legend>
          <Input type="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-label={tr("eshop-image")} onChange={event => {
            const file = event.target.files?.[0]; event.target.value = "";
            if (!file) return;
            void run(async () => {
              if (file.size > 10 * 1024 * 1024) throw new Error(tr("eshop-image-size"));
              const uploaded = await eshopApi.eshopUploadImage(profile, Array.from(new Uint8Array(await file.arrayBuffer())));
              if (alive.current) setImage(uploaded.filename);
            });
          }} />
          {image && <div className="flex items-center gap-1.5"><Input aria-label={tr("gui-filename")} readOnly value={image} onFocus={event => event.target.select()} /><Hint id="eshop-image-help" /></div>}
        </fieldset>
      </>}
    </>}
  </PageLayout>;
}


/** The shop's fields of one resource and the conversions a field row may use. */
function ShopFields({ resource }: { resource: Resource }) {
  return <details className="text-sm">
    <summary className="cursor-pointer">{tr("eshop-shop-fields")}</summary>
    <div className="mt-2 max-md:overflow-x-auto"><table className="w-full">
      <thead><tr><th className="text-left">{tr("eshop-field")}</th><th className="text-left">{tr("eshop-conversion")}</th>
        <th className="text-left">{tr("eshop-required")}</th><th className="text-left">{tr("eshop-writable")}</th><th className="text-left">{tr("eshop-reference")}</th></tr></thead>
      <tbody>{resource.fields.map(field => <tr key={field.name}>
        <td className="font-mono">{field.name}</td>
        <td>{[`direct (${tr("eshop-direct")})`, field.name.endsWith("_cents") && `cents (${tr("eshop-money")})`,
          field.reference && `record_link (${tr("eshop-link")})`].filter(Boolean).join(", ")}</td>
        <td>{field.required_on_create ? "✓" : ""}</td>
        <td>{field.writable ? "✓" : ""}</td>
        <td>{field.reference.replaceAll("_", " ")}</td>
      </tr>)}</tbody>
    </table></div>
  </details>;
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
    {conflict.fields.length > 0 && <div className="max-md:overflow-x-auto"><table className="w-full text-sm">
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
    </table></div>}
    <div className="flex flex-wrap gap-3">
      {conflict.fields.length > 0 && <Button disabled={busy || !decided}
        onClick={() => resolve(Resolution.UseErp, conflict.fields.map(field => ({ name: field.name, resolution: choices[field.name] })))}>{tr("eshop-apply-choices")}</Button>}
      <Button variant="outline" disabled={busy} onClick={() => resolve(Resolution.UseErp, [])}>{tr("eshop-use-erp")}</Button>
      <Button variant="outline" disabled={busy} onClick={() => resolve(Resolution.UseShop, [])}>{tr("eshop-use-shop")}</Button>
    </div>
  </div>;
}
