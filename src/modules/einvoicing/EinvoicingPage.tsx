import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { einvoicingApi } from "@/modules/einvoicing/api";
import { documentsApi } from "@/documents/api";
import { presetBlueprint, presetRenderer } from "./presets";
import { workspaceApi } from "@/workspace/api";
import { useAuth } from "@/auth/store";
import { canManage, permitsTable, STRUCT_VALIDATION } from "@/auth/authz";
import { currentGeneration, isCurrentGeneration } from "@/connection_management/context";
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
import { requestConfirm } from "@/shared/utils/confirmService";
import { submissionSummary, withSendLock } from "./manualSend";
import { DeliveryStatus, Protocol, type Channel, type Check, type Delivery, type Format, type Preset, type Provider, type XmlMappingSummary } from "./api";
import { CheckFindings } from "./CheckFindings";
import { ReceivedInbox } from "./ReceivedInbox";
import { CorrectionReview } from "./CorrectionReview";
import { standaloneReviewToken } from "./correction";
import { OfficialReport } from "./local_validation/OfficialReport";
import { cn } from "@/shared/utils/utils";
import { hasFindings, permitsXml } from "./validation";
import { archivePending, statusLabel } from "./delivery";
import { deliveryTarget } from "./sending";
import { DeliveryRecovery } from "./DeliveryRecovery";
import { ChannelSettings } from "./postman/ChannelSettings";
import { DeliveryTrackingPanel, submissionMessage } from "./postman/DeliveryTracking";
import { isPostman } from "./postman/model";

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
  const permissions = useAuth(state => state.permissions);
  const archiveEnabled = !!modules.configuration?.effective_modules.includes("legal_archive")
    && permitsTable(permissions, profile, "legal_archive", "insert");
  const [presets, setPresets] = useState<Preset[]>([]); const [formats, setFormats] = useState<Format[]>([]);
  const [mappings, setMappings] = useState<XmlMappingSummary[]>([]); const [channels, setChannels] = useState<Channel[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [tracked, setTracked] = useState(target.delivery);
  const [channel, setChannel] = useState(target.channel); const [recordId, setRecordId] = useState("");
  const [check, setCheck] = useState<Check | null>(null); const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const updateTracking = useCallback((next: Delivery) => setDeliveries(items => items.map(item =>
    item.id === next.id && item.channel === next.channel ? { ...item, tracking: next.tracking, status: next.status, can_reconcile: next.can_reconcile,
      reconciliation: next.reconciliation } : item)), []);
  const [confirmed, setConfirmed] = useState<Check>();
  const [archive, setArchive] = useState(false); const [resend, setResend] = useState(false);
  const [error, setError] = useState(""); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const sendLock = useRef(false);
  const [submitted, setSubmitted] = useState(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  async function run(work: () => Promise<unknown>) {
    setBusy(true); setError(""); setMessage("");
    try { await work(); } catch (cause) { if (alive.current) setError(translateError(cause)); }
    finally { if (alive.current) setBusy(false); }
  }
  function clearReview() {
    setCheck(null);
    setConfirmed(undefined);
    setSubmitted(false);
    setResend(false);
  }
  async function load(preferredChannel?: string, current?: () => boolean) {
    const [presets, formats, mappings, channels, providers] = await Promise.all([einvoicingApi.einvoicingPresets(), einvoicingApi.einvoicingFormats(), einvoicingApi.xmlMappings(profile), einvoicingApi.einvoicingChannels(profile), einvoicingApi.einvoicingProviders()]);
    if (!alive.current || (current && !current())) return;
    clearReview();
    setPresets(presets); setFormats(formats); setMappings(mappings); setChannels(channels); setProviders(providers);
    setTracked(target.delivery);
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
  const showTarget = useCallback((row: HTMLDivElement | null) => row?.scrollIntoView({ block: "center" }), []);
  const selected = channels.find(item => item.name === channel);
  const receives = !!selected && isPostman(selected.protocol);
  const canSend = (result: Check) => selected?.disabled === false && result.can_send && permitsXml(result);

  // A preset is a profile blueprint: tables, XML mapping, format and channel.
  async function applyPreset(preset: Preset) {
    const generation = currentGeneration();
    const blueprint_json = await presetBlueprint(preset, async () => {
      const status = await documentsApi.getTypstStatus();
      if (!status.available) throw new Error(tr("invoice-typst-unavailable", { error: status.error }));
      if (!status.version.trim()) throw new Error(tr("invoice-template-compiler-version-missing"));
      return status.version.trim();
    });
    if (!alive.current || !isCurrentGeneration(generation)) return;
    const plan = await workspaceApi.planProfileBlueprintImport({ target_profile_name: profile, blueprint_json });
    if (!plan?.can_import) throw new Error(tr("einvoicing-preset-blocked", { actions: JSON.stringify(plan?.actions ?? []) }));
    if (!alive.current || !isCurrentGeneration(generation)) return;
    await workspaceApi.importProfileBlueprint({ target_profile_name: profile, blueprint_json, expected_plan_sha256: plan.plan_sha256 });
    invalidateModuleConfiguration();
    await load(); setMessage(tr("einvoicing-preset-applied", { name: preset.name }));
  }
  const record = () => {
    const id = Number(recordId.trim());
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error(tr("einvoicing-record-invalid"));
    return id;
  };
  async function checkDocument() {
    clearReview();
    const result = await einvoicingApi.einvoicingCheck(profile, channel, record());
    setCheck(result);
    return result;
  }
  async function reloadDeliveries() {
    setDeliveries(await einvoicingApi.einvoicingDeliveries(profile, channel));
  }
  async function sendDocument() {
    if (busy || submitted || !selected) return;
    const generation = currentGeneration();
    const reviewed = check ?? await checkDocument();
    const token = standaloneReviewToken(reviewed, confirmed);
    if (!alive.current || !canSend(reviewed) || token === null || (reviewed.already_sent && !resend)) return;
    const summary = submissionSummary(reviewed.xml, selected.protocol === Protocol.HttpPost ? selected.endpoint : undefined);
    if (!summary.recipient) throw new Error(tr("documents-xml-missing-recipient"));
    const approved = await requestConfirm({
      title: tr("documents-xml-confirm"),
      children: <div className="grid gap-1 break-words text-sm">
        <p>{tr("analytics-profile")} · <bdi>{profile}</bdi></p>
        <p>{tr("documents-invoice-xml")} · <bdi>{summary.number || "#" + recordId.trim()}</bdi></p>
        <p>{tr("documents-xml-recipient")} · <bdi>{summary.recipient}</bdi></p>
        <p>{tr("einvoicing-channel")} · <bdi>{channel}</bdi></p>
        {resend && <p className="text-warning-text">{tr("einvoicing-already-sent")}</p>}
      </div>,
      confirmLabel: tr(resend ? "einvoicing-resend" : "einvoicing-send"),
    });
    if (!approved || !alive.current) return;
    if (!isCurrentGeneration(generation)) throw new Error(tr("documents-xml-interrupted"));
    // Ordinary standalone records are live. Corrections already carry a server-verified review token.
    if (!token) {
      const current = await einvoicingApi.einvoicingCheck(profile, channel, record());
      if (!alive.current || !isCurrentGeneration(generation)) return;
      if (!canSend(current) || current.xml !== reviewed.xml || current.already_sent !== resend
        || current.requires_provider_validation !== reviewed.requires_provider_validation || current.correction) {
        clearReview();
        setCheck(current);
        throw new Error(tr("documents-xml-interrupted"));
      }
    }
    setConfirmed(undefined);
    setSubmitted(true);
    setResend(false);
    const sent = await einvoicingApi.einvoicingSend(profile, channel, record(), resend, archiveEnabled && archive, token)
      .catch(async cause => {
        if (alive.current) await reloadDeliveries().catch(() => {});
        throw new Error(translateError(cause) + " " + tr("documents-xml-verify"));
      });
    if (!alive.current) return;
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
      <section className="grid gap-2 max-sm:grid-cols-1">
        <h2 className="text-lg font-semibold">{tr("einvoicing-presets")}</h2>
        {presets.map(preset => <div key={preset.name} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
          <div className="min-w-0 flex-1">
            <p className="font-medium">{presetRenderer(preset.name) === "typst" ? "eFaktúra · Typst (PDF)"
              : presetRenderer(preset.name) === "text" ? "eFaktúra · Text (TXT)" : preset.name}</p>
            <p className="text-sm text-muted-foreground">{presetRenderer(preset.name) ? tr("einvoicing-preset-sk") : preset.description}</p>
          </div>
          <Button size="sm" disabled={busy} onClick={() => run(() => applyPreset(preset))}>{tr("einvoicing-preset-apply")}</Button>
        </div>)}
      </section>

      <ChannelSettings profile={profile} channels={channels} providers={providers} formats={formats}
        mappings={mappings} busy={busy} run={run} reload={load} />

      <section className="grid gap-2 max-sm:grid-cols-1">
        <h2 className="text-lg font-semibold">{tr("einvoicing-send-heading")}</h2>
        <details className="text-sm text-muted-foreground">
          <summary className="cursor-pointer">{tr("einvoicing-correction-create")}</summary>
          <p className="mt-1">{tr("einvoicing-correction-guide")}</p>
        </details>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">{tr("einvoicing-channel")}<select className={selectStyle} value={channel} disabled={busy} onChange={e => { setChannel(e.target.value); setTracked(undefined); clearReview(); }}>
            {channels.map(item => <option key={item.name} value={item.name}>{item.name}{item.disabled && " · " + tr("postman-disabled")}</option>)}</select></label>
          <label className="grid gap-1 text-sm">{tr("einvoicing-record")}<Input inputMode="numeric" value={recordId} disabled={busy} onChange={e => { setRecordId(e.target.value); clearReview(); }} /></label>
          <Button variant="outline" disabled={busy || !channel} onClick={() => run(async () => { await checkDocument(); })}>{tr("einvoicing-check")}</Button>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy || submitted || !check?.already_sent || !canSend(check)} checked={resend} onChange={e => setResend(e.target.checked)} />{tr("einvoicing-resend")}</label>
          <label className="flex items-center gap-2 text-sm" title={archiveEnabled ? "" : tr("legal-archive-disabled")}>
            <input type="checkbox" disabled={busy || !archiveEnabled} checked={archive && archiveEnabled} onChange={e => setArchive(e.target.checked)} />{tr("einvoicing-archive")}</label>
          <Button disabled={busy || submitted || !channel || selected?.disabled || (!!check && (!canSend(check)
            || (check.already_sent && !resend) || standaloneReviewToken(check, confirmed) === null))}
            onClick={() => void withSendLock(sendLock, () => run(sendDocument))}>{tr(resend ? "einvoicing-resend" : "einvoicing-send")}</Button>
        </div>
        {selected?.disabled && <FeedbackAlert>{tr("postman-disable-help")}</FeedbackAlert>}
        {!selected?.disabled && (check ? check.requires_provider_validation : receives) && <p className="text-sm text-muted-foreground">{tr("einvoicing-provider-check")}</p>}
        {check && <div className="grid gap-2 max-sm:grid-cols-1">
          {check.due_date && !check.already_sent && <p className="text-sm">{tr("einvoicing-due", { date: formatTemporal(check.due_date) })}</p>}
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
          <DeliveryRecovery profile={profile} delivery={delivery} archiveEnabled={archiveEnabled} busy={busy} disabled={selected?.disabled !== false}
            run={work => run(async () => {
              // A refused decision may still have stored a newer provider report.
              try { await work(); } catch (cause) { await reloadDeliveries().catch(() => {}); throw cause; }
              clearReview(); await reloadDeliveries();
            })} />
        </div>)}
      </section>}

      {selected && receives && <ReceivedInbox key={channel} profile={profile} channel={channel} disabled={selected.disabled} />}
    </div>}
  </PageLayout>;
}
