import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { einvoicingApi } from "@/modules/einvoicing/api";
import { documentsApi } from "@/documents/api";
import { conflictingRenderer, presetBlueprint, presetConflicts, presetRenderer, type PresetRows } from "./presets";
import { PresetDialog } from "./PresetDialog";
import { workspaceApi } from "@/workspace/api";
import { useAuth } from "@/auth/store";
import { canManage, STRUCT_VALIDATION } from "@/auth/authz";
import { currentGeneration, isCurrentGeneration } from "@/connection_management/context";
import { useConnection } from "@/connection_management/store";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { invalidateModuleConfiguration, useEnabledModules, useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { moduleScope } from "@/modules/shared/modules";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { PageHeaderRow, PageLayout } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { DeliveryStatus, Protocol, type Channel, type Delivery, type Format, type Preset, type Provider, type XmlMappingSummary } from "./api";
import { ReceivedInbox } from "./ReceivedInbox";
import { cn } from "@/shared/utils/utils";
import { statusLabel } from "./delivery";
import { deliveryTarget } from "./sending";
import { DeliveryRecovery } from "./DeliveryRecovery";
import { ChannelSettings } from "./postman/ChannelSettings";
import { DeliveryTrackingPanel } from "./postman/DeliveryTracking";
import { deliveryOpen, isPostman } from "./postman/model";
import { useDeliveryRefresh } from "./useDeliveryRefresh";

const selectStyle = "h-9 rounded-md border border-input bg-background px-2 max-sm:w-full max-sm:min-w-0";

export default function EinvoicingPage() {
  const profile = useWorkspace(s => s.selectedProfile); const auth = useAuth(); const connection = useConnection();
  const [params] = useSearchParams();
  const { key } = useLocation();
  const linked = params.get("profile");
  // Opening a link selects its profile once. The page always acts on the selected one.
  useEffect(() => {
    const workspace = useWorkspace.getState();
    if (!linked || linked === workspace.selectedProfile) return;
    workspace.setSelectedProfile(linked);
    workspace.setSelectedTable("", "");
  }, [key, linked]);
  const target = deliveryTarget(params, profile);
  return <EinvoicingScope key={JSON.stringify([profile, target, auth.serverId, auth.userId, auth.role, connection.endpoint])}
    profile={profile} target={target} />;
}

function EinvoicingScope({ profile, target }: { profile: string; target: { channel: string; delivery?: string } }) {
  useTranslation();
  const modules = useModuleConfiguration(moduleScope(profile)); const blocked = moduleUnavailable(modules, "einvoicing");
  const enabled = useEnabledModules(profile);
  const permissions = useAuth(state => state.permissions);
  const [presets, setPresets] = useState<Preset[]>([]); const [formats, setFormats] = useState<Format[]>([]);
  const [mappings, setMappings] = useState<XmlMappingSummary[]>([]); const [channels, setChannels] = useState<Channel[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [tracked, setTracked] = useState(target.delivery);
  const [channel, setChannel] = useState(target.channel);
  const deliveryRead = useRef(0);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const updateTracking = useCallback((next: Delivery) => setDeliveries(items => items.map(item =>
    item.id === next.id && item.channel === next.channel ? next : item)), []);
  const [error, setError] = useState(""); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  async function run(work: () => Promise<unknown>) {
    setBusy(true); setError(""); setMessage("");
    try { await work(); } catch (cause) { if (alive.current) setError(translateError(cause)); }
    finally { if (alive.current) setBusy(false); }
  }
  async function load(preferredChannel?: string, current?: () => boolean) {
    const [presets, formats, mappings, channels, providers] = await Promise.all([einvoicingApi.einvoicingPresets(), einvoicingApi.einvoicingFormats(), einvoicingApi.xmlMappings(profile), einvoicingApi.einvoicingChannels(profile), einvoicingApi.einvoicingProviders()]);
    if (!alive.current || (current && !current())) return;
    setPresets(presets); setFormats(formats); setMappings(mappings); setChannels(channels); setProviders(providers);
    setTracked(target.delivery);
    setChannel(current => channels.find(item => item.name === (preferredChannel ?? current))?.name ?? channels[0]?.name ?? "");
    return channels.find(item => item.name === preferredChannel);
  }
  useEffect(() => { if (profile && !blocked) void run(load); }, [profile, blocked, modules.revision]);
  const reloadDeliveries = useCallback(async () => {
    const read = ++deliveryRead.current;
    const items = await einvoicingApi.einvoicingDeliveries(profile, channel);
    if (read === deliveryRead.current) setDeliveries(items);
  }, [profile, channel]);
  useEffect(() => {
    let current = true;
    setDeliveries([]);
    if (profile && !blocked && channel) void reloadDeliveries()
      .catch(cause => { if (current) setError(translateError(cause)); });
    return () => { current = false; deliveryRead.current++; };
  }, [profile, blocked, channel, reloadDeliveries]);
  const refresh = useCallback(() => { void reloadDeliveries().catch(() => {}); }, [reloadDeliveries]);
  useDeliveryRefresh(!blocked && !busy && deliveries.some(deliveryOpen), refresh);
  const showTarget = useCallback((row: HTMLDivElement | null) => row?.scrollIntoView({ block: "center" }), []);
  const selected = channels.find(item => item.name === channel);
  const receives = !!selected && isPostman(selected.protocol);

  // A preset is a profile blueprint: tables, XML mapping, format and channel.
  async function applyPreset(preset: Preset, choose: () => Promise<PresetRows | undefined>) {
    const generation = currentGeneration();
    const rows = await choose();
    if (!alive.current || !isCurrentGeneration(generation)) return;
    const prepared = rows
      ? await einvoicingApi.preparePreset({ profile_name: profile, preset_name: preset.name, ...rows })
      : { blueprint_json: preset.blueprint_json, keep_existing_tables: [] };
    if (!alive.current || !isCurrentGeneration(generation)) return;
    const blueprint_json = await presetBlueprint({ ...preset, ...prepared }, async () => {
      const status = await documentsApi.getTypstStatus();
      if (!status.available) throw new Error(tr("invoice-typst-unavailable", { error: status.error }));
      if (!status.version.trim()) throw new Error(tr("invoice-template-compiler-version-missing"));
      return status.version.trim();
    });
    if (!alive.current || !isCurrentGeneration(generation)) return;
    const input = { target_profile_name: profile, blueprint_json, keep_existing_tables: prepared.keep_existing_tables };
    const plan = await workspaceApi.planProfileBlueprintImport(input);
    const conflicts = presetConflicts(plan.actions, JSON.parse(blueprint_json), profile);
    if (!plan.can_import || conflicts) throw new Error([tr("einvoicing-preset-blocked"), conflicts].filter(Boolean).join("\n"));
    if (!alive.current || !isCurrentGeneration(generation)) return;
    const result = await workspaceApi.importProfileBlueprint({ ...input, expected_plan_sha256: plan.plan_sha256 });
    if (!alive.current || !isCurrentGeneration(generation)) return;
    if (!result.success) throw new Error(result.message || tr("blueprint-conflicts"));
    invalidateModuleConfiguration();
    await load(); setMessage(tr("einvoicing-preset-applied", { name: preset.name }));
  }
  return <PageLayout>
    <PageHeaderRow>
      <PageHeader title={tr("einvoicing-title")} hint="einvoicing-description" />
      {canManage(permissions, STRUCT_VALIDATION) && <Button asChild size="sm" variant="outline">
        <Link to="/admin" state={{ tab: "invoice-validation" }}>{tr("validator-title")}</Link>
      </Button>}
    </PageHeaderRow>
    {profile && <ModuleNotice state={modules} module="einvoicing" />}
    {!profile && <p>{tr("modules-choose-profile")}</p>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {message && <FeedbackAlert tone="success">{message}</FeedbackAlert>}
    {profile && !blocked && <div className="grid gap-6 max-sm:grid-cols-1">
      <section className="grid gap-2 max-sm:grid-cols-1">
        <h2 className="text-lg font-semibold">{tr("einvoicing-presets")}</h2>
        {presets.map(preset => <div key={preset.name} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
          <div className="min-w-0 flex-1">
            <p className="font-medium">{presetRenderer(preset.name) === "typst" ? "eFaktúra · Typst (PDF)"
              : presetRenderer(preset.name) === "text" ? "eFaktúra · Text (TXT)" : preset.name}</p>
            <p className="text-sm text-muted-foreground">{presetRenderer(preset.name) ? tr("einvoicing-preset-sk") : preset.description}</p>
          </div>
          <PresetDialog profile={profile} preset={preset} busy={busy} error={error}
            conflict={conflictingRenderer(preset.name, modules.configuration?.effective_modules ?? enabled)}
            apply={(rows, close) => run(async () => { await applyPreset(preset, rows); close(); })} />
        </div>)}
      </section>

      <ChannelSettings profile={profile} channels={channels} providers={providers} formats={formats}
        mappings={mappings} busy={busy} run={run} reload={load} />

      <section className="grid gap-2 max-sm:grid-cols-1">
        <Link className="text-sm underline" to="/documents">{tr("documents-xml-start")}</Link>
        <details className="text-sm text-muted-foreground">
          <summary className="cursor-pointer">{tr("einvoicing-correction-create")}</summary>
          <p className="mt-1">{tr("einvoicing-correction-guide")}</p>
        </details>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">{tr("einvoicing-channel")}<select className={selectStyle} value={channel} disabled={busy} onChange={e => { setChannel(e.target.value); setTracked(undefined); }}>
            {channels.map(item => <option key={item.name} value={item.name}>{item.name}{item.disabled && " · " + tr("postman-disabled")}</option>)}</select></label>
        </div>
        {selected?.disabled && <FeedbackAlert>{tr("postman-disable-help")}</FeedbackAlert>}
      </section>

      {channel && <section className="grid gap-2 max-sm:grid-cols-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{tr("einvoicing-deliveries")}</h2>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => run(reloadDeliveries)}>{tr("common-refresh")}</Button>
        </div>
        {deliveries.length === 0 && <p className="text-sm text-muted-foreground">{tr("einvoicing-no-deliveries")}</p>}
        {deliveries.map(delivery => <div key={delivery.id} ref={delivery.id === target.delivery ? showTarget : undefined}
          className={cn("flex flex-wrap gap-3 rounded-md border p-2 text-sm", delivery.id === target.delivery && "ring-2 ring-ring")}>
          <span>{formatLocalDateTime(delivery.created_at)}</span><span>#{delivery.record_id}</span>
          {delivery.document_revision && <Link className="underline" to={`/documents?${new URLSearchParams({
            profile: delivery.document_revision.profile_name, document: delivery.document_revision.document_id,
            revision: String(delivery.document_revision.expected_version_number),
          })}`}>{tr("documents-invoice-xml")} #{delivery.document_revision.document_id}</Link>}
          <span className={delivery.status === DeliveryStatus.Accepted ? "" : "text-destructive-text"}>{tr(statusLabel(delivery.status))} {delivery.http_status || ""}</span>
          {delivery.provider_document_id && <span>{delivery.provider_document_id}</span>}
          <span className="truncate text-muted-foreground max-sm:basis-full">{delivery.response}</span>
          {selected && delivery.protocol === Protocol.Ipostar && <DeliveryTrackingPanel
            channel={selected} delivery={delivery} busy={busy} open={tracked === delivery.id}
            toggle={() => setTracked(tracked === delivery.id ? undefined : delivery.id)}
            onSync={updateTracking} />}
          <DeliveryRecovery profile={profile} delivery={delivery} busy={busy} disabled={selected?.disabled !== false}
            run={work => run(async () => {
              // A refused decision may still have stored a newer provider report.
              try { await work(); } catch (cause) { await reloadDeliveries().catch(() => {}); throw cause; }
              await reloadDeliveries();
            })} />
        </div>)}
      </section>}

      {selected && receives && <ReceivedInbox key={channel} profile={profile} channel={channel} disabled={selected.disabled} />}
    </div>}
  </PageLayout>;
}
