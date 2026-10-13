import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { moduleScope } from "@/lib/modules";
import { formatLocalDateTime, formatTemporal } from "@/lib/temporal";
import { ModuleNotice, moduleUnavailable } from "@/components/modules/ModuleNotice";
import { PageLayout } from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DeliveryStatus, Severity, type Channel, type Check, type Delivery, type Format, type Preset, type XmlMappingSummary } from "./api";

const selectStyle = "h-9 rounded-md border border-input bg-background px-2";
const emptyChannel = (profile_name: string): Channel => ({ profile_name, name: "", format: "", mapping: "", endpoint: "", headers: {} });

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
    const [presets, formats, mappings, channels] = await Promise.all([api.einvoicingPresets(), api.einvoicingFormats(), api.xmlMappings(profile), api.einvoicingChannels(profile)]);
    if (!alive.current) return;
    setPresets(presets); setFormats(formats); setMappings(mappings); setChannels(channels);
    setChannel(current => current || channels[0]?.name || "");
  }
  useEffect(() => { if (profile && !blocked) void run(load); }, [profile, blocked, modules.revision]);
  useEffect(() => { if (profile && !blocked && channel) void api.einvoicingDeliveries(profile, channel).then(value => { if (alive.current) setDeliveries(value); }).catch(() => {}); }, [profile, blocked, channel]);

  // A preset is a profile blueprint: tables, XML mapping, format and channel.
  async function applyPreset(preset: Preset) {
    const plan = await api.planProfileBlueprintImport({ target_profile_name: profile, blueprint_json: preset.blueprint_json });
    if (!plan?.can_import) throw new Error(tr("einvoicing-preset-blocked", { actions: JSON.stringify(plan?.actions ?? []) }));
    await api.importProfileBlueprint({ target_profile_name: profile, blueprint_json: preset.blueprint_json, expected_plan_sha256: plan.plan_sha256 });
    await load(); setMessage(tr("einvoicing-preset-applied", { name: preset.name }));
  }
  async function saveChannel() {
    if (!draft) return;
    await api.einvoicingPutChannel({ ...draft, profile_name: profile, headers: parseHeaders(headers) });
    setDraft(null); await load();
  }
  async function deleteChannel(name: string) {
    await api.einvoicingDeleteChannel(profile, name); await load();
  }
  const record = () => {
    const id = Number(recordId.trim());
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error(tr("einvoicing-record-invalid"));
    return id;
  };
  async function checkDocument() { setCheck(await api.einvoicingCheck(profile, channel, record())); }
  async function sendDocument() {
    const sent = await api.einvoicingSend(profile, channel, record(), resend, archive);
    if (sent.check) setCheck(sent.check);
    setDeliveries(await api.einvoicingDeliveries(profile, channel));
    const delivery = sent.delivery;
    if (!delivery) { setError(tr("einvoicing-blocked")); return; }
    if (delivery.status !== DeliveryStatus.Accepted) { setError(tr("einvoicing-not-accepted", { status: String(delivery.http_status), response: delivery.response })); return; }
    setMessage(sent.archive_id ? tr("einvoicing-sent-archived", { id: String(sent.archive_id) }) : tr("einvoicing-sent"));
    if (!sent.archive_id) toast.warning(tr("legal-archive-not-archived"), { description: tr("legal-archive-not-archived-hint") });
  }
  async function exportXml(mapping: string) {
    const xml = await api.xmlExport(profile, mapping, record());
    const path = await save({ defaultPath: `${mapping}-${recordId.trim()}.xml`, filters: [{ name: "XML", extensions: ["xml"] }] });
    if (path) { await writeTextFile(path, xml); toast.warning(tr("legal-archive-not-archived"), { description: tr("legal-archive-not-archived-hint") }); }
  }

  return <PageLayout>
    <PageHeader title={tr("einvoicing-title")} description={tr("einvoicing-description")} />
    {profile && <ModuleNotice state={modules} module="einvoicing" />}
    {!profile && <p>{tr("modules-choose-profile")}</p>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {message && <FeedbackAlert tone="success">{message}</FeedbackAlert>}
    {profile && !blocked && <div className="grid gap-6">
      <section className="grid gap-2">
        <h2 className="text-lg font-semibold">{tr("einvoicing-presets")}</h2>
        {presets.map(preset => <div key={preset.name} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
          <div className="min-w-0 flex-1"><p className="font-medium">{preset.name}</p><p className="text-sm text-muted-foreground">{preset.description}</p></div>
          <Button size="sm" disabled={busy} onClick={() => run(() => applyPreset(preset))}>{tr("einvoicing-preset-apply")}</Button>
        </div>)}
      </section>

      <section className="grid gap-2">
        <div className="flex items-center gap-3"><h2 className="text-lg font-semibold">{tr("einvoicing-channels")}</h2>
          <Button size="sm" variant="outline" onClick={() => { setDraft(emptyChannel(profile)); setHeaders(""); }}>{tr("einvoicing-channel-add")}</Button></div>
        {channels.map(item => <div key={item.name} className="flex flex-wrap items-center gap-3 rounded-md border p-3 text-sm">
          <span className="font-medium">{item.name}</span><span>{item.format}</span><span>{item.mapping}</span><span className="truncate text-muted-foreground">{item.endpoint}</span>
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => { setDraft(item); setHeaders(Object.keys(item.headers).map(name => `${name}: `).join("\n")); }}>{tr("einvoicing-channel-edit")}</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => deleteChannel(item.name))}>{tr("einvoicing-channel-delete")}</Button>
        </div>)}
        {draft && <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">{tr("einvoicing-channel-name")}<Input value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
          <label className="grid gap-1 text-sm">{tr("einvoicing-endpoint")}<Input value={draft.endpoint} onChange={e => setDraft({ ...draft, endpoint: e.target.value })} /></label>
          <label className="grid gap-1 text-sm">{tr("einvoicing-format")}<select className={selectStyle} value={draft.format} onChange={e => setDraft({ ...draft, format: e.target.value })}>
            <option value="">—</option>{formats.map(format => <option key={format.name} value={format.name}>{format.name}</option>)}</select></label>
          <label className="grid gap-1 text-sm">{tr("einvoicing-mapping")}<select className={selectStyle} value={draft.mapping} onChange={e => setDraft({ ...draft, mapping: e.target.value })}>
            <option value="">—</option>{mappings.map(mapping => <option key={mapping.name} value={mapping.name}>{mapping.name}</option>)}</select></label>
          <label className="grid gap-1 text-sm sm:col-span-2">{tr("einvoicing-headers")}<Textarea rows={3} value={headers} onChange={e => setHeaders(e.target.value)} /></label>
          <div className="flex gap-2 sm:col-span-2"><Button disabled={busy} onClick={() => run(saveChannel)}>{tr("einvoicing-channel-save")}</Button>
            <Button variant="outline" onClick={() => setDraft(null)}>{tr("einvoicing-channel-cancel")}</Button></div>
        </div>}
      </section>

      <section className="grid gap-2">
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
        {check && <div className="grid gap-2">
          {check.due_date && <p className="text-sm">{tr("einvoicing-due", { date: formatTemporal(check.due_date) })}</p>}
          {check.already_sent && <FeedbackAlert tone="warning">{tr("einvoicing-already-sent")}</FeedbackAlert>}
          {check.issues.map((issue, index) => <p key={index} className={issue.severity === Severity.Error ? "text-sm text-destructive" : "text-sm text-amber-600"}>
            {issue.path}: {issue.message}</p>)}
          {check.issues.length === 0 && <p className="text-sm">{tr("einvoicing-no-issues")}</p>}
          <pre className="max-h-80 overflow-auto rounded-md border bg-muted p-2 text-xs">{check.xml}</pre>
        </div>}
        {mappings.length > 0 && <div className="flex flex-wrap items-center gap-2 text-sm">{tr("einvoicing-export-xml")}
          {mappings.map(mapping => <Button key={mapping.name} size="sm" variant="outline" disabled={busy} onClick={() => run(() => exportXml(mapping.name))}>{mapping.name}</Button>)}</div>}
      </section>

      {channel && <section className="grid gap-2">
        <h2 className="text-lg font-semibold">{tr("einvoicing-deliveries")}</h2>
        {deliveries.length === 0 && <p className="text-sm text-muted-foreground">{tr("einvoicing-no-deliveries")}</p>}
        {deliveries.map(delivery => <div key={delivery.id} className="flex flex-wrap gap-3 rounded-md border p-2 text-sm">
          <span>{formatLocalDateTime(delivery.created_at)}</span><span>#{delivery.record_id}</span>
          <span className={delivery.status === DeliveryStatus.Accepted ? "" : "text-destructive"}>{tr(delivery.status === DeliveryStatus.Accepted ? "einvoicing-accepted" : delivery.status === DeliveryStatus.Rejected ? "einvoicing-rejected" : "einvoicing-failed")} {delivery.http_status || ""}</span>
          <span className="truncate text-muted-foreground">{delivery.response}</span>
        </div>)}
      </section>}
    </div>}
  </PageLayout>;
}
