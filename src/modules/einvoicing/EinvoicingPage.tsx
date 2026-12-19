import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { einvoicingApi } from "@/modules/einvoicing/api";
import { workspaceApi } from "@/workspace/api";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { invalidateModuleConfiguration, useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { moduleScope } from "@/modules/shared/modules";
import { formatLocalDateTime, formatTemporal } from "@/shared/temporal/temporal";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { PageLayout } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { DeliveryStatus, Protocol, protocolCredentials, Severity, type Channel, type Check, type Delivery, type Format, type Preset, type Provider, type ReceivedDocument, type XmlMappingSummary } from "./api";

const selectStyle = "h-9 rounded-md border border-input bg-background px-2 max-sm:w-full max-sm:min-w-0";
const emptyChannel = (profile_name: string): Channel =>
  ({ profile_name, name: "", format: "", mapping: "", endpoint: "", headers: {}, protocol: Protocol.SapiSk, credentials: {}, participant_id: "", inbound_mapping: "" });
const protocols = [[Protocol.SapiSk, "einvoicing-protocol-sapi-sk"], [Protocol.HttpPost, "einvoicing-protocol-http-post"]] as const;

export default function EinvoicingPage() {
  const profile = useWorkspace(s => s.selectedProfile); const auth = useAuth(); const connection = useConnection();
  return <EinvoicingScope key={JSON.stringify([profile, auth.serverId, auth.userId, auth.role, connection.endpoint])} profile={profile} />;
}

/** Header lines are `Name: value`; an empty value keeps the stored secret. */
function parseHeaders(text: string): Record<string, string> {
  return Object.fromEntries(text.split("\n").map(line => line.trim()).filter(Boolean).map(line => {
    const at = line.indexOf(":");
    return at < 0 ? [line, ""] : [line.slice(0, at).trim(), line.slice(at + 1).trim()];
  }));
}

function EinvoicingScope({ profile }: { profile: string }) {
  useTranslation();
  const modules = useModuleConfiguration(moduleScope(profile)); const blocked = moduleUnavailable(modules, "einvoicing");
  const archiveEnabled = !!modules.configuration?.effective_modules.includes("legal_archive");
  const [presets, setPresets] = useState<Preset[]>([]); const [formats, setFormats] = useState<Format[]>([]);
  const [mappings, setMappings] = useState<XmlMappingSummary[]>([]); const [channels, setChannels] = useState<Channel[]>([]);
  const [draft, setDraft] = useState<Channel | null>(null); const [headers, setHeaders] = useState("");
  const [providers, setProviders] = useState<Provider[]>([]); const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [received, setReceived] = useState<ReceivedDocument[]>([]); const [olderBefore, setOlderBefore] = useState(0); const [openedXml, setOpenedXml] = useState("");
  const [channel, setChannel] = useState(""); const [recordId, setRecordId] = useState("");
  const [check, setCheck] = useState<Check | null>(null); const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [archive, setArchive] = useState(false); const [resend, setResend] = useState(false);
  const [error, setError] = useState(""); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  async function run(work: () => Promise<void>) {
    setBusy(true); setError(""); setMessage("");
    try { await work(); } catch (cause) { if (alive.current) setError(translateError(cause)); }
    finally { if (alive.current) setBusy(false); }
  }
  async function load() {
    const [presets, formats, mappings, channels, providers] = await Promise.all([einvoicingApi.einvoicingPresets(), einvoicingApi.einvoicingFormats(), einvoicingApi.xmlMappings(profile), einvoicingApi.einvoicingChannels(profile), einvoicingApi.einvoicingProviders()]);
    if (!alive.current) return;
    setPresets(presets); setFormats(formats); setMappings(mappings); setChannels(channels); setProviders(providers);
    setChannel(current => current || channels[0]?.name || "");
  }
  useEffect(() => { if (profile && !blocked) void run(load); }, [profile, blocked, modules.revision]);
  useEffect(() => { if (profile && !blocked && channel) void einvoicingApi.einvoicingDeliveries(profile, channel).then(value => { if (alive.current) setDeliveries(value); }).catch(() => {}); }, [profile, blocked, channel]);
  const selected = channels.find(item => item.name === channel);
  const receives = selected?.protocol === Protocol.SapiSk;
  useEffect(() => {
    setReceived([]); setOlderBefore(0); setOpenedXml("");
    if (profile && !blocked && channel && receives) void einvoicingApi.einvoicingReceived(profile, channel).then(page => { if (alive.current) { setReceived(page.documents); setOlderBefore(page.next_before_id); } }).catch(() => {});
  }, [profile, blocked, channel, receives]);

  // A preset is a profile blueprint: tables, XML mapping, format and channel.
  async function applyPreset(preset: Preset) {
    const plan = await workspaceApi.planProfileBlueprintImport({ target_profile_name: profile, blueprint_json: preset.blueprint_json });
    if (!plan?.can_import) throw new Error(tr("einvoicing-preset-blocked", { actions: JSON.stringify(plan?.actions ?? []) }));
    await workspaceApi.importProfileBlueprint({ target_profile_name: profile, blueprint_json: preset.blueprint_json, expected_plan_sha256: plan.plan_sha256 });
    invalidateModuleConfiguration();
    await load(); setMessage(tr("einvoicing-preset-applied", { name: preset.name }));
  }
  function editChannel(item: Channel) {
    setDraft(item); setSecrets({}); setHeaders(Object.keys(item.headers).map(name => `${name}: `).join("\n"));
  }
  // A known access point fills the protocol and URL; its test service also
  // fills the public test credentials.
  function pickProvider(name: string) {
    const provider = providers.find(item => item.name === name);
    if (!draft || !provider) return;
    setDraft({ ...draft, protocol: provider.protocol, endpoint: provider.endpoint, participant_id: provider.test_participant_id || draft.participant_id });
    if (Object.keys(provider.test_credentials).length) setSecrets(provider.test_credentials);
  }
  async function saveChannel() {
    if (!draft) return;
    const credentials = Object.fromEntries((protocolCredentials[draft.protocol] ?? []).map(name => [name, secrets[name] ?? ""]));
    await einvoicingApi.einvoicingPutChannel({ ...draft, profile_name: profile, headers: parseHeaders(headers), credentials });
    setDraft(null); await load();
  }
  async function testChannel(name: string) {
    const test = await einvoicingApi.einvoicingTestChannel(profile, name);
    setMessage(tr(test.inbox_readable ? "einvoicing-test-inbox" : "einvoicing-test-ok", { seconds: String(test.token_seconds) }));
  }
  async function receiveDocuments() {
    const result = await einvoicingApi.einvoicingReceive(profile, channel, archive && archiveEnabled);
    const page = await einvoicingApi.einvoicingReceived(profile, channel);
    setReceived(page.documents); setOlderBefore(page.next_before_id);
    setMessage(tr("einvoicing-received-count", { count: String(result.documents.length) }));
    if (result.failures.length) setError(result.failures.map(failure => tr("einvoicing-receive-failed", { id: failure.provider_document_id, error: failure.error })).join("\n"));
  }
  async function loadOlderReceived() {
    const page = await einvoicingApi.einvoicingReceived(profile, channel, olderBefore);
    setReceived(current => [...current, ...page.documents]); setOlderBefore(page.next_before_id);
  }
  async function openReceived(id: number) { setOpenedXml(await einvoicingApi.einvoicingReceivedXml(profile, channel, id)); }
  async function deleteChannel(name: string) {
    await einvoicingApi.einvoicingDeleteChannel(profile, name); await load();
  }
  const record = () => {
    const id = Number(recordId.trim());
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error(tr("einvoicing-record-invalid"));
    return id;
  };
  async function checkDocument() { setCheck(await einvoicingApi.einvoicingCheck(profile, channel, record())); }
  async function sendDocument() {
    const sent = await einvoicingApi.einvoicingSend(profile, channel, record(), resend, archive);
    if (sent.check) setCheck(sent.check);
    setDeliveries(await einvoicingApi.einvoicingDeliveries(profile, channel));
    const delivery = sent.delivery;
    // Not sent: either the check found errors, or the record was already sent
    // and the check's already-sent warning says how to send it again.
    if (!delivery) { if (!sent.check?.can_send) setError(tr("einvoicing-blocked")); return; }
    if (delivery.status === DeliveryStatus.Unconfirmed) { setError(tr("einvoicing-unconfirmed-sent", { status: String(delivery.http_status), response: delivery.response })); return; }
    if (delivery.status !== DeliveryStatus.Accepted) { setError(tr("einvoicing-not-accepted", { status: String(delivery.http_status), response: delivery.response })); return; }
    setMessage(sent.archive_id ? tr("einvoicing-sent-archived", { id: String(sent.archive_id) }) : tr("einvoicing-sent"));
    if (!sent.archive_id) toast.warning(tr("legal-archive-not-archived"), { description: tr("legal-archive-not-archived-hint") });
  }
  async function exportXml(mapping: string) {
    const xml = await einvoicingApi.xmlExport(profile, mapping, record());
    const path = await save({ defaultPath: `${mapping}-${recordId.trim()}.xml`, filters: [{ name: "XML", extensions: ["xml"] }] });
    if (path) { await writeTextFile(path, xml); toast.warning(tr("legal-archive-not-archived"), { description: tr("legal-archive-not-archived-hint") }); }
  }

  return <PageLayout>
    <PageHeader title={tr("einvoicing-title")} hint="einvoicing-description" />
    {profile && <ModuleNotice state={modules} module="einvoicing" />}
    {!profile && <p>{tr("modules-choose-profile")}</p>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {message && <FeedbackAlert tone="success">{message}</FeedbackAlert>}
    {profile && !blocked && <div className="grid gap-6 max-sm:grid-cols-1">
      <section className="grid gap-2 max-sm:grid-cols-1">
        <h2 className="text-lg font-semibold">{tr("einvoicing-presets")}</h2>
        {presets.map(preset => <div key={preset.name} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
          <div className="min-w-0 flex-1"><p className="font-medium">{preset.name}</p><p className="text-sm text-muted-foreground">{preset.description}</p></div>
          <Button size="sm" disabled={busy} onClick={() => run(() => applyPreset(preset))}>{tr("einvoicing-preset-apply")}</Button>
        </div>)}
      </section>

      <section className="grid gap-2 max-sm:grid-cols-1">
        <div className="flex items-center gap-3 max-sm:flex-wrap"><h2 className="text-lg font-semibold">{tr("einvoicing-channels")}</h2>
          <Button size="sm" variant="outline" onClick={() => editChannel(emptyChannel(profile))}>{tr("einvoicing-channel-add")}</Button></div>
        {channels.map(item => <div key={item.name} className="flex flex-wrap items-center gap-3 rounded-md border p-3 text-sm">
          <span className="font-medium">{item.name}</span><span>{item.format}</span><span>{item.mapping}</span><span className="truncate text-muted-foreground max-sm:basis-full">{item.endpoint}</span>
          {item.protocol === Protocol.SapiSk && <Button size="sm" variant="outline" className="ml-auto" disabled={busy} onClick={() => run(() => testChannel(item.name))}>{tr("einvoicing-test")}</Button>}
          <Button size="sm" variant="outline" className={item.protocol === Protocol.SapiSk ? "" : "ml-auto"} onClick={() => editChannel(item)}>{tr("einvoicing-channel-edit")}</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => deleteChannel(item.name))}>{tr("einvoicing-channel-delete")}</Button>
        </div>)}
        {draft && <div className="grid gap-2 rounded-md border p-3 max-sm:grid-cols-1 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">{tr("einvoicing-channel-name")}<Input value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
          <label className="grid gap-1 text-sm">{tr("einvoicing-provider")}<select className={selectStyle} value={providers.find(item => item.endpoint === draft.endpoint)?.name ?? ""} onChange={e => pickProvider(e.target.value)}>
            <option value="">{tr("einvoicing-provider-custom")}</option>{providers.map(provider => <option key={provider.name} value={provider.name}>{provider.name}</option>)}</select>
            {(() => { const provider = providers.find(item => item.endpoint === draft.endpoint); return provider && <span className="text-xs text-muted-foreground">{provider.description} <a className="underline" href={provider.documentation_url} target="_blank" rel="noreferrer">{tr("einvoicing-provider-docs")}</a></span>; })()}</label>
          <label className="grid gap-1 text-sm">{tr("einvoicing-protocol")}<select className={selectStyle} value={draft.protocol} onChange={e => setDraft({ ...draft, protocol: Number(e.target.value), inbound_mapping: "" })}>
            {protocols.map(([value, label]) => <option key={value} value={value}>{tr(label)}</option>)}</select></label>
          <label className="grid gap-1 text-sm">{tr("einvoicing-endpoint")}<Input value={draft.endpoint} onChange={e => setDraft({ ...draft, endpoint: e.target.value })} /></label>
          {(protocolCredentials[draft.protocol] ?? []).map(name => <label key={name} className="grid gap-1 text-sm">{name}
            <Input type={name.includes("secret") ? "password" : "text"} autoComplete="off" placeholder={name in draft.credentials ? tr("einvoicing-credential-keep") : ""}
              value={secrets[name] ?? ""} onChange={e => setSecrets({ ...secrets, [name]: e.target.value })} /></label>)}
          {draft.protocol === Protocol.SapiSk && <>
            <label className="grid gap-1 text-sm">{tr("einvoicing-participant")}<Input value={draft.participant_id} onChange={e => setDraft({ ...draft, participant_id: e.target.value })} /></label>
            <label className="grid gap-1 text-sm">{tr("einvoicing-inbound-mapping")}<select className={selectStyle} value={draft.inbound_mapping} onChange={e => setDraft({ ...draft, inbound_mapping: e.target.value })}>
              <option value="">{tr("einvoicing-inbound-none")}</option>{mappings.map(mapping => <option key={mapping.name} value={mapping.name}>{mapping.name}</option>)}</select></label>
          </>}
          <label className="grid gap-1 text-sm">{tr("einvoicing-format")}<select className={selectStyle} value={draft.format} onChange={e => setDraft({ ...draft, format: e.target.value })}>
            <option value="">—</option>{formats.map(format => <option key={format.name} value={format.name}>{format.name}</option>)}</select></label>
          <label className="grid gap-1 text-sm">{tr("einvoicing-mapping")}<select className={selectStyle} value={draft.mapping} onChange={e => setDraft({ ...draft, mapping: e.target.value })}>
            <option value="">—</option>{mappings.map(mapping => <option key={mapping.name} value={mapping.name}>{mapping.name}</option>)}</select></label>
          <label className="grid gap-1 text-sm sm:col-span-2">{tr("einvoicing-headers")}<Textarea rows={3} value={headers} onChange={e => setHeaders(e.target.value)} /></label>
          <div className="flex gap-2 sm:col-span-2"><Button disabled={busy} onClick={() => run(saveChannel)}>{tr("einvoicing-channel-save")}</Button>
            <Button variant="outline" onClick={() => setDraft(null)}>{tr("einvoicing-channel-cancel")}</Button></div>
        </div>}
      </section>

      <section className="grid gap-2 max-sm:grid-cols-1">
        <h2 className="text-lg font-semibold">{tr("einvoicing-send-heading")}</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">{tr("einvoicing-channel")}<select className={selectStyle} value={channel} onChange={e => { setChannel(e.target.value); setCheck(null); }}>
            {channels.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}</select></label>
          <label className="grid gap-1 text-sm">{tr("einvoicing-record")}<Input inputMode="numeric" value={recordId} onChange={e => { setRecordId(e.target.value); setCheck(null); }} /></label>
          <Button variant="outline" disabled={busy || !channel} onClick={() => run(checkDocument)}>{tr("einvoicing-check")}</Button>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={resend} onChange={e => setResend(e.target.checked)} />{tr("einvoicing-resend")}</label>
          <label className="flex items-center gap-2 text-sm" title={archiveEnabled ? "" : tr("legal-archive-disabled")}>
            <input type="checkbox" disabled={!archiveEnabled} checked={archive && archiveEnabled} onChange={e => setArchive(e.target.checked)} />{tr("einvoicing-archive")}</label>
          <Button disabled={busy || !channel || (!!check && !check.can_send)} onClick={() => run(sendDocument)}>{tr("einvoicing-send")}</Button>
        </div>
        {check && <div className="grid gap-2 max-sm:grid-cols-1">
          {check.due_date && <p className="text-sm">{tr("einvoicing-due", { date: formatTemporal(check.due_date) })}</p>}
          {check.already_sent && <FeedbackAlert tone="warning">{tr("einvoicing-already-sent")}</FeedbackAlert>}
          {check.issues.map((issue, index) => <p key={index} className={issue.severity === Severity.Error ? "text-sm text-destructive-text" : "text-sm text-warning-text"}>
            {issue.path}: {issue.message}</p>)}
          {check.issues.length === 0 && <p className="text-sm">{tr("einvoicing-no-issues")}</p>}
          <pre className="max-h-80 overflow-auto rounded-md border bg-muted p-2 text-xs">{check.xml}</pre>
        </div>}
        {mappings.length > 0 && <div className="flex flex-wrap items-center gap-2 text-sm">{tr("einvoicing-export-xml")}
          {mappings.map(mapping => <Button key={mapping.name} size="sm" variant="outline" disabled={busy} onClick={() => run(() => exportXml(mapping.name))}>{mapping.name}</Button>)}</div>}
      </section>

      {channel && <section className="grid gap-2 max-sm:grid-cols-1">
        <h2 className="text-lg font-semibold">{tr("einvoicing-deliveries")}</h2>
        {deliveries.length === 0 && <p className="text-sm text-muted-foreground">{tr("einvoicing-no-deliveries")}</p>}
        {deliveries.map(delivery => <div key={delivery.id} className="flex flex-wrap gap-3 rounded-md border p-2 text-sm">
          <span>{formatLocalDateTime(delivery.created_at)}</span><span>#{delivery.record_id}</span>
          {delivery.document_revision && <Link className="underline" to={`/documents?${new URLSearchParams({
            profile: delivery.document_revision.profile_name, document: delivery.document_revision.document_id,
            revision: String(delivery.document_revision.expected_version_number),
          })}`}>{tr("documents-invoice-xml")} #{delivery.document_revision.document_id}</Link>}
          <span className={delivery.status === DeliveryStatus.Accepted ? "" : "text-destructive-text"}>{tr(delivery.status === DeliveryStatus.Accepted ? "einvoicing-accepted" : delivery.status === DeliveryStatus.Rejected ? "einvoicing-rejected" : delivery.status === DeliveryStatus.Pending ? "einvoicing-pending" : delivery.status === DeliveryStatus.Unconfirmed ? "einvoicing-unconfirmed" : "einvoicing-failed")} {delivery.http_status || ""}</span>
          {delivery.provider_document_id && <span>{delivery.provider_document_id}</span>}
          <span className="truncate text-muted-foreground max-sm:basis-full">{delivery.response}</span>
        </div>)}
      </section>}

      {channel && receives && <section className="grid gap-2 max-sm:grid-cols-1">
        <div className="flex flex-wrap items-center gap-3"><h2 className="text-lg font-semibold">{tr("einvoicing-received")}</h2>
          <Button size="sm" disabled={busy} onClick={() => run(receiveDocuments)}>{tr("einvoicing-receive")}</Button></div>
        {received.length === 0 && <p className="text-sm text-muted-foreground">{tr("einvoicing-no-received")}</p>}
        {received.map(document => <button key={document.id} type="button" className="flex flex-wrap gap-3 rounded-md border p-2 text-left text-sm hover:bg-muted" onClick={() => run(() => openReceived(document.id))}>
          <span>{formatLocalDateTime(document.received_at)}</span><span className="font-medium">{document.document_id}</span><span>{document.sender_participant_id}</span>
          {document.record_id != null && <span>#{document.record_id}</span>}
          {document.import_error && <span className="text-warning-text">{tr("einvoicing-import-error", { error: document.import_error })}</span>}
          {document.problem_count > 0 && <span className="text-warning-text">{tr("einvoicing-import-problems", { count: document.problem_count })}</span>}
          {!document.settled && <span className="text-warning-text">{tr("einvoicing-unsettled")}</span>}
        </button>)}
        {olderBefore > 0 && <Button size="sm" variant="outline" className="justify-self-start" disabled={busy} onClick={() => run(loadOlderReceived)}>{tr("gui-load-more")}</Button>}
        {openedXml && <pre className="max-h-80 overflow-auto rounded-md border bg-muted p-2 text-xs">{openedXml}</pre>}
      </section>}
    </div>}
  </PageLayout>;
}
