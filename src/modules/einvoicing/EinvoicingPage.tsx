import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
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
import { DeliveryStatus, Protocol, type Channel, type Check, type Delivery, type Format, type Preset, type Provider, type XmlMappingSummary } from "./api";
import { CheckFindings } from "./CheckFindings";
import { ReceivedInbox } from "./ReceivedInbox";
import { CorrectionReview } from "./CorrectionReview";
import { standaloneReviewToken } from "./correction";
import { OfficialReport } from "./local_validation/OfficialReport";
import { hasFindings, permitsXml } from "./validation";
import { archivePending, statusLabel } from "./delivery";
import { DeliveryRecovery } from "./DeliveryRecovery";
import { ErpInvoices } from "./erp/ErpInvoices";
import { presetName } from "./erp/setup";
import { ChannelSettings } from "./postman/ChannelSettings";
import { DeliveryTrackingPanel, submissionMessage } from "./postman/DeliveryTracking";
import { isPostman } from "./postman/model";

const selectStyle = "h-9 rounded-md border border-input bg-background px-2 max-sm:w-full max-sm:min-w-0";

export default function EinvoicingPage() {
  const [params] = useSearchParams();
  const selected = useWorkspace(s => s.selectedProfile);
  const profile = params.get("profile") || selected;
  const auth = useAuth(); const connection = useConnection();
  return <EinvoicingScope key={JSON.stringify([profile, auth.serverId, auth.userId, auth.role, connection.endpoint])} profile={profile} />;
}

function EinvoicingScope({ profile }: { profile: string }) {
  useTranslation();
  const modules = useModuleConfiguration(moduleScope(profile)); const blocked = moduleUnavailable(modules, "einvoicing");
  const permissions = useAuth(state => state.permissions);
  const archiveEnabled = !!modules.configuration?.effective_modules.includes("legal_archive")
    && permitsTable(permissions, profile, "legal_archive", "insert");
  const [presets, setPresets] = useState<Preset[]>([]); const [formats, setFormats] = useState<Format[]>([]);
  const otherPresets = presets.filter(preset => preset.name !== presetName);
  const [mappings, setMappings] = useState<XmlMappingSummary[]>([]); const [channels, setChannels] = useState<Channel[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [tracked, setTracked] = useState<string>();
  const [channel, setChannel] = useState(""); const [recordId, setRecordId] = useState("");
  const [check, setCheck] = useState<Check | null>(null); const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const updateTracking = useCallback((next: Delivery) => setDeliveries(items => items.map(item =>
    item.id === next.id && item.channel === next.channel ? { ...item, tracking: next.tracking } : item)), []);
  const [confirmed, setConfirmed] = useState<Check>();
  const [archive, setArchive] = useState(false); const [resend, setResend] = useState(false);
  const [error, setError] = useState(""); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const busyRef = useRef(false);
  const reloadPending = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  async function run(work: () => Promise<unknown>, refresh = false) {
    if (busyRef.current || !alive.current) {
      if (refresh) reloadPending.current = true;
      return;
    }
    busyRef.current = true;
    setBusy(true);
    if (!refresh) { setError(""); setMessage(""); }
    try { await work(); } catch (cause) { if (alive.current) setError(translateError(cause)); }
    finally {
      busyRef.current = false;
      if (alive.current) {
        setBusy(false);
        if (reloadPending.current) {
          reloadPending.current = false;
          void run(load, true);
        }
      }
    }
  }
  async function load(preferredChannel?: string, current?: () => boolean) {
    const [presets, formats, mappings, channels, providers] = await Promise.all([einvoicingApi.einvoicingPresets(), einvoicingApi.einvoicingFormats(), einvoicingApi.xmlMappings(profile), einvoicingApi.einvoicingChannels(profile), einvoicingApi.einvoicingProviders()]);
    if (!alive.current || (current && !current())) return;
    setCheck(null);
    setConfirmed(undefined);
    setPresets(presets); setFormats(formats); setMappings(mappings); setChannels(channels); setProviders(providers);
    setResend(false);
    setTracked(undefined);
    setChannel(current => channels.find(item => item.name === (preferredChannel ?? current))?.name ?? channels[0]?.name ?? "");
    return channels.find(item => item.name === preferredChannel);
  }
  useEffect(() => { if (profile && !blocked) void run(load, true); }, [profile, blocked, modules.revision]);
  useEffect(() => {
    let current = true;
    setDeliveries([]);
    if (profile && !blocked && channel) void einvoicingApi.einvoicingDeliveries(profile, channel)
      .then(value => { if (current) setDeliveries(value); })
      .catch(cause => { if (current) setError(translateError(cause)); });
    return () => { current = false; };
  }, [profile, blocked, channel]);
  const selected = channels.find(item => item.name === channel);
  const receives = !!selected && isPostman(selected.protocol);
  const canSend = (result: Check) => selected?.disabled === false && result.can_send && permitsXml(result);

  // A preset is a profile blueprint: tables, XML mapping, format and channel.
  async function applyPreset(preset: Preset) {
    const plan = await workspaceApi.planProfileBlueprintImport({ target_profile_name: profile, blueprint_json: preset.blueprint_json });
    if (!alive.current) return;
    if (!plan?.can_import) {
      const conflicts = plan?.actions.filter(item => item.action === "conflict")
        .map(item => [item.resource, item.detail].filter(Boolean).join(" · "));
      throw new Error(tr("einvoicing-preset-blocked", { actions: conflicts?.join("\n") || preset.name }));
    }
    await workspaceApi.importProfileBlueprint({ target_profile_name: profile, blueprint_json: preset.blueprint_json, expected_plan_sha256: plan.plan_sha256 });
    if (!alive.current) return;
    invalidateModuleConfiguration();
    await load();
    if (alive.current) setMessage(tr("einvoicing-preset-applied", { name: preset.name }));
  }
  const record = () => {
    const id = Number(recordId.trim());
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error(tr("einvoicing-record-invalid"));
    return id;
  };
  async function checkDocument() {
    setConfirmed(undefined);
    setCheck(null);
    const result = await einvoicingApi.einvoicingCheck(profile, channel, record());
    setCheck(result);
    return result;
  }
  async function reloadDeliveries() {
    setDeliveries(await einvoicingApi.einvoicingDeliveries(profile, channel));
  }
  async function sendDocument() {
    const reviewed = check ?? await checkDocument();
    const token = standaloneReviewToken(reviewed, confirmed);
    if (!alive.current || !canSend(reviewed) || token === null) return;
    setConfirmed(undefined);
    const sent = await einvoicingApi.einvoicingSend(profile, channel, record(), resend, archive, token);
    if (sent.check) setCheck(sent.check);
    const delivery = sent.delivery;
    if (delivery?.status === DeliveryStatus.Accepted) {
      setMessage(submissionMessage(delivery, sent.archive_id));
      if (archivePending(delivery)) toast.warning(tr("delivery-archive-pending"), { duration: Infinity });
      else if (!sent.archive_id) toast.warning(tr("legal-archive-not-archived"), { description: tr("legal-archive-not-archived-hint") });
    }
    await reloadDeliveries();
    // Not sent: either the check found errors, or the record was already sent
    // and the check's already-sent warning says how to send it again.
    if (!delivery) { setError(tr(sent.check?.already_sent ? "documents-xml-duplicate" : "einvoicing-blocked")); return; }
    if (delivery.status !== DeliveryStatus.Accepted) {
      setError(tr(delivery.status === DeliveryStatus.Rejected ? "einvoicing-not-accepted" : "einvoicing-unconfirmed-sent",
        { status: String(delivery.http_status), response: delivery.response }));
    }
  }
  async function exportXml(mapping: string) {
    const xml = await einvoicingApi.xmlExport(profile, mapping, record());
    const path = await save({ defaultPath: `${mapping}-${recordId.trim()}.xml`, filters: [{ name: "XML", extensions: ["xml"] }] });
    if (path) { await writeTextFile(path, xml); toast.warning(tr("legal-archive-not-archived"), { description: tr("legal-archive-not-archived-hint") }); }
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
      <ErpInvoices profile={profile} presets={presets} install={applyPreset} run={run} busy={busy} />
      {otherPresets.length > 0 && <section className="grid gap-2 max-sm:grid-cols-1">
        <h2 className="text-lg font-semibold">{tr("einvoicing-presets")}</h2>
        {otherPresets.map(preset => <div key={preset.name} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
          <div className="min-w-0 flex-1"><p className="font-medium">{preset.name}</p><p className="text-sm text-muted-foreground">{preset.description}</p></div>
          <Button size="sm" disabled={busy} onClick={() => run(() => applyPreset(preset))}>{tr("einvoicing-preset-apply")}</Button>
        </div>)}
      </section>}

      <ChannelSettings profile={profile} channels={channels} providers={providers} formats={formats}
        mappings={mappings} busy={busy} run={run} reload={load} />

      <section className="grid gap-2 max-sm:grid-cols-1">
        <h2 className="text-lg font-semibold">{tr("einvoicing-send-heading")}</h2>
        <details className="text-sm text-muted-foreground">
          <summary className="cursor-pointer">{tr("einvoicing-correction-create")}</summary>
          <p className="mt-1">{tr("einvoicing-correction-guide")}</p>
        </details>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">{tr("einvoicing-channel")}<select className={selectStyle} value={channel} disabled={busy} onChange={e => { setChannel(e.target.value); setTracked(undefined); setResend(false); setCheck(null); setConfirmed(undefined); }}>
            {channels.map(item => <option key={item.name} value={item.name}>{item.name}{item.disabled && " · " + tr("postman-disabled")}</option>)}</select></label>
          <label className="grid gap-1 text-sm">{tr("einvoicing-record")}<Input inputMode="numeric" value={recordId} disabled={busy} onChange={e => { setRecordId(e.target.value); setResend(false); setCheck(null); setConfirmed(undefined); }} /></label>
          <Button variant="outline" disabled={busy || !channel} onClick={() => run(async () => { await checkDocument(); })}>{tr("einvoicing-check")}</Button>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy || selected?.disabled} checked={resend} onChange={e => setResend(e.target.checked)} />{tr("einvoicing-resend")}</label>
          <label className="flex items-center gap-2 text-sm" title={archiveEnabled ? "" : tr("legal-archive-disabled")}>
            <input type="checkbox" disabled={!archiveEnabled} checked={archive && archiveEnabled} onChange={e => setArchive(e.target.checked)} />{tr("einvoicing-archive")}</label>
          <Button disabled={busy || !channel || selected?.disabled || (!!check && (!canSend(check) || standaloneReviewToken(check, confirmed) === null))}
            onClick={() => run(sendDocument)}>{tr("einvoicing-send")}</Button>
        </div>
        {selected?.disabled && <FeedbackAlert>{tr("postman-disable-help")}</FeedbackAlert>}
        {!selected?.disabled && (check ? check.requires_provider_validation : receives) && <p className="text-sm text-muted-foreground">{tr("einvoicing-provider-check")}</p>}
        {check && <div className="grid gap-2 max-sm:grid-cols-1">
          {check.due_date && <p className="text-sm">{tr("einvoicing-due", { date: formatTemporal(check.due_date) })}</p>}
          {check.already_sent && <FeedbackAlert tone="warning">{tr("einvoicing-already-sent")}</FeedbackAlert>}
          <CheckFindings check={check} />
          {check.official_validation
            ? <OfficialReport report={check.official_validation} context="current" />
            : !hasFindings(check) && <p className="text-sm">{tr("einvoicing-no-issues")}</p>}
          {check.correction && <CorrectionReview correction={check.correction} confirmation={canSend(check) ? {
            checked: confirmed === check, disabled: busy, onChange: checked => setConfirmed(checked ? check : undefined),
          } : undefined} />}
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
          <DeliveryRecovery profile={profile} delivery={delivery} archiveEnabled={archiveEnabled} busy={busy} disabled={selected?.disabled !== false}
            run={work => run(async () => { await work(); setCheck(null); setConfirmed(undefined); await reloadDeliveries(); })} />
        </div>)}
      </section>}

      {selected && receives && <ReceivedInbox key={channel} profile={profile} channel={channel} disabled={selected.disabled} />}
    </div>}
  </PageLayout>;
}
