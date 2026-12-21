import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, RefreshCw, TriangleAlert, Undo2 } from "lucide-react";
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
import { ActivePaymentReview, CorrectionReview } from "./CorrectionReview";
import { activePaymentNotice, paymentChanged } from "./correction";
import { OfficialReport } from "./local_validation/OfficialReport";
import { ReceivedDecision, ReceivedHistoryKind, ReceivedStatus, ReceivedValidation, canApprove, canRecheck, canWithdraw,
  changedReview, historicalReview, isCorrectionReview, matchesHistory, matchesSelection, nextStep, refreshedReview, reviewTarget, sameOriginal, validReview, validReviewReason,
  type ReceivedDetail, type ReceivedDocument, type ReceivedHistoryEvent, type ReceivedTarget } from "./receivedInvoice";

const statusLabels = {
  [ReceivedStatus.Unspecified]: "inbox-blocked",
  [ReceivedStatus.Pending]: "inbox-pending",
  [ReceivedStatus.Approved]: "inbox-approved",
  [ReceivedStatus.Rejected]: "inbox-rejected",
  [ReceivedStatus.Journaled]: "inbox-journaled",
  [ReceivedStatus.Blocked]: "inbox-approval-blocked",
  [ReceivedStatus.ClosedWithoutPosting]: "inbox-closed",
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
    case ReceivedValidation.V4Passed: return "einvoicing-correction-passed";
    case ReceivedValidation.V4Blocked: return "einvoicing-correction-blocked";
    case ReceivedValidation.V4Warnings: return "einvoicing-correction-warnings";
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
    {opened && <ReviewDialog key={JSON.stringify([profile, opened.channel, opened.id, opened.review_revision])} profile={profile} selected={opened}
      onChanged={changed} onRefreshed={setOpened} onClose={() => setOpened(undefined)} />}
  </section>;
}

function ReviewDialog({ profile, selected, onChanged, onRefreshed, onClose }: {
  profile: string; selected: ReceivedDocument; onChanged: (item: ReceivedDocument) => void; onClose: () => void;
  onRefreshed: (item: ReceivedDocument) => void;
}) {
  const permissions = useAuth(state => state.permissions);
  const canEdit = permitsTable(permissions, profile, "e_inbox", "update");
  const canPost = useEnabledModules(profile).includes(ACCOUNTING_MODULE)
    && permissionsPermit(permissions, `journal:${profile}`, "insert");
  const [detail, setDetail] = useState<ReceivedDetail>();
  const [acknowledged, setAcknowledged] = useState<ReceivedDocument>();
  const [calculationAcknowledged, setCalculationAcknowledged] = useState<ReceivedDocument>();
  const [paymentAcknowledged, setPaymentAcknowledged] = useState<ReceivedDocument>();
  const [replacementAcknowledged, setReplacementAcknowledged] = useState<ReceivedDocument>();
  const [action, setAction] = useState<"reject" | "withdraw" | "close">();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [stale, setStale] = useState(false);
  const active = useRef(false);
  const target = { profile_name: profile, channel: selected.channel, id: selected.id };
  useEffect(() => {
    active.current = true;
    let current = true;
    setStale(false);
    setError("");
    setDetail(undefined);
    setAcknowledged(undefined);
    setCalculationAcknowledged(undefined);
    setPaymentAcknowledged(undefined);
    setReplacementAcknowledged(undefined);
    setAction(undefined);
    void einvoicingApi.receivedDetail(target).then(result => {
      if (!current) return;
      if (!sameOriginal(selected, result.document)) throw new Error(tr("inbox-changed"));
      onChanged(result.document);
      if (selected.review_revision !== result.document.review_revision) {
        onRefreshed(result.document);
        return;
      }
      setDetail(result);
    }).catch(cause => { if (current) setError(translateError(cause)); });
    return () => { active.current = false; current = false; };
  }, [profile, selected, reload, onChanged, onRefreshed]);

  const item = detail?.document;
  const matches = !stale && !!item && matchesSelection(selected, item);
  const verified = !!(item && matches && detail?.invoice && validReview(item, detail.invoice));
  const step = verified && detail && item && nextStep(item, detail.invoice);
  const recheck = matches && canEdit && detail && item && canRecheck(item, detail.invoice);
  const withdraw = verified && canEdit && detail && item && canWithdraw(item, detail.invoice);
  const review = item && reviewTarget(profile, item);
  const approved = item && (item.status === ReceivedStatus.Approved || item.status === ReceivedStatus.Journaled
    || item.status === ReceivedStatus.ClosedWithoutPosting || item.status === ReceivedStatus.CorrectionAccepted);
  const paymentChange = step === "decide" && !!item && paymentChanged(item.correction);
  const activePayment = verified && item?.active_payment_correction_id
    ? activePaymentNotice(item.id, item.active_payment_correction_id) : null;
  const allowApproval = !!item && !!detail && canApprove(item, detail.invoice, acknowledged,
    calculationAcknowledged, paymentAcknowledged, replacementAcknowledged);
  async function change(expected: ReceivedStatus | "refresh", send: () => Promise<ReceivedDocument>) {
    if (busy || !item || !matches || (!verified && !recheck)) return;
    setBusy(true);
    setAcknowledged(undefined);
    setCalculationAcknowledged(undefined);
    setPaymentAcknowledged(undefined);
    setReplacementAcknowledged(undefined);
    setError("");
    try {
      const updated = await send();
      if (!active.current) return;
      if (!(expected === "refresh" ? refreshedReview(item, updated) : changedReview(item, updated, expected))) {
        setStale(true);
        return;
      }
      onChanged(updated);
      onRefreshed(updated);
    } catch (cause) { setError(translateError(cause)); }
    finally { setBusy(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-4xl" aria-describedby={undefined} showCloseButton={!busy}>
      <DialogHeader>
        <DialogTitle className="mr-7 [overflow-wrap:anywhere]"><bdi>{detail?.invoice?.number || selected.document_id || selected.provider_document_id}</bdi></DialogTitle>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {item && <Status item={item} />} {tr("einvoicing-correction-receipt")} #{selected.id} · {selected.channel} · {formatLocalDateTime(selected.received_at)}
        </div>
      </DialogHeader>
      {!detail && !error && <p role="status">{tr("common-loading")}</p>}
      {detail && item && review && <>
        {!item.settled && <FeedbackAlert tone="warning">{tr("einvoicing-unsettled")}</FeedbackAlert>}
        {item.validation === ReceivedValidation.UnsupportedVersion ? <ErrorAlert>{tr("server-receipt-version")}</ErrorAlert>
          : item.validation === ReceivedValidation.Damaged ? <ErrorAlert>{tr("server-receipt-damaged")}</ErrorAlert>
          : item.review_error && <ErrorAlert>{translateError(item.review_error)}</ErrorAlert>}
        {!detail.invoice && !item.review_error && <FeedbackAlert tone="warning">{tr("inbox-blocked")}</FeedbackAlert>}
        {(stale || (detail.invoice && !verified) || (item.snapshot_sha256 && !matches)) && <>
          <ErrorAlert>{tr("inbox-changed")}</ErrorAlert>
          <Button className="justify-self-start" variant="outline" disabled={busy}
            onClick={() => setReload(value => value + 1)}>{tr("gui-refresh")}</Button>
        </>}
        {matches && item.official_validation && <OfficialReport report={item.official_validation} context="received" />}
        {verified && item.payment_change_acknowledged && item.active_payment_correction_id && item.active_payment_correction_id !== item.id &&
          <FeedbackAlert tone="warning">{tr("einvoicing-correction-superseded", { id: item.active_payment_correction_id })}</FeedbackAlert>}
        {verified && item.correction && <CorrectionReview correction={item.correction} originalId={item.correction_original_id} />}
        {verified && item.has_accepted_correction && item.status === ReceivedStatus.Approved &&
          <p className="text-sm">{tr("einvoicing-correction-withdrawal")}</p>}
        {activePayment && item.active_payment_correction &&
          <ActivePaymentReview notice={activePayment} active={item.active_payment_correction}
            replacement={paymentChange ? item.correction : null} />}
        {verified && <CalculationDifferences discrepancies={item.discrepancies} />}
        {verified && <VatRoundingWarning differences={item.vat_differences} />}
        <ReceivedPreview id={item.id} xml={detail.xml} digest={item.xml_sha256} invoice={verified ? detail.invoice : null}
          correction={verified ? item.correction : null}
          activePayment={activePayment}
          discrepancies={verified ? item.discrepancies : []}
          differences={verified ? item.vat_differences : []} />
        <p className="break-all font-mono text-xs text-muted-foreground">XML SHA-256 · {item.xml_sha256}</p>
        {item.snapshot_sha256 && <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">{tr("inbox-review-evidence")}</summary>
          <p>{tr(validationLabel(item.validation))}</p>
          {item.refreshed_at && <p>{tr("inbox-refreshed", { actor: item.refreshed_by, date: formatLocalDateTime(item.refreshed_at) })}</p>}
          <p className="break-all font-mono">SHA-256 · {item.snapshot_sha256}</p>
        </details>}
        {item.settled && <ReviewHistory target={target} item={item} onStale={() => setStale(true)} />}
        {item.archive_id && <p className="text-sm">{tr("legal-archive-stored", { id: item.archive_id })}</p>}
        {item.decided_at && <p className="text-sm [overflow-wrap:anywhere]">{tr(item.status === ReceivedStatus.CorrectionAccepted
          ? "einvoicing-correction-accepted" : item.status === ReceivedStatus.Rejected ? "inbox-rejected" : "inbox-approved")}
          {" · "}{item.decided_by} · {formatLocalDateTime(item.decided_at)}</p>}
        {verified && item.payment_change_acknowledged && <p className="text-sm">{tr("einvoicing-correction-verified")}</p>}
        {verified && item.replaces_payment_correction_id && <p className="text-sm">
          {tr("einvoicing-correction-replaced", { id: item.replaces_payment_correction_id })}
        </p>}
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
        {recheck && <section className="grid gap-2 border-t pt-3 text-sm">
          {item.refreshed_at && <p role="status">{tr("inbox-refreshed", {
            actor: item.refreshed_by, date: formatLocalDateTime(item.refreshed_at),
          })}</p>}
          <p>{tr(isCorrectionReview(item.validation) && !item.correction ? "einvoicing-correction-recheck" : "inbox-recheck-help")}</p>
          <Button className="justify-self-start" variant="outline" disabled={busy}
            onClick={() => change("refresh", () => einvoicingApi.refreshReceived(review))}>
            <RefreshCw />{tr("inbox-recheck")}
          </Button>
        </section>}
        {step === "refresh" && <FeedbackAlert tone="warning">{tr("inbox-refresh-help")}</FeedbackAlert>}
        {(step === "decide" || step === "refresh") && canEdit &&
          <section className="grid gap-3 border-t pt-3 text-sm">
            {action === "reject" ? <ReasonForm action="reject" busy={busy} onCancel={() => setAction(undefined)}
              onConfirm={reason => change(ReceivedStatus.Rejected, () =>
                einvoicingApi.decideReceived(review, ReceivedDecision.Reject, reason, false, false, false, null))} /> : <>
              {step === "decide" && !item.correction && <p>{tr("inbox-approval-help")}</p>}
              {paymentChange && <label className="flex items-start gap-2 font-medium text-warning-text">
                <input type="checkbox" className="mt-1" checked={paymentAcknowledged === item} disabled={busy}
                  onChange={event => setPaymentAcknowledged(event.target.checked ? item : undefined)} />
                {tr("einvoicing-correction-verify-payment")}
              </label>}
              {paymentChange && item.active_payment_correction_id && <label className="flex items-start gap-2 font-medium text-warning-text">
                <input type="checkbox" className="mt-1" checked={replacementAcknowledged === item} disabled={busy}
                  onChange={event => setReplacementAcknowledged(event.target.checked ? item : undefined)} />
                {tr("einvoicing-correction-replace", { id: item.active_payment_correction_id })}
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
                <Button variant="outline" disabled={busy} onClick={() => {
                  setAcknowledged(undefined); setCalculationAcknowledged(undefined);
                  setPaymentAcknowledged(undefined); setReplacementAcknowledged(undefined); setAction("reject");
                }}>{tr("inbox-reject")}</Button>
                {step === "refresh"
                  ? <Button disabled={busy} onClick={() => change("refresh", () => einvoicingApi.refreshReceived(review))}>
                    <RefreshCw />{tr("inbox-refresh-review")}
                  </Button>
                  : <Button disabled={busy || !allowApproval} onClick={() => {
                    if (allowApproval) void change(item.correction ? ReceivedStatus.CorrectionAccepted : ReceivedStatus.Approved, () =>
                      einvoicingApi.decideReceived(review, ReceivedDecision.Approve, "",
                        item.has_vat_rounding && acknowledged === item, item.has_calculation_warning && calculationAcknowledged === item,
                        paymentChange && paymentAcknowledged === item,
                        paymentChange && replacementAcknowledged === item ? item.active_payment_correction_id : null));
                  }}>{tr(item.correction ? "einvoicing-correction-accept" : "inbox-approve")}</Button>}
              </div>
            </>}
          </section>}
        {step === "review" && <FeedbackAlert tone="warning">
          {tr(historicalReview(item.validation) ? "inbox-legacy-accounting" : "inbox-accounting-review")}
        </FeedbackAlert>}
        {step === "close" && <p className="text-sm">{tr("inbox-close-help")}</p>}
        {withdraw || (step === "close" && canPost) ? <section className="grid gap-3 border-t pt-3 text-sm">
          {action === "withdraw" && withdraw ? <ReasonForm action="withdraw" busy={busy} onCancel={() => setAction(undefined)}
            onConfirm={reason => change(ReceivedStatus.Pending, () => einvoicingApi.withdrawReceived(review, reason))} />
            : action === "close" && step === "close" && canPost ? <ReasonForm action="close" busy={busy} onCancel={() => setAction(undefined)}
              onConfirm={(reason, confirmed) => change(ReceivedStatus.ClosedWithoutPosting, () =>
                einvoicingApi.closeReceived(review, reason, confirmed))} />
              : <div className="flex flex-wrap justify-between gap-2">
                {withdraw && <Button variant="outline" disabled={busy} onClick={() => setAction("withdraw")}>
                  <Undo2 />{tr(item.status === ReceivedStatus.Approved ? "inbox-undo-approval" : "inbox-undo-rejection")}
                </Button>}
                {step === "close" && canPost && <Button disabled={busy} onClick={() => setAction("close")}>{tr("inbox-close")}</Button>}
              </div>}
        </section> : null}
        {step === "journal" && detail.invoice && canPost && !action &&
          <IncomingJournal key={item.review_revision}
            profile={profile} invoice={detail.invoice} busy={busy} differences={item.vat_differences} discrepancies={item.discrepancies}
            onPreview={journal => einvoicingApi.previewReceivedJournal(review, journal)}
            onCreate={(journal, vatConfirmed, calculationsConfirmed) => change(ReceivedStatus.Journaled, () =>
              einvoicingApi.createReceivedJournal(review, journal, vatConfirmed, calculationsConfirmed))} />}
      </>}
      {error && <><ErrorAlert>{error}</ErrorAlert>
        <Button className="justify-self-start" variant="outline" disabled={busy} onClick={() => setReload(value => value + 1)}>{tr("gui-refresh")}</Button>
      </>}
    </DialogContent>
  </Dialog>;
}

function ReasonForm({ action, busy, onCancel, onConfirm }: {
  action: "reject" | "withdraw" | "close"; busy: boolean; onCancel: () => void;
  onConfirm: (reason: string, confirmed: boolean) => void;
}) {
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const valid = validReviewReason(reason);
  const labels = {
    reject: ["inbox-reason", "inbox-reject"],
    withdraw: ["inbox-withdraw-reason", "inbox-withdraw"],
    close: ["inbox-close-reason", "inbox-close"],
  };
  return <>
    {action === "withdraw" && <p>{tr("inbox-withdraw-help")}</p>}
    <label className="grid gap-1">{tr(labels[action][0])}
      <Textarea autoFocus disabled={busy} value={reason} onChange={event => setReason(event.target.value)} />
    </label>
    {!valid && reason && <p className="text-warning-text">{tr("inbox-reason-length")}</p>}
    {action === "close" && <label className="flex items-start gap-2 font-medium">
      <input type="checkbox" className="mt-1" checked={confirmed} disabled={busy}
        onChange={event => setConfirmed(event.target.checked)} />
      {tr("inbox-close-confirm")}
    </label>}
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="outline" disabled={busy} onClick={onCancel}>{tr("common-cancel")}</Button>
      <Button variant={action === "reject" ? "destructive" : "default"}
        disabled={busy || !valid || (action === "close" && !confirmed)}
        onClick={() => onConfirm(reason.trim(), confirmed)}>{tr(labels[action][1])}</Button>
    </div>
  </>;
}

const historyLabels = {
  [ReceivedHistoryKind.Unspecified]: "inbox-blocked",
  [ReceivedHistoryKind.Received]: "inbox-history-received",
  [ReceivedHistoryKind.Refreshed]: "inbox-history-refreshed",
  [ReceivedHistoryKind.Rechecked]: "inbox-history-rechecked",
  [ReceivedHistoryKind.Approved]: "inbox-approved",
  [ReceivedHistoryKind.Rejected]: "inbox-rejected",
  [ReceivedHistoryKind.Withdrawn]: "inbox-history-withdrawn",
  [ReceivedHistoryKind.Journaled]: "inbox-journaled",
  [ReceivedHistoryKind.ClosedWithoutPosting]: "inbox-closed",
  [ReceivedHistoryKind.CorrectionAccepted]: "einvoicing-correction-accepted",
};

function ReviewHistory({ target, item, onStale }: {
  target: ReceivedTarget; item: ReceivedDocument; onStale: () => void;
}) {
  const [events, setEvents] = useState<ReceivedHistoryEvent[]>([]);
  const [before, setBefore] = useState("0");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  async function load() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const page = await einvoicingApi.receivedHistory(target, before);
      if (!active.current) return;
      if (!matchesHistory(item, before, page)) {
        onStale();
        return;
      }
      setEvents(previous => [...previous, ...page.events]);
      setBefore(page.next_before_revision);
    } catch (cause) { setError(translateError(cause)); }
    finally { setBusy(false); }
  }
  return <details className="text-sm" onToggle={event => {
    if (event.currentTarget.open && !events.length) void load();
  }}>
    <summary className="cursor-pointer font-medium">{tr("inbox-history")}</summary>
    <ol className="mt-2 max-h-72 divide-y overflow-y-auto rounded-lg border empty:hidden">
      {events.map(event => {
        const label = historyLabels[event.kind] ?? "inbox-blocked";
        const status = statusLabels[event.status] ?? "inbox-blocked";
        return <li key={event.revision} className="grid gap-1 p-3 [overflow-wrap:anywhere]">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <strong>#{event.revision} · {tr(label)}</strong>
            {label !== status && <span>{tr(status)}</span>}
            <span className="ml-auto text-xs text-muted-foreground">{formatLocalDateTime(event.occurred_at)}</span>
          </div>
          <span className="text-xs text-muted-foreground"><bdi>{event.actor || tr("inbox-history-system")}</bdi></span>
          {event.reason && <p className="whitespace-pre-wrap"><bdi>{event.reason}</bdi></p>}
          {event.review_error && <p className="text-warning-text">{translateError(event.review_error)}</p>}
          {event.vat_acknowledged && <p>{tr("inbox-history-vat")}</p>}
          {event.calculation_acknowledged && <p>{tr("inbox-history-calculations")}</p>}
          {event.payment_change_acknowledged && <p>{tr("einvoicing-correction-verified")}</p>}
          {event.replaces_payment_correction_id && <p>{tr("einvoicing-correction-replaced", { id: event.replaces_payment_correction_id })}</p>}
          {event.journal_id && <p>{tr("accounting-journal")} #{event.journal_id}</p>}
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">{tr("inbox-review-evidence")}</summary>
            <p>{tr(validationLabel(event.validation))}</p>
            <p className="break-all font-mono">SHA-256 · {event.snapshot_sha256}</p>
          </details>
        </li>;
      })}
    </ol>
    {busy && <p role="status">{tr("common-loading")}</p>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {(before !== "0" || error) && <Button className="mt-2" size="sm" variant="outline"
      disabled={busy} onClick={load}>{tr(error ? "gui-refresh" : "gui-load-more")}</Button>}
  </details>;
}
