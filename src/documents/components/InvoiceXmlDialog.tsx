import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FileDown, Send } from "lucide-react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { toast } from "sonner";
import { currentGeneration, isCurrentGeneration } from "@/connection_management/context";
import { ConnectionErrorCode, grpcErrorCode } from "@/connection_management/recovery";
import { documentsApi } from "@/documents/api";
import { documentTitle, type DocumentSnapshot, type DocumentSource } from "@/documents/lib/documentSnapshot";
import { invoiceFileStem } from "@/documents/lib/invoiceIdentity";
import { currentInvoiceCheck, invoiceAvailability, invoiceChannel, invoiceDeliveryDetails, invoiceRoot, invoiceTarget, issueReviewedInvoice, type InvoicePreview } from "@/documents/lib/invoiceXml";
import { translate as tr, translateError } from "@/i18n";
import { DeliveryStatus, Protocol, einvoicingApi, type Channel, type Check, type Sent } from "@/modules/einvoicing/api";
import { CorrectionReview } from "@/modules/einvoicing/CorrectionReview";
import { CheckFindings } from "@/modules/einvoicing/CheckFindings";
import { OfficialReport } from "@/modules/einvoicing/local_validation/OfficialReport";
import { submissionSummary, withSendLock } from "@/modules/einvoicing/manualSend";
import { ProviderCheck } from "@/modules/einvoicing/validation";
import { useDraftVat, VatBreakdown } from "@/modules/vat/VatBreakdown";
import { newVersionWarning, SendingState } from "@/modules/einvoicing/sending";
import { submissionMessage } from "@/modules/einvoicing/postman/DeliveryTracking";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatTemporal } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";

function deliveryMessage({ check, delivery, archive_id }: Sent) {
  if (!delivery) return check?.already_sent ? tr("documents-xml-duplicate") : tr("einvoicing-blocked");
  if (delivery.status === DeliveryStatus.Accepted) {
    toast.success(submissionMessage(delivery, archive_id));
    return null;
  }
  if (delivery.status === DeliveryStatus.Pending) {
    toast.info(tr("einvoicing-pending"));
    return null;
  }
  return tr(delivery.status === DeliveryStatus.Rejected ? "einvoicing-not-accepted" : "einvoicing-unconfirmed-sent",
    { status: String(delivery.http_status), response: delivery.response });
}

export function InvoiceXmlDialog({ profile, document, busy, sending, canSend, output, onOpen, setBusy, onClose, onChanged }: {
  profile: string;
  document: DocumentSnapshot;
  busy: boolean;
  sending: boolean;
  canSend: boolean;
  output: ReactNode;
  onOpen: (source: DocumentSource) => void;
  setBusy: (busy: boolean) => void;
  onClose: () => void;
  onChanged: (view?: "draft") => void;
}) {
  const issued = document.invoice_xml;
  const [channels, setChannels] = useState<Channel[]>();
  const [channel, setChannel] = useState(issued?.channel ?? "");
  const [preview, setPreview] = useState<InvoicePreview | null>(null);
  const [confirmed, setConfirmed] = useState<Check>();
  const vat = useDraftVat(profile, issued ? undefined : document.source_records[0]);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [sendResult, setSendResult] = useState<ReturnType<typeof invoiceDeliveryDetails>>(null);
  const [submittedMessage, setSubmittedMessage] = useState("");
  const [submittedPending, setSubmittedPending] = useState(false);
  const active = useRef(true);
  const sendLock = useRef(false);
  const [generation] = useState(currentGeneration);
  const target = useMemo(() => invoiceTarget(profile, document.document_id, document.version_number, channel),
    [profile, document.document_id, document.version_number, channel]);
  const check = currentInvoiceCheck(target, preview);
  const selected = channels?.find(item => item.name === channel);
  const availability = invoiceAvailability(check, !!issued, sending && canSend && !submitted && selected?.disabled === false, confirmed);
  const summary = useMemo(() => {
    if (!sending || !check?.xml || !selected) return;
    if (selected.protocol === Protocol.HttpPost) return selected.endpoint ? submissionSummary(check.xml, selected.endpoint) : undefined;
    return submissionSummary(check.xml);
  }, [sending, check, selected]);
  const earlier = !issued && check ? newVersionWarning(check.sending_state) : null;
  const credit = invoiceRoot(document.data_json) === "CreditNote";
  const canIssue = availability.canIssue && !vat.loading && !vat.error;
  const findings = { sources: document.source_records, onOpen, disabled: busy };

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    // An issued document retains its XML even when its channel has been retired.
    if (issued && !sending) return;
    let cancelled = false;
    void einvoicingApi.einvoicingChannels(profile).then(async (channels) => {
      if (cancelled) return;
      const options = credit && !issued ? channels.filter(item => item.credit_note_mapping && item.credit_note_format) : channels;
      setChannels(options);
      if (!issued && options.length === 1) setChannel(options[0].name);
      if (!issued && options.length > 1) {
        const mappings = await einvoicingApi.xmlMappings(profile).catch(() => []);
        const suggestion = invoiceChannel(document.data_json, document.source_records[0]?.table_name ?? "", options, mappings);
        if (!cancelled && suggestion) setChannel(current => current || suggestion);
      }
    }).catch((cause) => { if (!cancelled) setError(translateError(cause)); });
    return () => { cancelled = true; };
  }, [profile, issued, sending, credit, document.data_json, document.source_records]);

  useEffect(() => {
    if (!target.channel) return;
    let cancelled = false;
    void einvoicingApi.checkRevision(target).then((result) => {
      if (!cancelled) setPreview({ target, check: result });
    }).catch((cause) => { if (!cancelled) setError(translateError(cause)); });
    return () => { cancelled = true; };
  }, [target]);

  async function download() {
    if (!issued || !check?.xml) return;
    try {
      const file = invoiceFileStem("invoice", document.document_id, document.data_json);
      const path = await save({ defaultPath: `${file}-v${document.document_version}.xml`, filters: [{ name: "XML", extensions: ["xml"] }] });
      if (path) await writeFile(path, new TextEncoder().encode(check.xml));
    } catch (cause) {
      setError(translateError(cause));
    }
  }

  async function send() {
    if (!issued || !summary?.recipient || busy || !availability.canSend || !active.current) return;
    if (!isCurrentGeneration(generation)) {
      setError(tr("documents-xml-interrupted"));
      return;
    }
    setBusy(true);
    setSubmitted(true);
    setError("");
    try {
      const result = await einvoicingApi.sendRevision(target);
      if (!active.current) return;
      const message = deliveryMessage(result);
      const details = invoiceDeliveryDetails(result.check, message);
      if (details) {
        if (result.delivery && !message) {
          const pending = result.delivery.status === DeliveryStatus.Pending;
          setSubmittedPending(pending);
          setSubmittedMessage(pending ? tr("einvoicing-pending") : submissionMessage(result.delivery, result.archive_id));
        }
        setSendResult(details);
      } else if (message !== null) setError(message);
      else onClose();
    } catch (cause) {
      setError(translateError(cause) + " " + tr("documents-xml-verify"));
    } finally {
      setBusy(false);
    }
  }

  async function issue() {
    if (issued || busy || !canIssue || !active.current) return;
    if (!isCurrentGeneration(generation)) {
      setError(tr("documents-review-again"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await issueReviewedInvoice(target, preview, async (review) => {
        await documentsApi.changeState("finalize", profile, document.document_id, document.version_number, undefined, review);
      }, confirmed);
      if (!active.current) return;
      if (result === "stale") {
        setError(tr("documents-review-again"));
        return;
      }
      toast.warning(tr("documents-xml-issued-unsent"));
      onChanged();
    } catch (cause) {
      if (grpcErrorCode(cause) === ConnectionErrorCode.Aborted) {
        toast.warning(tr("documents-review-again"));
        if (active.current) onChanged("draft");
      } else setError(translateError(cause));
    } finally {
      setBusy(false);
    }
  }

  if (sendResult) {
    const close = () => {
      if (busy) return;
      onClose();
    };
    return <Dialog open onOpenChange={open => { if (!open) close(); }}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-3xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{tr("documents-xml-delivery-details")} · {documentTitle(document)}</DialogTitle>
        </DialogHeader>
        {sendResult.error !== null ? <ErrorAlert>{sendResult.error}</ErrorAlert> : <FeedbackAlert tone={submittedPending ? "info" : "success"}>{submittedMessage}</FeedbackAlert>}
        <div className="grid max-h-[50dvh] gap-2 overflow-y-auto" tabIndex={0}>
          <CheckFindings {...findings} check={sendResult.findings} />
        </div>
        <DialogFooter><Button disabled={busy} onClick={close}>{tr("import-progress-done-close")}</Button></DialogFooter>
      </DialogContent>
    </Dialog>;
  }

  const xml = check && <>
    <OfficialReport report={check.official_validation} context="current" />
    {issued && check.issued_official_validation &&
      <OfficialReport report={check.issued_official_validation} context="issued" />}
    <pre className="max-h-[42dvh] min-w-0 overflow-auto rounded-md border bg-muted p-3 text-xs">{check.xml}</pre>
  </>;
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-3xl" aria-describedby={undefined} showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>{tr(sending ? "documents-xml-confirm" : issued ? "documents-invoice-xml" : "documents-xml-review-title")} · <bdi>{summary?.number || documentTitle(document)}</bdi> · v{document.document_version}</DialogTitle>
        </DialogHeader>
        {issued ? <div className="grid gap-1">
          {sending && <p className="break-words text-sm">{tr("analytics-profile")} · <bdi className="font-semibold">{profile}</bdi></p>}
          {sending && summary?.recipient && <p className="break-words text-sm">{tr("documents-xml-recipient")} · <bdi className="font-semibold">{summary.recipient}</bdi></p>}
          <p className="break-words text-sm">{tr("einvoicing-channel")} · <bdi>{issued.channel}</bdi></p>
          {!sending && <div className="break-all text-xs text-muted-foreground">
            <p className="font-mono">SHA-256 {issued.xml_sha256}</p>
            <p>{tr("einvoicing-mapping")} · <bdi>{issued.mapping_name}</bdi></p>
            <p className="font-mono">SHA-256 {issued.mapping_sha256}</p>
          </div>}
        </div> : <>
          <p className="text-sm text-muted-foreground">{tr("documents-xml-review")}</p>
          <details className="min-w-0 text-sm">
            <summary className="cursor-pointer">{tr("record-documents-preview")}</summary>
            <div className="max-h-[42dvh] space-y-2 overflow-auto">{output}</div>
          </details>
          {vat.loading && <p role="status">{tr("gui-loading")}</p>}
          {vat.error && !check?.issues.some(issue => translateError(issue.message) === vat.error) && <ErrorAlert>{vat.error}</ErrorAlert>}
          {vat.result && <VatBreakdown value={vat.result} />}
          {channels?.length === 0 ? <FeedbackAlert>{tr(credit ? "documents-xml-no-credit-channel" : "documents-xml-no-channel")}</FeedbackAlert> : channels && (
            <label className="grid gap-1 text-sm">{tr("einvoicing-channel")}
              <select className="h-9 min-w-0 rounded-md border border-input bg-background px-2" value={channel} disabled={busy}
                onChange={(event) => { setChannel(event.target.value); setPreview(null); setConfirmed(undefined); setError(""); }}>
                <option value="" disabled>{tr("documents-xml-choose")}</option>
                {channels.map((item) => <option key={item.name} value={item.name}>{item.name} · {credit ? item.credit_note_mapping : item.mapping}{item.disabled && " · " + tr("postman-disabled")}</option>)}
              </select>
            </label>
          )}
        </>}
        {error && <ErrorAlert>{error}</ErrorAlert>}
        {!error && ((!channels && (!issued || sending)) || (channel && !check)) && <p role="status">{tr("gui-loading")}</p>}
        {check && <>
          {check.due_date && !check.already_sent && (!issued || canSend) && <p className="text-sm">{tr("einvoicing-due", { date: formatTemporal(check.due_date) })}</p>}
          {sending && channels && !summary?.recipient && <ErrorAlert>{tr("documents-xml-missing-recipient")}</ErrorAlert>}
          {sending && check.already_sent && <FeedbackAlert tone="warning">
            {tr(check.sending_state === SendingState.EarlierSent ? "documents-xml-earlier-sent" : "documents-xml-duplicate")}
          </FeedbackAlert>}
          {earlier && <FeedbackAlert tone="warning">{tr(earlier)}</FeedbackAlert>}
          {check.provider_check === ProviderCheck.Passed && <FeedbackAlert tone="success">{tr("documents-xml-provider-passed")}</FeedbackAlert>}
          {check.provider_check === ProviderCheck.Failed && <ErrorAlert>{tr("documents-xml-provider-failed")}</ErrorAlert>}
          {check.provider_check === ProviderCheck.Unavailable && <FeedbackAlert tone="warning">{tr("documents-xml-provider-unavailable")}</FeedbackAlert>}
          {selected?.disabled ? <FeedbackAlert>{tr("postman-disable-help")}</FeedbackAlert>
            : availability.localOnly && check.provider_check !== ProviderCheck.Unavailable && <FeedbackAlert tone="warning">{tr("documents-xml-local-only")}</FeedbackAlert>}
          <CheckFindings {...findings} check={check} />
          {check.correction && <CorrectionReview correction={check.correction}
            confirmation={availability.canConfirm ? {
              checked: confirmed === check, disabled: busy, onChange: checked => setConfirmed(checked ? check : undefined),
            } : undefined} />}
          {sending || !issued ? <details className="min-w-0 text-sm">
            <summary className="cursor-pointer">{tr("documents-invoice-xml")}</summary>
            <div className="mt-2 grid min-w-0 gap-2">{xml}</div>
          </details> : xml}
          {!issued && <p className="text-sm">{tr("documents-xml-lock")}</p>}
          {availability.canSend && <p className="text-sm">{tr("documents-xml-seal")}</p>}
          {availability.showProviderCheck &&
            <p className="text-sm text-muted-foreground">{tr("einvoicing-provider-check")}</p>}
          <DialogFooter>
            {sending ? <>
              <Button variant="outline" disabled={busy} onClick={onClose}>{tr("common-cancel")}</Button>
              <Button disabled={busy || !summary?.recipient || !availability.canSend} onClick={() => void withSendLock(sendLock, send)}>
                <Send />{busy ? tr("postman-sending") : tr("einvoicing-send")}
              </Button>
            </> : issued ? <Button variant="outline" disabled={busy || !check.xml} onClick={() => void download()}>
              <FileDown />{tr("documents-xml-save")}
            </Button> : <Button disabled={busy || !canIssue} onClick={() => void issue()}>
              {tr("documents-xml-issue")}
            </Button>}
          </DialogFooter>
        </>}
      </DialogContent>
    </Dialog>
  );
}
