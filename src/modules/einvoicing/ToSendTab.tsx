import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { einvoicingApi } from "@/modules/einvoicing/api";
import { useInvoiceCheck } from "./useInvoiceCheck";
import { useWorkspace } from "@/workspace/store";
import { requestConfirm } from "@/shared/utils/confirmService";
import { translate as tr, translateError, translateRefusal } from "@/i18n";
import { formatLocalDateTime, formatTemporal } from "@/shared/temporal/temporal";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { DocumentSource, DeliveryStatus, DraftKind, RowFreezeState, type Channel, type Check, type Delivery, type XmlMappingSummary } from "./api";
import { AttachFile } from "./AttachFile";
import { CheckFindings } from "./CheckFindings";
import { OfficialReport } from "./local_validation/OfficialReport";
import { checkActions, hasFindings } from "./validation";
import { recordsApi } from "@/records/api";
import { attachDocument, documentLimitMB, sharedAttachmentTarget } from "./attachments";
import { onRecordChanges } from "@/records/useRecordSync";
import { affectsRecord } from "@/records/lib/recordRefresh";
import { archivePending } from "./delivery";
import { RecordDelivery, deliveryInfo } from "@/records/lib/lifecycle";
import { deliveryEnvironment, ProviderEnvironment, type PostmanProblem } from "./postman/model";
import { activatedProblem, ProblemNotice } from "./postman/ProblemNotice";
import { DeliveryRecovery } from "./DeliveryRecovery";
import { DeliveryResult, DeliveryTrackingPanel, submissionMessage } from "./postman/DeliveryTracking";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { Advanced } from "./Advanced";
import { ChannelPicker, PostmanName, type HistoryFilter } from "./ChannelPicker";
import { currentChannel as currentPostman } from "./postman/setup";
import { InvoicePdf } from "./postman/InvoicePdf";
import { OriginalDocument } from "./postman/OriginalDocument";
import { PreparedInvoices, sendConfirmation, usePreparedInvoices } from "./prepared/PreparedInvoices";
import { forgetAccountProblem } from "./prepared/customer";

function useInvoiceAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run<T>(work: () => Promise<T>) {
    setBusy(true); setError("");
    try { return await work(); }
    catch (cause) { setError(translateRefusal(cause)); }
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
    <PostmanName name={delivery.channel} channel={channel} environment={deliveryEnvironment(delivery) || undefined} />
    <span>{formatLocalDateTime(delivery.created_at)}</span><bdi>{delivery.number || "#" + delivery.record_id}</bdi>
    <DeliveryResult delivery={delivery} />
    {busy && <LoadingStatus label={tr("common-loading")} />}
    {error && <ErrorAlert className="basis-full">{error}</ErrorAlert>}
    {delivery.draft_kinds.map(kind => <Button key={kind} size="sm" variant="outline" disabled={busy}
      onClick={() => run(() => createDraft(delivery, kind))}>
      {tr(kind === DraftKind.CreditNote ? "einvoicing-new-credit" : "einvoicing-new-correction")}
    </Button>)}
    <DeliveryTrackingPanel profile={profile} delivery={delivery} open={open} toggle={toggle}
      mayReadAccount={channel?.account?.may_read_account} />
    <InvoicePdf source={DocumentSource.Delivery} profile={profile} item={delivery} channel={channel} />
    <OriginalDocument source={DocumentSource.Delivery} profile={profile} item={delivery} />
    <DeliveryRecovery profile={profile} delivery={delivery} busy={busy}
      run={work => run(async () => { await work(); await onRecovered(); })} />
  </div>;
}

export function ToSendTab({ profile, channels, mappings, filter, onFilter, openPostman }: HistoryFilter & {
  openPostman: () => void;
  profile: string; channels: Channel[]; mappings: XmlMappingSummary[];
}) {
  const [submitted, setSubmitted] = useState<string>();
  const [tracked, setTracked] = useState<string>();
  const [recordId, setRecordId] = useState("");
  const [check, setCheck] = useState<Check | null>(null); const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState<PostmanProblem | null>(null);
  const [following, setFollowing] = useState<PostmanProblem | null>(null);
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

  function run<T>(work: () => Promise<T>) {
    setMessage(""); setSubmitted(undefined); setProblem(null);
    return runDocument(work);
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
    setCheck(null); setTracked(undefined); setSubmitted(undefined); setProblem(null);
  }, [selected]);
  const prepared = usePreparedInvoices(profile, selected);
  const loadPrepared = prepared.load;
  const chosen = prepared.invoices.find(item => item.record_id === recordId);
  function choose(record: string) {
    setRecordId(record);
    setCheck(null); setError(""); setMessage(""); setSubmitted(undefined); setProblem(null);
  }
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
      if (before === "0") setFollowing(page.problem);
      setOlder(page.next_before_id);
    } catch (cause) {
      if (read === deliveryRead.current) setDeliveryError(translateError(cause));
    } finally { if (read === deliveryRead.current) setRefreshing(false); }
  }, [profile, selected, filter]);
  useEffect(() => {
    setDeliveries([]); setFollowing(null);
    setOlder("0");
    if (profile) void reloadDeliveries();
    return () => { deliveryRead.current++; };
  }, [profile, channel, reloadDeliveries]);
  useEffect(() => {
    if (!profile) return;
    return onRecordChanges((_activeProfile, rows) => {
      if (!rows || (sourceTable && rows.has(sourceTable))) void loadPrepared();
      if (!rows || (sourceTable && rows.has(sourceTable) && (!deliveries.length ||
        deliveries.some(item => affectsRecord(rows, sourceTable, item.record_id))))) {
        void reloadDeliveries();
      }
      return false;
    });
  }, [profile, channel, sourceTable, deliveries, reloadDeliveries, loadPrepared]);
  useEffect(() => {
    if (check?.delivery_state !== RecordDelivery.Waiting) return;
    const latest = deliveries.find(item => item.channel === channel && item.record_id === recordId && !item.retried);
    if (latest && latest.status !== DeliveryStatus.Submitted && latest.status !== DeliveryStatus.Pending) setCheck(null);
  }, [check, deliveries, recordId, channel]);
  // Its reason says everything, and the invoice itself needs no change.
  const again = check?.delivery_state === RecordDelivery.SendAgain || check?.delivery_state === RecordDelivery.NotSent;
  const checkedDelivery = check && deliveryInfo(check.delivery_state, check.freeze_state === RowFreezeState.Frozen);
  const handedOver = deliveries.find(item => item.id === submitted);
  const { canSend, showProviderCheck, editableDraft } = checkActions(check, !!selected);

  const record = Number(recordId);
  async function attach(file: File, description: string) {
    if (!attachment || busy) return;
    const result = await attachDocument(attachment, record, file, description, () => alive.current && currentChannel.current === selected,
      (table, data) => {
        setCheck(null);
        return recordsApi.createRecord(profile, table, data);
      });
    if (result === "postman-attachment-added") {
      useWorkspace.getState().bumpRecordDataRevision();
      setMessage(tr(result, { name: file.name }));
      return true;
    } else if (result) {
      setError(tr(result, { limit: documentLimitMB }));
    }
  }
  const reviewCheck = useInvoiceCheck(profile, selected, sourceTable, recordId);
  async function checkDocument() {
    return reviewCheck(check, checkApprovedDocument);
  }
  async function checkApprovedDocument() {
    try {
      const result = await einvoicingApi.einvoicingCheck(profile, channel, record);
      if (currentChannel.current === selected) setCheck(result);
    } catch (cause) {
      if (currentChannel.current === selected) setCheck(null);
      throw cause;
    }
  }
  async function sendDocument() {
    if (busy || !check || !canSend) return;
    let sent;
    try { sent = await einvoicingApi.einvoicingSend(profile, channel, record, check.xml_sha256); }
    catch (cause) {
      // Nothing else than what was checked goes out. The person looks at the changed invoice again.
      if (alive.current && currentChannel.current === selected) {
        setCheck(null);
        void loadPrepared();
        void reloadDeliveries();
      }
      throw cause;
    }
    if (!alive.current || currentChannel.current !== selected) return;
    setCheck(sent.delivery ? null : sent.check);
    // Nothing went out because of the account or the connection. The same click works again later.
    if (sent.problem) { setProblem(sent.problem); return; }
    void loadPrepared();
    const delivery = sent.delivery;
    if (delivery) onFilter("");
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
      setError(delivery.submission_advice ? translateError(delivery.submission_advice)
        : tr(delivery.status === DeliveryStatus.Rejected ? "einvoicing-not-accepted" : "einvoicing-unconfirmed-sent",
        { status: String(delivery.http_status), response: delivery.response && translateError(delivery.response) }));
    }
  }
  async function confirmSend() {
    if (!chosen || !selected) return;
    const sandbox = selected.account?.environment === ProviderEnvironment.Sandbox;
    if (!await requestConfirm(sendConfirmation(chosen, sandbox))) return;
    if (alive.current && currentChannel.current === selected) await run(sendDocument);
  }
  async function exportXml(mapping: string, checkedXml?: string) {
    const xml = checkedXml ?? await einvoicingApi.xmlExport(profile, mapping, record);
    const path = await save({ defaultPath: `${mapping}-${recordId}.xml`, filters: [{ name: "XML", extensions: ["xml"] }] });
    if (path) { await writeTextFile(path, xml); toast.success(tr("einvoicing-xml-saved")); }
  }

  const results = <>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {problem && <ProblemNotice problem={problem} openPostman={openPostman} />}
    {message && <FeedbackAlert tone="success">{message}</FeedbackAlert>}
    {handedOver?.status === DeliveryStatus.Submitted && <FeedbackAlert>{tr("einvoicing-submitted")}</FeedbackAlert>}
  </>;

  return <div className="grid min-w-0 grid-cols-1 gap-6 [overflow-wrap:anywhere]">
    {!selected ? <>
      {results}
      <Button variant="link" className="justify-self-start px-0" onClick={openPostman}>{tr("postman-connect-first")}</Button>
    </> : <section className="grid min-w-0 grid-cols-1 gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">{tr("einvoicing-send-heading")}</h2>
        <PostmanName name={channel} channel={selected} />
        <RefreshButton className="ml-auto" label={tr("common-refresh")} loading={prepared.loading || refreshing}
          onRefresh={() => {
            forgetAccountProblem(selected);
            return Promise.all([loadPrepared(), reloadDeliveries()]);
          }} />
      </div>
      {!chosen && results}
      {selected.account?.activated && !problem && <ProblemNotice problem={activatedProblem()} openPostman={openPostman} />}
      {prepared.error && <ErrorAlert>{prepared.error}</ErrorAlert>}
      {!prepared.loading && !prepared.error && !prepared.invoices.length &&
        <p className="text-sm text-muted-foreground">{tr("postman-nothing-to-send")}</p>}
      {prepared.invoices.length > 0 && <PreparedInvoices channel={selected} invoices={prepared.invoices}
        chosen={recordId} disabled={busy} onChoose={choose} said={problem?.kind} openPostman={openPostman}>
        {results}
        <div className="flex flex-wrap items-end gap-3">
          {attachment && <AttachFile described={!!attachment.description}
            disabled={busy || (!!check && check.freeze_state !== RowFreezeState.Open)}
            onAttach={(file, description) => run(() => attach(file, description))} />}
          <Button variant="outline" disabled={busy} onClick={() => run(checkDocument)}>{tr("einvoicing-check")}</Button>
          <Button disabled={busy || !canSend}
            onClick={() => void confirmSend()}>{tr("einvoicing-send")}</Button>
          {!check && <span className="self-center text-sm text-muted-foreground">{tr("einvoicing-check-first")}</span>}
        </div>
        {busy && <LoadingStatus className={check ? "sr-only" : undefined} label={tr("common-loading")} />}
        {check && <div aria-busy={busy} inert={busy} className="grid min-w-0 grid-cols-1 gap-2 aria-busy:opacity-60">
          {checkedDelivery && <FeedbackAlert tone={checkedDelivery.tone}>
            {!(again && check.delivery_reason) && tr(checkedDelivery.label)} <bdi>{check.delivery_reason && translateError(check.delivery_reason)}</bdi>
            {checkedDelivery.notice && <p>{tr(checkedDelivery.notice)}</p>}
          </FeedbackAlert>}
          {check.freeze_state === RowFreezeState.Sealed ? <FeedbackAlert>{tr("row-sealed")}</FeedbackAlert>
            : canSend && (editableDraft || !again) && <FeedbackAlert tone="success">{tr(editableDraft ? "einvoicing-check-ready" : "einvoicing-checked-locked")}</FeedbackAlert>}
          {editableDraft && !canSend && <FeedbackAlert tone="warning">{tr("einvoicing-check-editable")}</FeedbackAlert>}
          {showProviderCheck && <p className="text-sm text-muted-foreground">{tr("einvoicing-provider-check")}</p>}
          {check.due_date && <p className="text-sm">{tr("einvoicing-due", { date: formatTemporal(check.due_date) })}</p>}
          {check.already_sent && <FeedbackAlert tone="warning">{tr("einvoicing-already-sent")}</FeedbackAlert>}
          <CheckFindings check={check} />
          {check.official_validation
            ? <OfficialReport report={check.official_validation} context="current" />
            : canSend && !hasFindings(check) && <p className="text-sm">{tr("einvoicing-no-issues")}</p>}
        </div>}
      </PreparedInvoices>}
      {prepared.older !== "0" && <Button size="sm" variant="outline" className="justify-self-start" disabled={prepared.loading}
        onClick={() => loadPrepared(prepared.older)}>{tr("gui-load-more")}</Button>}
    </section>}

    {channels.length > 0 && <section className="grid min-w-0 grid-cols-1 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{tr("einvoicing-deliveries")}</h2>
        <ChannelPicker channels={channels} filter={filter} onFilter={onFilter} disabled={refreshing} />
        {!selected && <RefreshButton label={tr("common-refresh")} loading={refreshing} onRefresh={() => reloadDeliveries()} />}
      </div>
      {following && <ProblemNotice problem={following} stopped="postman-following-stopped" openPostman={openPostman} />}
      {deliveryError && <ErrorAlert>{deliveryError}</ErrorAlert>}
      {!refreshing && !deliveryError && deliveries.length === 0 && <p className="text-sm text-muted-foreground">{tr("einvoicing-no-deliveries")}</p>}
      {deliveries.map(delivery => <DeliveryEntry key={delivery.id} profile={profile} delivery={delivery}
        open={tracked === delivery.id} toggle={() => setTracked(tracked === delivery.id ? undefined : delivery.id)}
        channel={channels.find(item => item.name === delivery.channel)} createDraft={createDraft} onRecovered={async () => {
          if (currentChannel.current === selected) setCheck(null);
          void loadPrepared();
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
      {selected.layouts.length ? check?.xml && <Button size="sm" className="justify-self-start" variant="outline" disabled={busy || xmlExport.busy}
        onClick={() => xmlExport.run(() => exportXml(selected.name, check.xml))}>{tr("einvoicing-export-xml")}</Button>
        : mappings.length > 0 && <div className="flex flex-wrap items-center gap-2 text-sm">{tr("einvoicing-export-xml")}
        {mappings.map(mapping => <Button key={mapping.name} className="h-auto max-w-full whitespace-normal" size="sm" variant="outline" disabled={xmlExport.busy || !chosen} onClick={() => xmlExport.run(() => exportXml(mapping.name))}>{mapping.name}</Button>)}</div>}
    </Advanced>}
  </div>;
}
