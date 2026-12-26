import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { einvoicingApi } from "@/modules/einvoicing/api";
import { workspaceApi } from "@/workspace/api";
import { useAuth } from "@/auth/store";
import { canManage, STRUCT_VALIDATION } from "@/auth/authz";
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
import { DeliveryStatus, DraftKind, Protocol, RowFreezeState, type Channel, type Check, type Delivery, type Format, type Preset, type Provider, type XmlMappingSummary } from "./api";
import { CheckFindings } from "./CheckFindings";
import { OutdatedDialog } from "./outdated/OutdatedDialog";
import { recordName, SourceChanges } from "./outdated/SourceChanges";
import { ReceivedInbox } from "./ReceivedInbox";
import { OfficialReport } from "./local_validation/OfficialReport";
import { checkActions, hasFindings } from "./validation";
import { recordsApi } from "@/records/api";
import { attachDocument, attachmentLimitMiB, sharedAttachmentTarget } from "./attachments";
import { onRecordChanges } from "@/records/useRecordSync";
import { affectsRecord } from "@/records/lib/recordRefresh";
import { archivePending, statusLabel } from "./delivery";
import { RecordDelivery, deliveryInfo } from "@/records/lib/lifecycle";
import { transferState } from "./postman/model";
import { DeliveryRecovery } from "./DeliveryRecovery";
import { ChannelSettings } from "./postman/ChannelSettings";
import { DeliveryTrackingPanel, submissionMessage } from "./postman/DeliveryTracking";

const selectStyle = "h-9 rounded-md border border-input bg-background px-2 max-sm:w-full max-sm:min-w-0";

function DeliveryResult({ delivery }: { delivery: Delivery }) {
  const state = transferState(delivery);
  const info = deliveryInfo(state, false);
  const label = state === RecordDelivery.Unknown || delivery.status === DeliveryStatus.Pending
    ? statusLabel(delivery.status) : info?.label;
  return <div className={info?.tone === "warning" ? "text-warning-text" : ""}>
    {label && tr(label)} {delivery.http_status || ""}
    {info?.notice && (delivery.status === DeliveryStatus.Accepted || delivery.status === DeliveryStatus.Tested) &&
      <p>{tr(info.notice)}</p>}
  </div>;
}

export default function EinvoicingPage() {
  const profile = "global"; const auth = useAuth(); const connection = useConnection();
  return <EinvoicingScope key={JSON.stringify([profile, auth.serverId, auth.userId, auth.role, connection.endpoint])} profile={profile} />;
}

function EinvoicingScope({ profile }: { profile: string }) {
  useTranslation();
  const modules = useModuleConfiguration(moduleScope(profile)); const blocked = moduleUnavailable(modules, "einvoicing");
  const permissions = useAuth(state => state.permissions);
  const [presets, setPresets] = useState<Preset[]>([]); const [formats, setFormats] = useState<Format[]>([]);
  const [mappings, setMappings] = useState<XmlMappingSummary[]>([]); const [channels, setChannels] = useState<Channel[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [submitted, setSubmitted] = useState<string>();
  const [tracked, setTracked] = useState<string>();
  const [channel, setChannel] = useState(""); const [recordId, setRecordId] = useState("");
  const [confirmOutdated, setConfirmOutdated] = useState(false);
  const [check, setCheck] = useState<Check | null>(null); const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [error, setError] = useState(""); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const draftKeys = useRef(new Map<string, string>());
  const creatingDraft = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  async function run(work: () => Promise<unknown>) {
    setBusy(true); setError(""); setMessage(""); setSubmitted(undefined);
    try { await work(); } catch (cause) { if (alive.current) setError(translateError(cause)); }
    finally { if (alive.current) setBusy(false); }
  }
  async function createDraft(delivery: Delivery, kind: DraftKind) {
    if (creatingDraft.current || !sourceTable) return;
    creatingDraft.current = true;
    try {
      const key = JSON.stringify([delivery.id, kind]);
      const operation = draftKeys.current.get(key) ?? crypto.randomUUID();
      draftKeys.current.set(key, operation);
      const draft = await einvoicingApi.createDraft(profile, delivery.id, kind, operation);
      if (!alive.current) return;
      if (!useWorkspace.getState().openExactRecord(profile, sourceTable, draft.record_id)) {
        throw new Error(tr("msg-cannot-open-the-selected-record"));
      }
      draftKeys.current.delete(key);
      navigate("/record?view=form");
    } finally { creatingDraft.current = false; }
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
  useEffect(() => {
    if (!blocked) void run(load);
    else void run(async () => {
      const available = await einvoicingApi.einvoicingPresets();
      if (alive.current) setPresets(available);
    });
  }, [profile, blocked, modules.revision]);
  const selected = channels.find(item => item.name === channel);
  const sourceTable = mappings.find(item => item.name === selected?.mapping)?.table_name;
  const [files, setFiles] = useState<{ channel: Channel; target: ReturnType<typeof sharedAttachmentTarget> }>();
  useEffect(() => {
    setFiles(undefined);
    if (!selected || !sourceTable || blocked) return;
    let active = true;
    const names = [selected.mapping, ...selected.layouts.map(layout => layout.mapping)];
    void Promise.all(names.map(name => einvoicingApi.xmlMapping(profile, name))).then(details => {
      if (active && details.every((mapping, index) => mapping.profile_name === profile
        && mapping.name === names[index] && mapping.table_name === sourceTable)) {
        setFiles({ channel: selected, target: sharedAttachmentTarget(details) });
      }
    }).catch(() => { /* Mapping details are optional for users who can only check or send. */ });
    return () => { active = false; };
  }, [profile, selected, sourceTable, blocked]);
  const attachment = files && files.channel === selected ? files.target : undefined;
  const picker = useRef<HTMLInputElement>(null);
  const deliveryRead = useRef(0);
  const reloadDeliveries = useCallback(async () => {
    const read = ++deliveryRead.current;
    try {
      const next = await einvoicingApi.einvoicingDeliveries(profile, channel);
      if (read === deliveryRead.current) setDeliveries(next);
    } catch (cause) {
      if (read === deliveryRead.current) setError(translateError(cause));
    }
  }, [profile, channel]);
  useEffect(() => {
    setDeliveries([]);
    if (profile && !blocked && channel) void reloadDeliveries();
    return () => { deliveryRead.current++; };
  }, [profile, blocked, channel, reloadDeliveries]);
  useEffect(() => {
    if (!profile || blocked || !channel) return;
    return onRecordChanges((_activeProfile, rows) => {
      if (!rows || (sourceTable && rows.has(sourceTable) && (!deliveries.length ||
        deliveries.some(item => affectsRecord(rows, sourceTable, item.record_id))))) {
        void reloadDeliveries();
      }
      return false;
    });
  }, [profile, blocked, channel, sourceTable, deliveries, reloadDeliveries]);
  useEffect(() => {
    if (check?.delivery_state !== RecordDelivery.Waiting) return;
    const latest = deliveries.find(item => item.record_id === recordId.trim() && !item.retried);
    if (latest && latest.status !== DeliveryStatus.Submitted && latest.status !== DeliveryStatus.Pending) setCheck(null);
  }, [check, deliveries, recordId]);
  const checkedDelivery = check && deliveryInfo(check.delivery_state, check.freeze_state === RowFreezeState.Frozen);
  const handedOver = deliveries.find(item => item.id === submitted);
  const { canSend, showProviderCheck, editableDraft } = checkActions(check, selected?.disabled === false);

  // A preset is a profile blueprint: tables, XML mapping, format and channel.
  async function applyPreset(preset: Preset) {
    const plan = await workspaceApi.planProfileBlueprintImport({ target_profile_name: profile, blueprint_json: preset.blueprint_json });
    if (!plan?.can_import) throw new Error(tr("einvoicing-preset-blocked", { actions: JSON.stringify(plan?.actions ?? []) }));
    await workspaceApi.importProfileBlueprint({ target_profile_name: profile, blueprint_json: preset.blueprint_json, expected_plan_sha256: plan.plan_sha256 });
    invalidateModuleConfiguration();
    if (!blocked) await load();
    setMessage(tr("einvoicing-preset-applied", { name: preset.name }));
  }
  const record = () => {
    const id = Number(recordId.trim());
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error(tr("einvoicing-record-invalid"));
    return id;
  };
  async function attach(input: HTMLInputElement, file: File) {
    if (!attachment || busy || (check && check.freeze_state !== RowFreezeState.Open)) return;
    const result = await attachDocument(attachment, record(), file, () => alive.current && picker.current === input,
      (table, data) => {
        setCheck(null);
        return recordsApi.createRecord(profile, table, data);
      });
    if (result === "postman-attachment-added") {
      useWorkspace.getState().bumpRecordDataRevision();
      setMessage(tr(result, { name: file.name }));
    } else if (result) {
      setError(tr(result, { limit: attachmentLimitMiB }));
    }
  }
  async function checkDocument() {
    setCheck(null);
    const result = await einvoicingApi.einvoicingCheck(profile, channel, record());
    setCheck(result);
  }
  async function sendDocument() {
    if (!check || !canSend) return;
    const sent = await einvoicingApi.einvoicingSend(profile, channel, record(), check.xml_sha256, check.source_changes_sha256);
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
  async function exportXml(mapping: string, checkedXml?: string) {
    const xml = checkedXml ?? await einvoicingApi.xmlExport(profile, mapping, record());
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
    <ModuleNotice state={modules} module="einvoicing" />
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {message && <FeedbackAlert tone="success">{message}</FeedbackAlert>}
    {handedOver?.status === DeliveryStatus.Submitted && <FeedbackAlert>{tr("einvoicing-submitted")}</FeedbackAlert>}
    <div className="grid gap-6 max-sm:grid-cols-1">
      <section className="grid gap-2 max-sm:grid-cols-1">
        <h2 className="text-lg font-semibold">{tr("einvoicing-presets")}</h2>
        {presets.map(preset => <div key={preset.name} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
          <div className="min-w-0 flex-1"><p className="font-medium">{preset.name}</p><p className="text-sm text-muted-foreground">{preset.description}</p></div>
          <Button size="sm" disabled={busy} onClick={() => run(() => applyPreset(preset))}>{tr("einvoicing-preset-apply")}</Button>
        </div>)}
      </section>

    </div>
    {!blocked && <div className="grid gap-6 max-sm:grid-cols-1">
      <ChannelSettings profile={profile} channels={channels} providers={providers} formats={formats}
        mappings={mappings} busy={busy} run={run} reload={load} />

      <section className="grid gap-2 max-sm:grid-cols-1">
        <h2 className="text-lg font-semibold">{tr("einvoicing-send-heading")}</h2>
        <p className="text-sm text-muted-foreground">{tr("einvoicing-correct-invoice")}</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">{tr("einvoicing-channel")}<select className={selectStyle} value={channel} disabled={busy} onChange={e => { setChannel(e.target.value); setTracked(undefined); setCheck(null); }}>
            {channels.map(item => <option key={item.name} value={item.name}>{item.name}{item.disabled && " · " + tr("postman-disabled")}</option>)}</select></label>
          <label className="grid gap-1 text-sm">{tr("einvoicing-record")}<Input inputMode="numeric" value={recordId} disabled={busy} onChange={e => { setRecordId(e.target.value); setCheck(null); }} /></label>
          {attachment && <>
            <input ref={picker} type="file" hidden
              key={JSON.stringify([channel, selected?.mapping, sourceTable, recordId, modules.revision])}
              onChange={event => {
                const input = event.currentTarget;
                const file = input.files?.[0];
                input.value = "";
                if (file) void run(() => attach(input, file));
              }} />
            <Button variant="outline" disabled={busy || !recordId.trim() || (!!check && check.freeze_state !== RowFreezeState.Open)}
              onClick={() => picker.current?.click()}>{tr("postman-attach")}</Button>
          </>}
          <Button variant="outline" disabled={busy || !channel} onClick={() => run(async () => { await checkDocument(); })}>{tr("einvoicing-check")}</Button>
          <Button disabled={busy || !canSend}
            onClick={() => check?.source_changes.length ? setConfirmOutdated(true) : run(sendDocument)}>{tr("einvoicing-send")}</Button>
          {!check && <span className="self-center text-sm text-muted-foreground">{tr("einvoicing-check-first")}</span>}
        </div>
        {check && confirmOutdated && <OutdatedDialog check={check} onClose={() => setConfirmOutdated(false)} onSend={() => run(sendDocument)} />}
        {selected?.disabled && <FeedbackAlert>{tr("postman-disable-help")}</FeedbackAlert>}
        {showProviderCheck && <p className="text-sm text-muted-foreground">{tr("einvoicing-provider-check")}</p>}
        {check && <div className="grid gap-2 max-sm:grid-cols-1">
          {checkedDelivery && <FeedbackAlert tone={checkedDelivery.tone}>
            {tr(checkedDelivery.label)} <bdi>{check.delivery_reason && translateError(check.delivery_reason)}</bdi>
            {checkedDelivery.notice && <p>{tr(checkedDelivery.notice)}</p>}
          </FeedbackAlert>}
          {check.freeze_state === RowFreezeState.Sealed ? <FeedbackAlert>{tr("row-sealed")}</FeedbackAlert>
            : canSend && <FeedbackAlert tone="success">{tr("einvoicing-checked-locked")}</FeedbackAlert>}
          {editableDraft && <FeedbackAlert>{tr("einvoicing-check-editable")}</FeedbackAlert>}
          {check.due_date && <p className="text-sm">{tr("einvoicing-due", { date: formatTemporal(check.due_date) })}</p>}
          {check.already_sent && <FeedbackAlert tone="warning">{tr("einvoicing-already-sent")}</FeedbackAlert>}
          {!!check.source_changes.length && <FeedbackAlert tone="warning">
            <p>{tr("outdated-title")}. {tr("outdated-help", { record: recordName(check.source_record) })}</p>
            <SourceChanges changes={check.source_changes} />
          </FeedbackAlert>}
          <CheckFindings check={check} />
          {check.official_validation
            ? <OfficialReport report={check.official_validation} context="current" />
            : canSend && !hasFindings(check) && <p className="text-sm">{tr("einvoicing-no-issues")}</p>}
          <pre className="max-h-80 overflow-auto rounded-md border bg-muted p-2 text-xs">{check.xml}</pre>
        </div>}
        {selected?.layouts.length ? check?.xml && <Button size="sm" variant="outline" disabled={busy}
          onClick={() => run(() => exportXml(selected.name, check.xml))}>{tr("einvoicing-export-xml")}</Button>
          : mappings.length > 0 && <div className="flex flex-wrap items-center gap-2 text-sm">{tr("einvoicing-export-xml")}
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
          {delivery.draft_kinds.map(kind => <Button key={kind} size="sm" variant="outline" disabled={busy}
            onClick={() => run(() => createDraft(delivery, kind))}>
            {tr(kind === DraftKind.CreditNote ? "einvoicing-new-credit" : "einvoicing-new-correction")}
          </Button>)}
          {delivery.provider_document_id && <span>{delivery.provider_document_id}</span>}
          {delivery.response && (delivery.tracking
            ? <details className="min-w-0 text-muted-foreground"><summary>{tr("einvoicing-response")}</summary><bdi className="break-words">{translateError(delivery.response)}</bdi></details>
            : <bdi className="break-words text-muted-foreground max-sm:basis-full">{translateError(delivery.response)}</bdi>)}
          {selected && delivery.protocol === Protocol.Ipostar && <DeliveryTrackingPanel
            profile={profile} delivery={delivery} open={tracked === delivery.id}
            toggle={() => setTracked(tracked === delivery.id ? undefined : delivery.id)} />}
          <DeliveryRecovery profile={profile} delivery={delivery} busy={busy} disabled={selected?.disabled !== false}
            run={work => run(async () => { await work(); setCheck(null); await reloadDeliveries(); })} />
        </div>)}
      </section>}

      {selected && <ReceivedInbox key={channel} profile={profile} channel={channel} disabled={selected.disabled} />}
    </div>}
  </PageLayout>;
}
