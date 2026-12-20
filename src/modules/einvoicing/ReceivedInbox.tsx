import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, RefreshCw, TriangleAlert } from "lucide-react";
import { canReadJournal, permissionsPermit, permitsTable } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateError } from "@/i18n";
import { accountingLocation } from "@/modules/accounting/lib/accountingWorkspace";
import { ACCOUNTING_MODULE } from "@/modules/shared/modules";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Textarea } from "@/shared/ui/textarea";
import { useEnabledModules } from "@/workspace/useModuleConfiguration";
import { einvoicingApi } from "./api";
import { IncomingJournal } from "./IncomingJournal";
import { ReceivedPreview } from "./ReceivedPreview";
import { VatRoundingWarning } from "./VatRoundingWarning";
import { CalculationDifferences } from "./CalculationDifferences";
import { CorrectionReview } from "./CorrectionReview";
import { paymentChanged } from "./correction";
import { OfficialReport } from "./OfficialReport";
import { ReceivedDecision, ReceivedStatus, ReceivedValidation, canApprove, hasOfficialReview, isCorrectionReview, matchesSelection, nextStep, refreshedReview, sameOriginal, sameReview, validReview,
  type ReceivedDetail, type ReceivedDocument } from "./receivedInvoice";

const statusLabels = {
  [ReceivedStatus.Unspecified]: "inbox-blocked",
  [ReceivedStatus.Pending]: "inbox-pending",
  [ReceivedStatus.Approved]: "inbox-approved",
  [ReceivedStatus.Rejected]: "inbox-rejected",
  [ReceivedStatus.Journaled]: "inbox-journaled",
  [ReceivedStatus.Blocked]: "inbox-approval-blocked",
  [ReceivedStatus.CorrectionAccepted]: "einvoicing-correction-accepted",
};

function Status({ item }: { item: ReceivedDocument }) {
  const attention = item.status === ReceivedStatus.Blocked || item.status === ReceivedStatus.Rejected;
  return <>
    {item.has_calculation_warning && <Badge variant="outline" className="gap-1 border-warning-text text-warning-text">
      <TriangleAlert className="size-3" aria-hidden />{tr("inbox-calculation-warning")}
    </Badge>}
    {item.has_vat_rounding && <Badge variant="outline" className="gap-1 border-warning-text text-warning-text">
      <TriangleAlert className="size-3" aria-hidden />{tr("inbox-vat-warning")}
    </Badge>}
    <Badge variant={attention ? "outline" : item.status === ReceivedStatus.Pending ? "default" : "secondary"}
      className={attention ? "text-warning-text" : ""}>{tr(statusLabels[item.status] ?? "inbox-blocked")}</Badge>
  </>;
}

function validationLabel(validation: ReceivedValidation) {
  switch (validation) {
    case ReceivedValidation.V1Passed: return "inbox-checks-passed";
    case ReceivedValidation.V1Blocked: return "inbox-checks-blocked";
    case ReceivedValidation.V2Passed: return "inbox-validation-passed";
    case ReceivedValidation.V2Blocked: return "inbox-validation-blocked";
    case ReceivedValidation.V2VatRounding: return "inbox-validation-rounding";
    case ReceivedValidation.V3Passed: return "inbox-prices-passed";
    case ReceivedValidation.V3Blocked: return "inbox-prices-blocked";
    case ReceivedValidation.V3Warnings: return "inbox-prices-warnings";
    case ReceivedValidation.V4Passed: return "inbox-official-passed";
    case ReceivedValidation.V4Blocked: return "inbox-official-blocked";
    case ReceivedValidation.V4Warnings: return "inbox-official-warnings";
    case ReceivedValidation.V5Passed: return "einvoicing-correction-passed";
    case ReceivedValidation.V5Blocked: return "einvoicing-correction-blocked";
    case ReceivedValidation.V5Warnings: return "einvoicing-correction-warnings";
    case ReceivedValidation.Damaged: return "server-receipt-damaged";
    default: return "server-receipt-version";
  }
}

export function ReceivedInbox({ profile, channel }: { profile: string; channel: string }) {
  const permissions = useAuth(state => state.permissions);
  const archiveEnabled = useEnabledModules(profile).includes("legal_archive") && permitsTable(permissions, profile, "legal_archive", "insert");
  const read = permitsTable(permissions, profile, "e_inbox", "read");
  const receive = read && permitsTable(permissions, profile, "e_inbox", "import");
  const [archive, setArchive] = useState(false);
  const [entries, setEntries] = useState<ReceivedDocument[]>([]);
  const [older, setOlder] = useState("0");
  const [opened, setOpened] = useState<ReceivedDocument>();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);

  const refresh = useCallback(async (before = "0", receiveWithArchive?: boolean) => {
    const request = ++sequence.current;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (receiveWithArchive !== undefined) {
        const result = await einvoicingApi.einvoicingReceive(profile, channel, receiveWithArchive);
        if (sequence.current !== request) return;
        setMessage(tr("einvoicing-received-count", { count: String(result.documents.length) }));
        setError(result.failures.map(failure => tr("einvoicing-receive-failed", {
          id: failure.provider_document_id, error: translateError(failure.error),
        })).join("\n"));
      }
      const page = await einvoicingApi.einvoicingReceived(profile, channel, before);
      if (sequence.current !== request) return;
      setEntries(current => before === "0" ? page.documents : [...current, ...page.documents]);
      setOlder(page.next_before_id);
    } catch (cause) {
      if (sequence.current === request) setError(previous => [previous, translateError(cause)].filter(Boolean).join("\n"));
    } finally { if (sequence.current === request) setBusy(false); }
  }, [profile, channel]);
  useEffect(() => {
    setEntries([]);
    setOlder("0");
    setOpened(undefined);
    if (read) void refresh();
    return () => { sequence.current++; };
  }, [refresh, read]);
  const changed = useCallback((next: ReceivedDocument) => {
    setEntries(items => items.map(item => item.id === next.id ? next : item));
  }, []);

  if (!read) return null;
  return <section className="grid min-w-0 gap-3">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="mr-auto text-lg font-semibold">{tr("einvoicing-received")} · {channel}</h2>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => refresh()}><RefreshCw />{tr("gui-refresh")}</Button>
      {receive && archiveEnabled && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={archive}
        disabled={busy} onChange={event => setArchive(event.target.checked)} />{tr("einvoicing-archive")}</label>}
      {receive && <Button size="sm" disabled={busy} onClick={() => refresh("0", archiveEnabled && archive)}>{tr("einvoicing-receive")}</Button>}
    </div>
    <p className="text-sm text-muted-foreground">{tr("inbox-retention")}</p>
    {message && <FeedbackAlert tone="success">{message}</FeedbackAlert>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {busy && <p role="status">{tr("common-loading")}</p>}
    {!error && !busy && entries.length === 0 && <p className="text-sm text-muted-foreground">{tr("einvoicing-no-received")}</p>}
    {entries.length > 0 && <div className="divide-y rounded-lg border">
      {entries.map(item => <button key={item.id} type="button" disabled={busy} onClick={() => setOpened(item)}
        className="flex w-full flex-wrap items-center gap-3 p-3 text-left text-sm hover:bg-muted disabled:opacity-60">
        <div className="min-w-0 flex-1 basis-44 [overflow-wrap:anywhere]">
          <p className="font-semibold"><bdi>{item.document_id || item.provider_document_id}</bdi></p>
          <p className="text-muted-foreground"><bdi>{item.sender_participant_id}</bdi></p>
        </div>
        <span className="text-xs text-muted-foreground">{formatLocalDateTime(item.received_at)}</span>
        {!item.settled && <span className="text-warning-text">{tr("einvoicing-unsettled")}</span>}
        <Status item={item} /><ChevronRight aria-hidden className="size-4" />
      </button>)}
    </div>}
    {older !== "0" && <Button size="sm" variant="outline" className="justify-self-start" disabled={busy}
      onClick={() => refresh(older)}>{tr("gui-load-more")}</Button>}
    {opened && <ReviewDialog key={JSON.stringify([opened.id, opened.snapshot_sha256])} profile={profile} selected={opened}
      onChanged={changed} onRefreshed={setOpened} onClose={() => setOpened(undefined)} />}
  </section>;
}

function ReviewDialog({ profile, selected, onChanged, onRefreshed, onClose }: {
  profile: string; selected: ReceivedDocument; onChanged: (item: ReceivedDocument) => void; onClose: () => void;
  onRefreshed: (item: ReceivedDocument) => void;
}) {
  const permissions = useAuth(state => state.permissions);
  const accounting = useEnabledModules(profile).includes(ACCOUNTING_MODULE);
  const [detail, setDetail] = useState<ReceivedDetail>();
  const [acknowledged, setAcknowledged] = useState<ReceivedDocument>();
  const [calculationAcknowledged, setCalculationAcknowledged] = useState<ReceivedDocument>();
  const [paymentAcknowledged, setPaymentAcknowledged] = useState<ReceivedDocument>();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const target = { profile_name: profile, channel: selected.channel, id: selected.id };
  useEffect(() => {
    let current = true;
    setError("");
    setDetail(undefined);
    setAcknowledged(undefined);
    setCalculationAcknowledged(undefined);
    setPaymentAcknowledged(undefined);
    setRejecting(false);
    setReason("");
    void einvoicingApi.receivedDetail(target).then(result => {
      if (!current) return;
      if (!sameOriginal(selected, result.document)) throw new Error(tr("inbox-changed"));
      setDetail(result);
      onChanged(result.document);
    }).catch(cause => { if (current) setError(translateError(cause)); });
    return () => { current = false; };
  }, [profile, selected, revision, onChanged]);

  const item = detail?.document;
  const matched = !!detail && !!item && matchesSelection(selected, item);
  const verified = !!(detail?.invoice && matched && validReview(item, detail.invoice));
  const step = matched && nextStep(item, detail.invoice);
  const approved = item?.status === ReceivedStatus.Approved || item?.status === ReceivedStatus.Journaled
    || item?.status === ReceivedStatus.CorrectionAccepted;
  async function refreshReview() {
    if (busy || !item || step !== "refresh") return;
    setBusy(true);
    setError("");
    try {
      const current = await einvoicingApi.refreshReceived(target, item.xml_sha256, item.snapshot_sha256);
      if (!refreshedReview(item, current)) throw new Error(tr("inbox-changed"));
      onChanged(current);
      onRefreshed(current);
    } catch (cause) { setError(translateError(cause)); }
    finally { setBusy(false); }
  }

  async function change(send: () => Promise<ReceivedDocument>, expectedStatus: ReceivedStatus) {
    if (busy || !item || !detail?.invoice || !verified) return;
    setBusy(true);
    setAcknowledged(undefined);
    setCalculationAcknowledged(undefined);
    setPaymentAcknowledged(undefined);
    setError("");
    try {
      const updated = await send();
      if (!sameReview(item, updated) || updated.status !== expectedStatus || !validReview(updated, detail.invoice)) {
        throw new Error(tr("inbox-changed"));
      }
      setDetail({ ...detail, document: updated });
      onChanged(updated);
    } catch (cause) { setError(translateError(cause)); }
    finally { setBusy(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-4xl" aria-describedby={undefined} showCloseButton={!busy}>
      <DialogHeader>
        <DialogTitle className="mr-7 [overflow-wrap:anywhere]"><bdi>{detail?.invoice?.number || selected.document_id || selected.provider_document_id}</bdi></DialogTitle>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {item && <Status item={item} />} {selected.channel} · {formatLocalDateTime(selected.received_at)}
        </div>
      </DialogHeader>
      {!detail && !error && <p role="status">{tr("common-loading")}</p>}
      {detail && item && <>
        {!item.settled && <FeedbackAlert tone="warning">{tr("einvoicing-unsettled")}</FeedbackAlert>}
        {item.validation === ReceivedValidation.UnsupportedVersion ? <ErrorAlert>{tr("server-receipt-version")}</ErrorAlert>
          : item.validation === ReceivedValidation.Damaged ? <ErrorAlert>{tr("server-receipt-damaged")}</ErrorAlert>
          : item.review_error && <ErrorAlert>{translateError(item.review_error)}</ErrorAlert>}
        {!detail.invoice && !item.review_error && <FeedbackAlert tone="warning">{tr("inbox-blocked")}</FeedbackAlert>}
        {(detail.invoice ? !verified : item.snapshot_sha256 && !matched) && <ErrorAlert>{tr("inbox-changed")}</ErrorAlert>}
        {matched && hasOfficialReview(item.validation) && <OfficialReport report={item.official_validation} context="received" />}
        {verified && item.correction && <CorrectionReview correction={item.correction} originalId={item.correction_original_id} />}
        {verified && <CalculationDifferences discrepancies={item.discrepancies} />}
        {verified && <VatRoundingWarning differences={item.vat_differences} />}
        <ReceivedPreview id={item.id} xml={detail.xml} digest={item.xml_sha256} invoice={verified ? detail.invoice : null}
          correction={verified ? item.correction : null}
          discrepancies={verified ? item.discrepancies : []}
          differences={verified ? item.vat_differences : []} />
        <p className="break-all font-mono text-xs text-muted-foreground">XML SHA-256 · {item.xml_sha256}</p>
        {item.snapshot_sha256 && <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">{tr("inbox-review-evidence")}</summary>
          <p>{tr(validationLabel(item.validation))}</p>
          {item.refreshed_at && <p>{tr("inbox-refreshed", { actor: item.refreshed_by, date: formatLocalDateTime(item.refreshed_at) })}</p>}
          <p className="break-all font-mono">SHA-256 · {item.snapshot_sha256}</p>
        </details>}
        {item.archive_id && <p className="text-sm">{tr("legal-archive-stored", { id: item.archive_id })}</p>}
        {item.decided_at && <p className="text-sm [overflow-wrap:anywhere]">{tr(item.status === ReceivedStatus.CorrectionAccepted ? "einvoicing-correction-accepted"
          : item.status === ReceivedStatus.Rejected ? "inbox-rejected" : "inbox-approved")}
          {" · "}{item.decided_by} · {formatLocalDateTime(item.decided_at)}</p>}
        {verified && item.payment_change_acknowledged && <p className="text-sm">{tr("einvoicing-correction-verified")}</p>}
        {item.has_vat_rounding && approved &&
          (item.vat_acknowledged_by && item.vat_acknowledged_at
            ? <p className="text-sm [overflow-wrap:anywhere]">{tr("inbox-vat-acknowledged", {
              actor: item.vat_acknowledged_by, date: formatLocalDateTime(item.vat_acknowledged_at),
            })}</p>
            : <ErrorAlert>{tr("inbox-changed")}</ErrorAlert>)}
        {item.has_calculation_warning && approved &&
          (item.calculation_acknowledged_by && item.calculation_acknowledged_at
            ? <p className="text-sm [overflow-wrap:anywhere]">{tr("inbox-calculation-acknowledged", {
              actor: item.calculation_acknowledged_by, date: formatLocalDateTime(item.calculation_acknowledged_at),
            })}</p>
            : <ErrorAlert>{tr("inbox-changed")}</ErrorAlert>)}
        {item.rejection_reason && <FeedbackAlert tone="warning">{item.rejection_reason}</FeedbackAlert>}
        {item.journal_id && <div className="flex flex-wrap items-center gap-2 text-sm">
          {canReadJournal(permissions, profile)
            ? <Link className="font-semibold underline" to={accountingLocation(profile, "", "journal", "", false, item.journal_id)}>{tr("accounting-journal")} #{item.journal_id}</Link>
            : <span>{tr("accounting-journal")} #{item.journal_id}</span>}
          {verified && (item.has_vat_rounding || item.has_calculation_warning) && item.status === ReceivedStatus.Journaled
            ? <>
              {item.has_vat_rounding && <span className="[overflow-wrap:anywhere]">{tr("inbox-vat-posted", {
                actor: item.journaled_by, date: formatLocalDateTime(item.journaled_at),
              })}</span>}
              {item.has_calculation_warning && <span className="[overflow-wrap:anywhere]">{tr("inbox-calculation-posted", {
                actor: item.journaled_by, date: formatLocalDateTime(item.journaled_at),
              })}</span>}
            </>
            : <>{item.journaled_by} · {formatLocalDateTime(item.journaled_at)}</>}
        </div>}
        {step === "refresh" && <FeedbackAlert tone="warning">
          {tr(isCorrectionReview(item.validation) && !item.correction ? "einvoicing-correction-recheck" : "inbox-refresh-help")}
        </FeedbackAlert>}
        {(step === "decide" || step === "refresh") && permitsTable(permissions, profile, "e_inbox", "update") &&
          <section className="grid gap-3 border-t pt-3 text-sm">
            {item.status === ReceivedStatus.Pending && rejecting ? <>
              <label className="grid gap-1">{tr("inbox-reason")}
                <Textarea autoFocus disabled={busy} value={reason} onChange={event => setReason(event.target.value)} />
              </label>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" disabled={busy} onClick={() => setRejecting(false)}>{tr("common-cancel")}</Button>
                <Button variant="destructive" disabled={busy || !reason.trim()} onClick={() =>
                  change(() => einvoicingApi.decideReceived(target, item.xml_sha256, item.snapshot_sha256,
                    ReceivedDecision.Reject, reason.trim(), false, false, false), ReceivedStatus.Rejected)}>{tr("inbox-reject")}</Button>
              </div>
            </> : <>
              {step === "decide" && !item.correction && <p>{tr("inbox-approval-help")}</p>}
              {step === "decide" && paymentChanged(item.correction) && <label className="flex items-start gap-2 font-medium text-warning-text">
                <input type="checkbox" className="mt-1" checked={paymentAcknowledged === item} disabled={busy}
                  onChange={event => setPaymentAcknowledged(event.target.checked ? item : undefined)} />
                {tr("einvoicing-correction-verify-payment")}
              </label>}
              {step === "decide" && item.has_vat_rounding && <label className="flex items-start gap-2 font-medium">
                <input type="checkbox" className="mt-1" checked={acknowledged === item} disabled={busy}
                  onChange={event => setAcknowledged(event.target.checked ? item : undefined)} />
                {tr("inbox-vat-approve")}
              </label>}
              {step === "decide" && item.has_calculation_warning && <label className="flex items-start gap-2 font-medium">
                <input type="checkbox" className="mt-1" checked={calculationAcknowledged === item} disabled={busy}
                  onChange={event => setCalculationAcknowledged(event.target.checked ? item : undefined)} />
                {tr("inbox-calculation-approve")}
              </label>}
              <div className="flex flex-wrap justify-end gap-2">
                {item.status === ReceivedStatus.Pending && <Button variant="outline" disabled={busy} onClick={() => {
                  setAcknowledged(undefined); setCalculationAcknowledged(undefined); setPaymentAcknowledged(undefined); setRejecting(true);
                }}>{tr("inbox-reject")}</Button>}
                {step === "refresh"
                  ? <Button disabled={busy} onClick={refreshReview}><RefreshCw />{tr("inbox-refresh-review")}</Button>
                  : <Button disabled={busy || !canApprove(item, detail.invoice, acknowledged, calculationAcknowledged, paymentAcknowledged)} onClick={() => {
                    if (canApprove(item, detail.invoice, acknowledged, calculationAcknowledged, paymentAcknowledged)) void change(() =>
                      einvoicingApi.decideReceived(target, item.xml_sha256, item.snapshot_sha256, ReceivedDecision.Approve, "",
                        item.has_vat_rounding && acknowledged === item, item.has_calculation_warning && calculationAcknowledged === item,
                        paymentChanged(item.correction) && paymentAcknowledged === item),
                      item.correction ? ReceivedStatus.CorrectionAccepted : ReceivedStatus.Approved);
                  }}>{tr(item.correction ? "einvoicing-correction-accept" : "inbox-approve")}</Button>}
              </div>
            </>}
          </section>}
        {step === "journal" && detail.invoice && accounting
          && permissionsPermit(permissions, `journal:${profile}`, "insert") &&
          <IncomingJournal key={JSON.stringify([item.id, item.xml_sha256, item.snapshot_sha256])}
            profile={profile} invoice={detail.invoice} busy={busy} differences={item.vat_differences} discrepancies={item.discrepancies}
            onPreview={journal => einvoicingApi.previewReceivedJournal(target, item.xml_sha256, item.snapshot_sha256, journal)}
            onCreate={(journal, vatConfirmed, calculationsConfirmed) => change(() =>
              einvoicingApi.createReceivedJournal(target, item.xml_sha256, item.snapshot_sha256, journal, vatConfirmed, calculationsConfirmed), ReceivedStatus.Journaled)} />}
      </>}
      {error && <><ErrorAlert>{error}</ErrorAlert>
        <Button className="justify-self-start" variant="outline" disabled={busy} onClick={() => setRevision(value => value + 1)}>{tr("gui-refresh")}</Button>
      </>}
    </DialogContent>
  </Dialog>;
}
