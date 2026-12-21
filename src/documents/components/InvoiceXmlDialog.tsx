import { useEffect, useMemo, useRef, useState } from "react";
import { FileDown, Send } from "lucide-react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { toast } from "sonner";
import { currentGeneration, isCurrentGeneration } from "@/connection_management/context";
import { ConnectionErrorCode, grpcErrorCode } from "@/connection_management/recovery";
import { documentsApi } from "@/documents/api";
import { documentTitle, type DocumentSnapshot } from "@/documents/lib/documentSnapshot";
import { invoiceFileStem } from "@/documents/lib/invoiceIdentity";
import { currentInvoiceCheck, invoiceAvailability, invoiceDeliveryDetails, invoiceTarget, issueReviewedInvoice, type InvoicePreview } from "@/documents/lib/invoiceXml";
import { translate as tr, translateError } from "@/i18n";
import { DeliveryStatus, einvoicingApi, type Channel, type Check, type Sent } from "@/modules/einvoicing/api";
import { CorrectionReview } from "@/modules/einvoicing/CorrectionReview";
import { CheckFindings } from "@/modules/einvoicing/CheckFindings";
import { OfficialReport } from "@/modules/einvoicing/local_validation/OfficialReport";
import { archivePending } from "@/modules/einvoicing/delivery";
import { submissionMessage } from "@/modules/einvoicing/postman/DeliveryTracking";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatTemporal } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";

function deliveryMessage({ check, delivery, archive_id }: Sent) {
  if (!delivery) return check?.already_sent ? tr("documents-xml-duplicate") : tr("einvoicing-blocked");
  if (delivery.status === DeliveryStatus.Accepted) {
    toast.success(submissionMessage(delivery, archive_id));
    if (archivePending(delivery)) toast.warning(tr("delivery-archive-pending"), { duration: Infinity });
    return null;
  }
  if (delivery.status === DeliveryStatus.Pending) return tr("einvoicing-pending");
  return tr(delivery.status === DeliveryStatus.Rejected ? "einvoicing-not-accepted" : "einvoicing-unconfirmed-sent",
    { status: String(delivery.http_status), response: delivery.response });
}

export function InvoiceXmlDialog({ profile, document, busy, canSend, canArchive, setBusy, onClose, onChanged }: {
  profile: string;
  document: DocumentSnapshot;
  busy: boolean;
  canSend: boolean;
  canArchive: boolean;
  setBusy: (busy: boolean) => void;
  onClose: () => void;
  onChanged: (view?: "draft") => void;
}) {
  const issued = document.invoice_xml;
  const [channels, setChannels] = useState<Channel[]>();
  const [channel, setChannel] = useState(issued?.channel ?? "");
  const [preview, setPreview] = useState<InvoicePreview | null>(null);
  const [confirmed, setConfirmed] = useState<Check>();
  const [archive, setArchive] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [sendResult, setSendResult] = useState<ReturnType<typeof invoiceDeliveryDetails>>(null);
  const [submittedMessage, setSubmittedMessage] = useState("");
  const active = useRef(true);
  const [generation] = useState(currentGeneration);
  const target = useMemo(() => invoiceTarget(profile, document.document_id, document.version_number, channel),
    [profile, document.document_id, document.version_number, channel]);
  const check = currentInvoiceCheck(target, preview);
  const disabled = channels?.find(item => item.name === channel)?.disabled;
  const availability = invoiceAvailability(check, !!issued, canSend && !submitted && !disabled, confirmed);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    // An issued document retains its XML even when its channel has been retired.
    if (issued) return;
    let cancelled = false;
    void einvoicingApi.einvoicingChannels(profile).then((options) => {
      if (cancelled) return;
      setChannels(options);
      if (options.length === 1) setChannel(options[0].name);
    }).catch((cause) => { if (!cancelled) setError(translateError(cause)); });
    return () => { cancelled = true; };
  }, [profile, issued]);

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

  function finishSend(result: Sent | null, error: string | null = null) {
    const message = result ? deliveryMessage(result) : error;
    if (result?.delivery && !message) setSubmittedMessage(submissionMessage(result.delivery, result.archive_id));
    const details = invoiceDeliveryDetails(!!issued, result?.check ?? null, message);
    if (details) setSendResult(details);
    else if (message !== null) setError(message);
    else if (issued) onClose();
    else if (active.current) onChanged();
  }

  async function submit(send: boolean) {
    if (busy || sendResult || (send ? !availability.canSend : !availability.canIssue)) return;
    if (!isCurrentGeneration(generation)) {
      setError(tr("documents-xml-interrupted"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (issued) {
        // A timeout may mean the provider received it. Always check again before another attempt.
        setSubmitted(true);
        const result = await einvoicingApi.sendRevision(target, canArchive && archive);
        finishSend(result);
        return;
      }
      const result = await issueReviewedInvoice(target, preview, async (review) => {
        await documentsApi.changeState("finalize", profile, document.document_id, document.version_number, undefined, review);
      }, send ? async (revision) => {
        if (!active.current || !isCurrentGeneration(generation)) throw new Error(tr("documents-xml-interrupted"));
        return einvoicingApi.sendRevision(revision, canArchive && archive);
      } : undefined, confirmed);
      if (result.kind === "stale") {
        setError(tr("documents-review-again"));
        return;
      }
      if (result.kind === "send_error") finishSend(null, translateError(result.cause));
      else if (result.kind === "submitted") finishSend(result.response);
      else if (active.current) onChanged();
    } catch (cause) {
      if (!issued && grpcErrorCode(cause) === ConnectionErrorCode.Aborted) {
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
      if (!issued) onChanged();
    };
    return <Dialog open onOpenChange={open => { if (!open) close(); }}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-3xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{tr(sendResult.title)} · {documentTitle(document)}</DialogTitle>
        </DialogHeader>
        {sendResult.error !== null ? <ErrorAlert>{sendResult.error}</ErrorAlert> : <FeedbackAlert tone="success">{submittedMessage}</FeedbackAlert>}
        {sendResult.findings && <div className="grid max-h-[50dvh] gap-2 overflow-y-auto" tabIndex={0}>
          <CheckFindings check={sendResult.findings} />
        </div>}
        <DialogFooter><Button disabled={busy} onClick={close}>{tr("import-progress-done-close")}</Button></DialogFooter>
      </DialogContent>
    </Dialog>;
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-3xl" aria-describedby={undefined} showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>{tr("documents-invoice-xml")} · {documentTitle(document)} · v{document.document_version}</DialogTitle>
        </DialogHeader>
        {issued ? <div className="grid gap-1">
          <p className="text-sm">{tr("einvoicing-channel")} · {issued.channel}</p>
          <p className="break-all font-mono text-xs text-muted-foreground">SHA-256 {issued.xml_sha256}</p>
        </div> : <>
          <p className="text-sm text-muted-foreground">{tr("documents-xml-review")}</p>
          {channels?.length === 0 ? <FeedbackAlert>{tr("documents-xml-no-channel")}</FeedbackAlert> : channels && (
            <label className="grid gap-1 text-sm">{tr("einvoicing-channel")}
              <select className="h-9 min-w-0 rounded-md border border-input bg-background px-2" value={channel} disabled={busy}
                onChange={(event) => { setChannel(event.target.value); setPreview(null); setConfirmed(undefined); setError(""); }}>
                <option value="" disabled>{tr("documents-xml-choose")}</option>
                {channels.map((item) => <option key={item.name} value={item.name}>{item.name} · {item.mapping}{item.disabled && " · " + tr("postman-disabled")}</option>)}
              </select>
            </label>
          )}
        </>}
        {error && <ErrorAlert>{error}</ErrorAlert>}
        {!error && ((!channels && !issued) || (channel && !check)) && <p role="status">{tr("gui-loading")}</p>}
        {check && <>
          {check.due_date && <p className="text-sm">{tr("einvoicing-due", { date: formatTemporal(check.due_date) })}</p>}
          {check.already_sent && <FeedbackAlert tone="warning">{tr("documents-xml-duplicate")}</FeedbackAlert>}
          {disabled ? <FeedbackAlert>{tr("postman-disable-help")}</FeedbackAlert>
            : availability.localOnly && <FeedbackAlert tone="warning">{tr("documents-xml-local-only")}</FeedbackAlert>}
          <CheckFindings check={check} />
          <OfficialReport report={check.official_validation} context="current" />
          {issued && check.issued_official_validation &&
            <OfficialReport report={check.issued_official_validation} context="issued" />}
          {check.correction && <CorrectionReview correction={check.correction}
            confirmation={availability.canConfirm ? {
              checked: confirmed === check, disabled: busy, onChange: checked => setConfirmed(checked ? check : undefined),
            } : undefined} />}
          <pre className="max-h-[42dvh] min-w-0 overflow-auto rounded-md border bg-muted p-3 text-xs">{check.xml}</pre>
          {!issued && <p className="text-sm">{tr("documents-finalize-warning")}</p>}
          {availability.showProviderCheck &&
            <p className="text-sm text-muted-foreground">{tr("einvoicing-provider-check")}</p>}
          {canArchive && availability.canSend && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={archive} disabled={busy} onChange={(event) => setArchive(event.target.checked)} />
            {tr("documents-xml-archive")}
          </label>}
          <DialogFooter>
            {issued ? <Button variant="outline" disabled={busy || !check.xml} onClick={() => void download()}>
              <FileDown />{tr("documents-xml-save")}
            </Button> : <Button variant="outline" disabled={busy || !availability.canIssue} onClick={() => void submit(false)}>
              {tr("documents-xml-issue")}
            </Button>}
            {canSend && <Button disabled={busy || !availability.canSend} onClick={() => void submit(true)}>
              <Send />{issued ? tr("einvoicing-send") : tr("documents-xml-issue-send")}
            </Button>}
          </DialogFooter>
        </>}
      </DialogContent>
    </Dialog>
  );
}
