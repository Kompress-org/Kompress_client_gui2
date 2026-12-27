import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { einvoicingApi } from "@/modules/einvoicing/api";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError } from "@/i18n";
import { formatLocalDateTime, formatTemporal } from "@/shared/temporal/temporal";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { DocumentSource, DeliveryStatus, DraftKind, RowFreezeState, type Channel, type Check, type Delivery, type XmlMappingSummary } from "./api";
import { CheckFindings } from "./CheckFindings";
import { OfficialReport } from "./local_validation/OfficialReport";
import { checkActions, hasFindings } from "./validation";
import { recordsApi } from "@/records/api";
import { attachDocument, attachmentLimitMiB, sharedAttachmentTarget } from "./attachments";
import { onRecordChanges } from "@/records/useRecordSync";
import { affectsRecord } from "@/records/lib/recordRefresh";
import { archivePending, statusLabel } from "./delivery";
import { RecordDelivery, deliveryInfo } from "@/records/lib/lifecycle";
import { beforeSending, displayAmount, refusalAdvice } from "./postman/AccountPanel";
import { ProviderCapability, ProviderEnvironment, transferState } from "./postman/model";
import { DeliveryRecovery } from "./DeliveryRecovery";
import { DeliveryTrackingPanel, submissionMessage } from "./postman/DeliveryTracking";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { Advanced } from "./Advanced";
import { ChannelPicker, PostmanName, type HistoryFilter } from "./ChannelPicker";
import { currentChannel as currentPostman } from "./postman/setup";
import { ParticipantLookup } from "./postman/ParticipantLookup";
import { InvoicePdf } from "./postman/InvoicePdf";
import { OriginalDocument } from "./postman/OriginalDocument";

function DeliveryResult({ delivery }: { delivery: Delivery }) {
  const state = transferState(delivery);
  const info = deliveryInfo(state, false);
  const label = state === RecordDelivery.Unknown || delivery.status === DeliveryStatus.Pending
    ? statusLabel(delivery.status) : info?.label;
  return <div className={info?.tone === "warning" ? "text-warning-text" : ""}>
    {label && tr(label)}
    {info?.notice && (delivery.status === DeliveryStatus.Accepted || delivery.status === DeliveryStatus.Tested) &&
      <p>{tr(info.notice)}</p>}
  </div>;
}

function useInvoiceAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(work: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await work(); }
    catch (cause) { setError(translateError(cause)); }
    finally { setBusy(false); }
  }
  return { busy, error, setError, run };
}

function DeliveryEntry({ profile, delivery, open, toggle, channel, createDraft, onRecovered }: {
  profile: string; delivery: Delivery; open: boolean; toggle: () => void; channel?: Channel;
  createDraft: (delivery: Delivery, kind: DraftKind) => Promise<void>; onRecovered: () => Promise<void>;
}) {
  const { busy, error, run } = useInvoiceAction();
  return <div className="flex flex-wrap gap-3 rounded-md border p-2 text-sm">
    <PostmanName name={delivery.channel} channel={channel} environment={delivery.status === DeliveryStatus.Tested
      ? ProviderEnvironment.Sandbox : delivery.tracking?.environment || undefined} />
    <span>{formatLocalDateTime(delivery.created_at)}</span><span>#{delivery.record_id}</span>
    <DeliveryResult delivery={delivery} />
    {busy && <LoadingStatus label={tr("common-loading")} />}
    {error && <ErrorAlert className="basis-full">{error}</ErrorAlert>}
    {delivery.draft_kinds.map(kind => <Button key={kind} size="sm" variant="outline" disabled={busy}
      onClick={() => run(() => createDraft(delivery, kind))}>
      {tr(kind === DraftKind.CreditNote ? "einvoicing-new-credit" : "einvoicing-new-correction")}
    </Button>)}
    {delivery.provider_document_id && <span className="min-w-0 [overflow-wrap:anywhere]">
      {tr("delivery-provider-id")} <bdi>{delivery.provider_document_id}</bdi>
    </span>}
    {delivery.response && (delivery.tracking || delivery.status === DeliveryStatus.Accepted
      || delivery.status === DeliveryStatus.Tested || delivery.status === DeliveryStatus.Submitted
      ? <details className="min-w-0 text-muted-foreground"><summary>{tr("postman-message")}</summary><bdi className="whitespace-pre-wrap break-words">{delivery.response}</bdi></details>
      : <bdi className="break-words text-muted-foreground max-sm:basis-full">{translateError(delivery.response)}</bdi>)}
    <DeliveryTrackingPanel profile={profile} delivery={delivery} open={open} toggle={toggle} />
    <InvoicePdf source={DocumentSource.Delivery} profile={profile} item={delivery} channel={channel} />
    <OriginalDocument source={DocumentSource.Delivery} profile={profile} item={delivery} />
    <DeliveryRecovery profile={profile} delivery={delivery} busy={busy}
      run={work => run(async () => { await work(); await onRecovered(); })} />
  </div>;
}

export function ToSendTab({ profile, channels, mappings, revision, filter, onFilter, openPostman }: HistoryFilter & {
  openPostman: () => void;
  profile: string; channels: Channel[]; mappings: XmlMappingSummary[]; revision: number;
}) {
  const [billing, setBilling] = useState("");
  const [credit, setCredit] = useState("");
  const [submitted, setSubmitted] = useState<string>();
  const [tracked, setTracked] = useState<string>();
  const [recordId, setRecordId] = useState("");
  const [check, setCheck] = useState<Check | null>(null); const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [message, setMessage] = useState("");
  const { busy, error, setError, run: runDocument } = useInvoiceAction();
  const xmlExport = useInvoiceAction();
  const [refreshing, setRefreshing] = useState(false);
  const [deliveryError, setDeliveryError] = useState("");
  const [older, setOlder] = useState("0");
  const navigate = useNavigate();
  const draftKeys = useRef(new Map<string, string>());
  const creatingDraft = useRef(new Set<string>());
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  async function run(work: () => Promise<unknown>) {
    setMessage(""); setBilling(""); setSubmitted(undefined);
    await runDocument(work);
  }
  async function createDraft(delivery: Delivery, kind: DraftKind) {
    const route = channels.find(item => item.name === delivery.channel);
    const sourceTable = mappings.find(item => item.name === route?.mapping)?.table_name;
    if (creatingDraft.current.has(delivery.id) || !sourceTable) return;
    creatingDraft.current.add(delivery.id);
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
    } finally { creatingDraft.current.delete(delivery.id); }
  }

  const selected = currentPostman(channels);
  const channel = selected?.name ?? "";
  const currentChannel = useRef(selected);
  useLayoutEffect(() => {
    currentChannel.current = selected;
    setCredit(""); setBilling("");
    setCheck(null); setTracked(undefined); setSubmitted(undefined);
  }, [selected]);
  const sourceTable = mappings.find(item => item.name === selected?.mapping)?.table_name;
  const [files, setFiles] = useState<{ channel: Channel; target: ReturnType<typeof sharedAttachmentTarget> }>();
  useEffect(() => {
    setFiles(undefined);
    if (!selected || !sourceTable) return;
    let active = true;
    const names = [selected.mapping, ...selected.layouts.map(layout => layout.mapping)];
    void Promise.all(names.map(name => einvoicingApi.xmlMapping(profile, name))).then(details => {
      if (active && details.every((mapping, index) => mapping.profile_name === profile
        && mapping.name === names[index] && mapping.table_name === sourceTable)) {
        setFiles({ channel: selected, target: sharedAttachmentTarget(details) });
      }
    }).catch(() => { /* Mapping details are optional for users who can only check or send. */ });
    return () => { active = false; };
  }, [profile, selected, sourceTable]);
  const attachment = files && files.channel === selected ? files.target : undefined;
  const picker = useRef<HTMLInputElement>(null);
  const deliveryRead = useRef(0);
  const historyFilter = useRef(filter);
  useLayoutEffect(() => { historyFilter.current = filter; }, [filter]);
  const reloadDeliveries = useCallback(async (before = "0") => {
    if (!alive.current || currentChannel.current !== selected || historyFilter.current !== filter) return;
    const read = ++deliveryRead.current;
    setRefreshing(true); setDeliveryError("");
    try {
      const page = await einvoicingApi.einvoicingDeliveries(profile, filter, before);
      if (read !== deliveryRead.current) return;
      setDeliveries(items => before === "0" ? page.deliveries : [...items, ...page.deliveries]);
      setOlder(page.next_before_id);
    } catch (cause) {
      if (read === deliveryRead.current) setDeliveryError(translateError(cause));
    } finally { if (read === deliveryRead.current) setRefreshing(false); }
  }, [profile, selected, filter]);
  useEffect(() => {
    setDeliveries([]);
    setOlder("0");
    if (profile) void reloadDeliveries();
    return () => { deliveryRead.current++; };
  }, [profile, channel, reloadDeliveries]);
  useEffect(() => {
    if (!profile) return;
    return onRecordChanges((_activeProfile, rows) => {
      if (!rows || (sourceTable && rows.has(sourceTable) && (!deliveries.length ||
        deliveries.some(item => affectsRecord(rows, sourceTable, item.record_id))))) {
        void reloadDeliveries();
      }
      return false;
    });
  }, [profile, channel, sourceTable, deliveries, reloadDeliveries]);
  useEffect(() => {
    if (check?.delivery_state !== RecordDelivery.Waiting) return;
    const latest = deliveries.find(item => item.channel === channel && item.record_id === recordId.trim() && !item.retried);
    if (latest && latest.status !== DeliveryStatus.Submitted && latest.status !== DeliveryStatus.Pending) setCheck(null);
  }, [check, deliveries, recordId, channel]);
  const checkedDelivery = check && deliveryInfo(check.delivery_state, check.freeze_state === RowFreezeState.Frozen);
  const creditNotice = selected?.capabilities?.includes(ProviderCapability.Credit)
    ? credit || refusalAdvice(deliveries.find(item => item.channel === channel)?.http_status) : "";
  const handedOver = deliveries.find(item => item.id === submitted);
  const { canSend, showProviderCheck, editableDraft } = checkActions(check, !!selected);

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
    const advice = selected && currentChannel.current === selected ? await beforeSending(selected) : "";
    if (currentChannel.current === selected) { setCredit(advice); setCheck(result); }
  }
  async function sendDocument() {
    if (!check || !canSend) return;
    const sent = await einvoicingApi.einvoicingSend(profile, channel, record(), check.xml_sha256);
    if (!alive.current || currentChannel.current !== selected) return;
    setCheck(sent.delivery || currentChannel.current !== selected ? null : sent.check);
    const delivery = sent.delivery;
    const report = selected?.account?.may_read_account ? delivery?.billing : null;
    setBilling([report?.plan, report?.balance && tr("postman-submission-balance", { amount: displayAmount(report.balance) })]
      .filter(Boolean).join(" · "));
    if (delivery) {
      onFilter("");
      if (selected?.capabilities?.includes(ProviderCapability.Credit)) setCredit(refusalAdvice(delivery.http_status));
    }
    if (delivery?.status === DeliveryStatus.Submitted) {
      setSubmitted(delivery.id);
      setDeliveries(items => [delivery, ...items.filter(item => item.id !== delivery.id)]);
    } else if (delivery?.status === DeliveryStatus.Accepted) {
      setMessage(submissionMessage(delivery, sent.archive_id));
      if (archivePending(delivery)) toast.warning(tr("delivery-archive-pending"), { duration: Infinity });
    }
    if (!delivery || !filter) await reloadDeliveries();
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

  return <div className="grid min-w-0 grid-cols-1 gap-6 [overflow-wrap:anywhere]">
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {message && <FeedbackAlert tone="success">{message}</FeedbackAlert>}
    {billing && <p className="text-sm text-muted-foreground"><bdi>{billing}</bdi></p>}
    {handedOver?.status === DeliveryStatus.Submitted && <FeedbackAlert>{tr("einvoicing-submitted")}</FeedbackAlert>}
    {!selected ? <Button variant="link" className="justify-self-start px-0" onClick={openPostman}>
      {tr("postman-connect-first")}
    </Button> : <section className="grid min-w-0 grid-cols-1 gap-2">
      <h2 className="text-lg font-semibold">{tr("einvoicing-send-heading")}</h2>
      <ParticipantLookup key={selected.account?.id} channel={selected} />
      {creditNotice && <FeedbackAlert tone="warning">{creditNotice}</FeedbackAlert>}
      <div className="flex flex-wrap items-end gap-3">
        <PostmanName name={channel} channel={selected} />
        <label className="grid min-w-0 max-w-36 gap-1 text-sm">{tr("einvoicing-record")}<Input inputMode="numeric" value={recordId} disabled={busy} onChange={e => { setRecordId(e.target.value); setCheck(null); }} /></label>
        {attachment && <>
          <input ref={picker} type="file" hidden
            key={JSON.stringify([channel, selected.mapping, sourceTable, recordId, revision])}
            onChange={event => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              input.value = "";
              if (file) void run(() => attach(input, file));
            }} />
          <Button variant="outline" disabled={busy || !recordId.trim() || (!!check && check.freeze_state !== RowFreezeState.Open)}
            onClick={() => picker.current?.click()}>{tr("postman-attach")}</Button>
        </>}
        <ParticipantLookup key={JSON.stringify([selected.account?.id, recordId, revision])} channel={selected} record={recordId} />
        <Button variant="outline" disabled={busy || !channel} onClick={() => run(checkDocument)}>{tr("einvoicing-check")}</Button>
        <Button disabled={busy || !canSend}
          onClick={() => run(sendDocument)}>{tr("einvoicing-send")}</Button>
        {!check && <span className="self-center text-sm text-muted-foreground">{tr("einvoicing-check-first")}</span>}
      </div>
      {busy && <LoadingStatus label={tr("common-loading")} />}
      {showProviderCheck && <p className="text-sm text-muted-foreground">{tr("einvoicing-provider-check")}</p>}
      {check && <div className="grid min-w-0 grid-cols-1 gap-2">
        {checkedDelivery && <FeedbackAlert tone={checkedDelivery.tone}>
          {tr(checkedDelivery.label)} <bdi>{check.delivery_reason && translateError(check.delivery_reason)}</bdi>
          {checkedDelivery.notice && <p>{tr(checkedDelivery.notice)}</p>}
        </FeedbackAlert>}
        {check.freeze_state === RowFreezeState.Sealed ? <FeedbackAlert>{tr("row-sealed")}</FeedbackAlert>
          : canSend && <FeedbackAlert tone="success">{tr("einvoicing-checked-locked")}</FeedbackAlert>}
        {editableDraft && <FeedbackAlert>{tr("einvoicing-check-editable")}</FeedbackAlert>}
        {check.due_date && <p className="text-sm">{tr("einvoicing-due", { date: formatTemporal(check.due_date) })}</p>}
        {check.already_sent && <FeedbackAlert tone="warning">{tr("einvoicing-already-sent")}</FeedbackAlert>}
        <CheckFindings check={check} />
        {check.official_validation
          ? <OfficialReport report={check.official_validation} context="current" />
          : canSend && !hasFindings(check) && <p className="text-sm">{tr("einvoicing-no-issues")}</p>}
      </div>}
    </section>}

    {channels.length > 0 && <section className="grid min-w-0 grid-cols-1 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{tr("einvoicing-deliveries")}</h2>
        <ChannelPicker channels={channels} filter={filter} onFilter={onFilter} disabled={refreshing} />
        <RefreshButton label={tr("common-refresh")} loading={refreshing} onRefresh={() => reloadDeliveries()} />
      </div>
      {deliveryError && <ErrorAlert>{deliveryError}</ErrorAlert>}
      {!refreshing && !deliveryError && deliveries.length === 0 && <p className="text-sm text-muted-foreground">{tr("einvoicing-no-deliveries")}</p>}
      {deliveries.map(delivery => <DeliveryEntry key={delivery.id} profile={profile} delivery={delivery}
        open={tracked === delivery.id} toggle={() => setTracked(tracked === delivery.id ? undefined : delivery.id)}
        channel={channels.find(item => item.name === delivery.channel)} createDraft={createDraft} onRecovered={async () => {
          if (currentChannel.current === selected) setCheck(null);
          await reloadDeliveries();
        }} />)}
      {older !== "0" && <Button size="sm" variant="outline" className="justify-self-start" disabled={refreshing}
        onClick={() => reloadDeliveries(older)}>{tr("gui-load-more")}</Button>}
    </section>}

    {selected && <Advanced>
      {xmlExport.busy && <LoadingStatus label={tr("common-loading")} />}
      {xmlExport.error && <ErrorAlert>{xmlExport.error}</ErrorAlert>}
      {check?.xml ? <Collapsible className="min-w-0">
        <CollapsibleTrigger asChild>
          <Button className="group" size="sm" variant="outline">
            <span className="group-data-[state=open]:hidden">{tr("postman-show-xml")}</span>
            <span className="group-data-[state=closed]:hidden">{tr("postman-hide-xml")}</span>
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-md border bg-muted p-2 text-xs">{check.xml}</pre>
        </CollapsibleContent>
      </Collapsible> : <p className="text-sm text-muted-foreground">{tr("postman-check-xml")}</p>}
      {selected.layouts.length ? check?.xml && <Button size="sm" className="justify-self-start" variant="outline" disabled={xmlExport.busy}
        onClick={() => xmlExport.run(() => exportXml(selected.name, check.xml))}>{tr("einvoicing-export-xml")}</Button>
        : mappings.length > 0 && <div className="flex flex-wrap items-center gap-2 text-sm">{tr("einvoicing-export-xml")}
        {mappings.map(mapping => <Button key={mapping.name} className="h-auto max-w-full whitespace-normal" size="sm" variant="outline" disabled={xmlExport.busy} onClick={() => xmlExport.run(() => exportXml(mapping.name))}>{mapping.name}</Button>)}</div>}
    </Advanced>}
  </div>;
}
