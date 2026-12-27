import { displayAmount } from "./AccountPanel";
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { einvoicingApi, type Delivery } from "../api";
import { deliveryInfo, RecordDelivery } from "@/records/lib/lifecycle";
import { DeliveryStatus, statusLabel } from "../delivery";
import { EvidenceFile } from "./EvidenceFile";
import {
  environmentLabels, mlsLabels, MlsStatus, Protocol, ProviderEnvironment, transferLabels,
  TransferStatus, transferState, type DeliveryEvidence, type DeliveryTracking,
} from "./model";

export function submissionMessage(delivery: Delivery, archiveId: string | null) {
  const message = archiveId ? tr("einvoicing-sent-archived", { id: archiveId }) : tr("einvoicing-sent");
  return delivery.protocol === Protocol.Ipostar
    ? tr(environmentLabels[delivery.tracking?.environment ?? ProviderEnvironment.Unspecified] ?? "postman-environment-unknown") + " · " + message : message;
}

export function DeliveryResult({ delivery }: { delivery: Pick<Delivery, "status" | "tracking" | "receiver_not_in_peppol" | "submission_advice" | "response"> }) {
  const { status, tracking, submission_advice: advice } = delivery;
  const state = transferState(delivery);
  const info = deliveryInfo(state, false);
  const label = state === RecordDelivery.Unknown || status === DeliveryStatus.Pending
    ? statusLabel(status) : info?.label;
  const providerReason = tracking?.transfer === TransferStatus.Failed ? tracking.failure
    : tracking?.mls === MlsStatus.Rejected ? tracking.mls_reason : "";
  const problem = status === DeliveryStatus.Rejected || state === RecordDelivery.Unknown;
  return <div className={info?.tone === "warning" ? "min-w-0 text-warning-text" : "min-w-0"}>
    {problem && advice ? translateError(advice) : label && tr(label)}
    {problem && !advice && !tracking && delivery.response && <p><bdi>{translateError(delivery.response)}</bdi></p>}
    {delivery.receiver_not_in_peppol && <p className="text-destructive-text">{tr("postman-receiver-not-registered")}</p>}
    {providerReason && <p className="text-destructive-text">{tr("postman-message")} · <bdi>{providerReason}</bdi></p>}
    {tracking?.transfer === TransferStatus.Issued && tracking.failure && <p>{translateError(tracking.failure)}</p>}
    {status === DeliveryStatus.Accepted && info?.notice && <p>{tr(info.notice)}</p>}
  </div>;
}

function TransferSummary({ status }: { status: DeliveryTracking }) {
  return <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
    <Badge variant="outline" className={status.environment === ProviderEnvironment.Sandbox ? "text-warning-text" : ""}>
      {tr(environmentLabels[status.environment] ?? "postman-environment-unknown")}
    </Badge>
    <span className={status.transfer === TransferStatus.Failed ? "text-destructive-text" : ""}>
      AS4 · {tr(transferLabels[status.transfer] ?? "postman-unknown")}
    </span>
    <span className={status.mls === MlsStatus.Rejected ? "text-destructive-text" : ""}>
      MLS · {tr(mlsLabels[status.mls] ?? "postman-unknown")}
    </span>
    {status.synced_at && <span className="text-xs text-muted-foreground">
      {tr("postman-updated", { date: formatLocalDateTime(status.synced_at, "minute") })}
    </span>}
    {status.failure && <bdi className="basis-full break-words text-destructive-text">{status.transfer === TransferStatus.Issued ? translateError(status.failure)
      : <>{tr("postman-message")} · {status.failure}</>}</bdi>}
    {(status.mls_at || status.mls_reason) && <span className="basis-full break-words">
      {status.mls_at && <time className="whitespace-nowrap" dateTime={status.mls_at}>{formatLocalDateTime(status.mls_at, "minute")}</time>}
      {status.mls_reason && <bdi className="block">{tr("postman-message")} · {status.mls_reason}</bdi>}
    </span>}
  </div>;
}

function BillingDetails({ billing }: { billing: NonNullable<Delivery["billing"]> }) {
  return <div className="grid min-w-0 gap-1 [overflow-wrap:anywhere]">
    {billing.plan && <span><bdi>{tr("postman-plan", { name: billing.plan })}</bdi></span>}
    {billing.price && <span>{tr("postman-price", { amount: displayAmount(billing.price) })}</span>}
    {billing.used != null && <span>{tr("postman-used", { count: billing.used })}</span>}
    {billing.remaining != null && <span>{tr("postman-remaining", { count: billing.remaining })}</span>}
    {billing.balance && <span>{tr("postman-submission-balance", { amount: displayAmount(billing.balance) })}</span>}
    {billing.replayed && <span>{tr("postman-original-billing")}</span>}
  </div>;
}

export function DeliveryTrackingPanel({ profile, delivery, open, toggle }: {
  profile: string; delivery: Delivery; open: boolean; toggle: () => void;
}) {
  const { tracking } = delivery;
  const evidence = delivery.protocol === Protocol.Ipostar && (!!tracking || !!delivery.provider_document_id);
  if (!evidence && !delivery.http_status && !delivery.provider_document_id && !delivery.response) return null;
  return <div className="grid min-w-0 basis-full gap-2">
    <Button className="justify-self-start" variant="outline" size="sm" aria-expanded={open} onClick={toggle}>
      <ChevronDown className={open ? "rotate-180" : ""} />{tr("postman-detail")}
    </Button>
    {open && <div className="grid min-w-0 gap-2 border-t pt-2">
      {delivery.provider_document_id && <span>{tr("delivery-provider-id")} <bdi>{delivery.provider_document_id}</bdi></span>}
      {delivery.response && (delivery.submission_advice || tracking || delivery.status === DeliveryStatus.Accepted ||
        delivery.status === DeliveryStatus.Tested || delivery.status === DeliveryStatus.Submitted) &&
        <p className="whitespace-pre-wrap break-words">{tr("postman-message")} · <bdi>{delivery.response}</bdi></p>}
      {delivery.billing && <BillingDetails billing={delivery.billing} />}
      {!!delivery.http_status && <span>HTTP {delivery.http_status}</span>}
      {tracking && <TransferSummary status={tracking} />}
      {evidence && <p className="text-muted-foreground">{tr("postman-scope")}</p>}
      {tracking && tracking.receipt_received !== null &&
        <p>{tr(tracking.receipt_received ? "postman-as4-received" : "postman-as4-missing")}</p>}
      {evidence && <StoredEvidence key={tracking?.synced_at} profile={profile} id={delivery.id} />}
    </div>}
  </div>;
}

function StoredEvidence({ profile, id }: { profile: string; id: string }) {
  const [evidence, setEvidence] = useState<DeliveryEvidence>();
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    void einvoicingApi.deliveryEvidence(profile, id)
      .then(result => { if (current) setEvidence(result); })
      .catch(cause => { if (current) setError(translateError(cause)); });
    return () => { current = false; };
  }, [profile, id]);

  if (error) return <ErrorAlert>{error}</ErrorAlert>;
  if (!evidence) return <p role="status">{tr("common-loading")}</p>;
  const environment = evidence.history[0]?.environment;
  const simulated = environment === ProviderEnvironment.Sandbox;
  const receiptLabel = simulated ? "postman-sample"
    : environment === ProviderEnvironment.Production ? "postman-receipt-xml" : "postman-receipt";
  return <>
    <div className="flex flex-wrap gap-2">
      {evidence.evidence_json ? <EvidenceFile name={`delivery-${id}-evidence`} data={evidence.evidence_json} label="postman-json" />
        : <span className="text-muted-foreground">{tr("postman-no-evidence")}</span>}
      {evidence.receipt_xml.length > 0 && <EvidenceFile name={`delivery-${id}-${simulated ? "sample" : "receipt"}`}
        data={evidence.receipt_xml} label={receiptLabel} />}
    </div>
    {evidence.history.length > 0 && <details>
      <summary className="cursor-pointer font-medium">{tr("postman-history")}</summary>
      <ol className="max-h-64 divide-y overflow-auto">
        {evidence.history.map((item, index) => <li key={index} className="py-2"><TransferSummary status={item} /></li>)}
      </ol>
    </details>}
  </>;
}
