import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { einvoicingApi } from "@/modules/einvoicing/api";
import { workspaceApi } from "@/workspace/api";
import { useAuth } from "@/auth/store";
import { canManage, permitsTable, STRUCT_VALIDATION } from "@/auth/authz";
import { useConnection } from "@/connection_management/store";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { invalidateModuleConfiguration, useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { moduleScope } from "@/modules/shared/modules";
import { formatLocalDateTime, formatTemporal } from "@/shared/temporal/temporal";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { PageHeaderRow, PageLayout } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { DeliveryStatus, Protocol, RowFreezeState, type Channel, type Check, type Delivery, type Format, type Preset, type Provider, type XmlMappingSummary } from "./api";
import { CheckFindings } from "./CheckFindings";
import { ReceivedInbox } from "./ReceivedInbox";
import { OfficialReport } from "./local_validation/OfficialReport";
import { hasFindings, permitsXml } from "./validation";
import { archivePending, needsRefresh } from "./delivery";
import { RecordDelivery, deliveryLabels } from "@/records/lib/lifecycle";
import { MlsStatus, TransferStatus, transferLabel } from "./postman/model";
import { DeliveryRecovery } from "./DeliveryRecovery";
import { ChannelSettings } from "./postman/ChannelSettings";
import { DeliveryTrackingPanel, submissionMessage } from "./postman/DeliveryTracking";

const selectStyle = "h-9 rounded-md border border-input bg-background px-2 max-sm:w-full max-sm:min-w-0";

function DeliveryResult({ delivery }: { delivery: Delivery }) {
  const { status, tracking } = delivery;
  const failed = status === DeliveryStatus.Accepted && tracking?.transfer === TransferStatus.Failed;
  const warning = status === DeliveryStatus.Tested || failed || tracking?.mls === MlsStatus.Rejected;
  const error = status === DeliveryStatus.Rejected || status === DeliveryStatus.Failed || status === DeliveryStatus.Unconfirmed;
  return <span className={warning ? "text-warning-text" : error ? "text-destructive-text" : ""}>
    {tr(transferLabel(delivery))} {delivery.http_status || ""}
    {failed && <p>{tr("einvoicing-give-xml")}</p>}
    {status === DeliveryStatus.Tested && <p>{tr("einvoicing-sandbox-detail")}</p>}
  </span>;
}

export default function EinvoicingPage() {
  const profile = useWorkspace(s => s.selectedProfile); const auth = useAuth(); const connection = useConnection();
  return <EinvoicingScope key={JSON.stringify([profile, auth.serverId, auth.userId, auth.role, connection.endpoint])} profile={profile} />;
}

function EinvoicingScope({ profile }: { profile: string }) {
  useTranslation();
  const modules = useModuleConfiguration(moduleScope(profile)); const blocked = moduleUnavailable(modules, "einvoicing");
  const permissions = useAuth(state => state.permissions);
  const canRetryArchive = permitsTable(permissions, profile, "legal_archive", "insert");
  const [presets, setPresets] = useState<Preset[]>([]); const [formats, setFormats] = useState<Format[]>([]);
  const [mappings, setMappings] = useState<XmlMappingSummary[]>([]); const [channels, setChannels] = useState<Channel[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [submitted, setSubmitted] = useState<string>();
  const [tracked, setTracked] = useState<string>();
  const [channel, setChannel] = useState(""); const [recordId, setRecordId] = useState("");
  const [check, setCheck] = useState<Check | null>(null); const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const updateTracking = useCallback((next: Delivery) => setDeliveries(items => items.map(item =>
    item.id === next.id && item.channel === next.channel ? next : item)), []);
  const [error, setError] = useState(""); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  async function run(work: () => Promise<unknown>) {
    setBusy(true); setError(""); setMessage(""); setSubmitted(undefined);
    try { await work(); } catch (cause) { if (alive.current) setError(translateError(cause)); }
    finally { if (alive.current) setBusy(false); }
  }
  async function load(preferredChannel?: string, current?: () => boolean) {
    const [presets, formats, mappings, channels, providers] = await Promise.all([einvoicingApi.einvoicingPresets(), einvoicingApi.einvoicingFormats(), einvoicingApi.xmlMappings(profile), einvoicingApi.einvoicingChannels(profile), einvoicingApi.einvoicingProviders()]);
    if (!alive.current || (current && !current())) return;
    setCheck(null);
    setPresets(presets); setFormats(formats); setMappings(mappings); setChannels(channels); setProviders(providers);
    setTracked(undefined);
    setChannel(current => channels.find(item => item.name === (preferredChannel ?? current))?.name ?? channels[0]?.name ?? "");
    return channels.find(item => item.name === preferredChannel);
  }
  useEffect(() => { if (profile && !blocked) void run(load); }, [profile, blocked, modules.revision]);
  useEffect(() => {
    let current = true;
    setDeliveries([]);
    if (profile && !blocked && channel) void einvoicingApi.einvoicingDeliveries(profile, channel)
      .then(value => { if (current) setDeliveries(value); })
      .catch(cause => { if (current) setError(translateError(cause)); });
    return () => { current = false; };
  }, [profile, blocked, channel]);
  const waiting = deliveries.some(needsRefresh);
  useEffect(() => {
    if (!waiting || blocked || busy || !channel) return;
    let current = true;
    let reading = false;
    const timer = window.setInterval(async () => {
      if (document.hidden || reading) return;
      reading = true;
      try {
        const next = await einvoicingApi.einvoicingDeliveries(profile, channel);
        if (current) setDeliveries(next);
      } catch (cause) {
        if (current) setError(translateError(cause));
      } finally { reading = false; }
    }, 5000);
    return () => { current = false; window.clearInterval(timer); };
  }, [waiting, profile, blocked, busy, channel, deliveries]);
  useEffect(() => {
    if (check?.delivery_state !== RecordDelivery.Waiting) return;
    const latest = deliveries.find(item => item.record_id === recordId.trim() && !item.retried);
    if (latest && latest.status !== DeliveryStatus.Submitted && latest.status !== DeliveryStatus.Pending) setCheck(null);
  }, [check, deliveries, recordId]);
  const handedOver = deliveries.find(item => item.id === submitted);
  const selected = channels.find(item => item.name === channel);
  const receives = !!selected;
  const canSend = (result: Check) => selected?.disabled === false && (result.freeze_state === RowFreezeState.Frozen || result.freeze_state === RowFreezeState.Sealed) && result.can_send && permitsXml(result);

  // A preset is a profile blueprint: tables, XML mapping, format and channel.
  async function applyPreset(preset: Preset) {
    const plan = await workspaceApi.planProfileBlueprintImport({ target_profile_name: profile, blueprint_json: preset.blueprint_json });
    if (!plan?.can_import) throw new Error(tr("einvoicing-preset-blocked", { actions: JSON.stringify(plan?.actions ?? []) }));
    await workspaceApi.importProfileBlueprint({ target_profile_name: profile, blueprint_json: preset.blueprint_json, expected_plan_sha256: plan.plan_sha256 });
    invalidateModuleConfiguration();
    await load(); setMessage(tr("einvoicing-preset-applied", { name: preset.name }));
  }
  const record = () => {
    const id = Number(recordId.trim());
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error(tr("einvoicing-record-invalid"));
    return id;
  };
  async function checkDocument() {
    setCheck(null);
    const result = await einvoicingApi.einvoicingCheck(profile, channel, record());
    setCheck(result);
  }
  async function reloadDeliveries() {
    setDeliveries(await einvoicingApi.einvoicingDeliveries(profile, channel));
  }
  async function sendDocument() {
    if (!check || !canSend(check)) return;
    const sent = await einvoicingApi.einvoicingSend(profile, channel, record(), check.xml_sha256);
    setCheck(sent.delivery ? null : sent.check);
    const delivery = sent.delivery;
    if (delivery?.status === DeliveryStatus.Submitted) {
      setSubmitted(delivery.id);
      setDeliveries(items => [delivery, ...items.filter(item => item.id !== delivery.id)]);
    } else if (delivery?.status === DeliveryStatus.Accepted) {
      setMessage(submissionMessage(delivery, sent.archive_id));
      if (archivePending(delivery)) toast.warning(tr("delivery-archive-pending"), { duration: Infinity });
    }
    await reloadDeliveries();
    if (!delivery) { setError(tr(sent.check?.already_sent ? "einvoicing-already-sent" : "einvoicing-blocked")); return; }
    if (delivery.status === DeliveryStatus.Submitted || delivery.status === DeliveryStatus.Tested) return;
    if (delivery.status !== DeliveryStatus.Accepted) {
      setError(tr(delivery.status === DeliveryStatus.Rejected ? "einvoicing-not-accepted" : "einvoicing-unconfirmed-sent",
        { status: String(delivery.http_status), response: delivery.response && translateError(delivery.response) }));
    }
  }
  async function exportXml(mapping: string) {
    const xml = await einvoicingApi.xmlExport(profile, mapping, record());
    const path = await save({ defaultPath: `${mapping}-${recordId.trim()}.xml`, filters: [{ name: "XML", extensions: ["xml"] }] });
    if (path) { await writeTextFile(path, xml); toast.success(tr("einvoicing-xml-saved")); }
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
    {handedOver?.status === DeliveryStatus.Submitted && <FeedbackAlert>{tr("einvoicing-submitted")}</FeedbackAlert>}
    {profile && !blocked && <div className="grid gap-6 max-sm:grid-cols-1">
      <section className="grid gap-2 max-sm:grid-cols-1">
        <h2 className="text-lg font-semibold">{tr("einvoicing-presets")}</h2>
        {presets.map(preset => <div key={preset.name} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
          <div className="min-w-0 flex-1"><p className="font-medium">{preset.name}</p><p className="text-sm text-muted-foreground">{preset.description}</p></div>
          <Button size="sm" disabled={busy} onClick={() => run(() => applyPreset(preset))}>{tr("einvoicing-preset-apply")}</Button>
        </div>)}
      </section>

      <ChannelSettings profile={profile} channels={channels} providers={providers} formats={formats}
        mappings={mappings} busy={busy} run={run} reload={load} />

      <section className="grid gap-2 max-sm:grid-cols-1">
        <h2 className="text-lg font-semibold">{tr("einvoicing-send-heading")}</h2>
        <p className="text-sm text-muted-foreground">{tr("einvoicing-correct-invoice")}</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">{tr("einvoicing-channel")}<select className={selectStyle} value={channel} disabled={busy} onChange={e => { setChannel(e.target.value); setTracked(undefined); setCheck(null); }}>
            {channels.map(item => <option key={item.name} value={item.name}>{item.name}{item.disabled && " · " + tr("postman-disabled")}</option>)}</select></label>
          <label className="grid gap-1 text-sm">{tr("einvoicing-record")}<Input inputMode="numeric" value={recordId} disabled={busy} onChange={e => { setRecordId(e.target.value); setCheck(null); }} /></label>
          <Button variant="outline" disabled={busy || !channel} onClick={() => run(async () => { await checkDocument(); })}>{tr("einvoicing-check")}</Button>
          <Button disabled={busy || !channel || !check || !canSend(check)}
            onClick={() => run(sendDocument)}>{tr("einvoicing-send")}</Button>
          {!check && <span className="self-center text-sm text-muted-foreground">{tr("einvoicing-check-first")}</span>}
        </div>
        {selected?.disabled && <FeedbackAlert>{tr("postman-disable-help")}</FeedbackAlert>}
        {!selected?.disabled && (check ? check.requires_provider_validation : receives) && <p className="text-sm text-muted-foreground">{tr("einvoicing-provider-check")}</p>}
        {check && <div className="grid gap-2 max-sm:grid-cols-1">
          {check.delivery_state !== RecordDelivery.None && <FeedbackAlert
            tone={check.delivery_state === RecordDelivery.Waiting || check.delivery_state === RecordDelivery.Delivered
              || check.delivery_state === RecordDelivery.Accepted ? "info" : "warning"}>
            {tr(deliveryLabels[check.delivery_state])} <bdi>{check.delivery_reason && translateError(check.delivery_reason)}</bdi>
            {check.delivery_state === RecordDelivery.Undelivered && <p>{tr("einvoicing-give-xml")}</p>}
            {check.delivery_state === RecordDelivery.Tested && <p>{tr("einvoicing-sandbox-detail")}</p>}
          </FeedbackAlert>}
          {check.freeze_state === RowFreezeState.Sealed ? <FeedbackAlert>{tr("row-sealed")}</FeedbackAlert>
            : canSend(check) && <FeedbackAlert tone="success">{tr("einvoicing-checked-locked")}</FeedbackAlert>}
          {check.due_date && <p className="text-sm">{tr("einvoicing-due", { date: formatTemporal(check.due_date) })}</p>}
          {check.already_sent && <FeedbackAlert tone="warning">{tr("einvoicing-already-sent")}</FeedbackAlert>}
          <CheckFindings check={check} />
          {check.official_validation
            ? <OfficialReport report={check.official_validation} context="current" />
            : !hasFindings(check) && <p className="text-sm">{tr("einvoicing-no-issues")}</p>}
          <pre className="max-h-80 overflow-auto rounded-md border bg-muted p-2 text-xs">{check.xml}</pre>
        </div>}
        {mappings.length > 0 && <div className="flex flex-wrap items-center gap-2 text-sm">{tr("einvoicing-export-xml")}
          {mappings.map(mapping => <Button key={mapping.name} size="sm" variant="outline" disabled={busy} onClick={() => run(() => exportXml(mapping.name))}>{mapping.name}</Button>)}</div>}
      </section>

      {channel && <section className="grid gap-2 max-sm:grid-cols-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{tr("einvoicing-deliveries")}</h2>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => run(reloadDeliveries)}>{tr("common-refresh")}</Button>
        </div>
        {deliveries.length === 0 && <p className="text-sm text-muted-foreground">{tr("einvoicing-no-deliveries")}</p>}
        {deliveries.map(delivery => <div key={delivery.id} className="flex flex-wrap gap-3 rounded-md border p-2 text-sm">
          <span>{formatLocalDateTime(delivery.created_at)}</span><span>#{delivery.record_id}</span>
          <DeliveryResult delivery={delivery} />
          {delivery.provider_document_id && <span>{delivery.provider_document_id}</span>}
          {delivery.response && (delivery.tracking
            ? <details className="min-w-0 text-muted-foreground"><summary>{tr("einvoicing-response")}</summary><bdi className="break-words">{translateError(delivery.response)}</bdi></details>
            : <bdi className="break-words text-muted-foreground max-sm:basis-full">{translateError(delivery.response)}</bdi>)}
          {selected && delivery.protocol === Protocol.Ipostar && <DeliveryTrackingPanel
            channel={selected} delivery={delivery} busy={busy} open={tracked === delivery.id}
            toggle={() => setTracked(tracked === delivery.id ? undefined : delivery.id)}
            onSync={updateTracking} />}
          <DeliveryRecovery profile={profile} delivery={delivery} canRetryArchive={canRetryArchive} busy={busy} disabled={selected?.disabled !== false}
            run={work => run(async () => { await work(); setCheck(null); await reloadDeliveries(); })} />
        </div>)}
      </section>}

      {selected && receives && <ReceivedInbox key={channel} profile={profile} channel={channel} disabled={selected.disabled} />}
    </div>}
  </PageLayout>;
}
