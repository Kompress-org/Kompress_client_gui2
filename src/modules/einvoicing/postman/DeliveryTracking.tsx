import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, RefreshCw } from "lucide-react";
import { currentGeneration, isCurrentGeneration } from "@/connection_management/context";
import { translate as tr, translateError } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { einvoicingApi, type Channel, type Delivery } from "../api";
import { EvidenceFile } from "./EvidenceFile";
import {
  awaitsUpdate, canSync, environmentLabels, mlsLabels, MlsStatus, Protocol, ProviderEnvironment, transferLabels,
  TransferStatus, type DeliveryEvidence, type DeliveryTracking,
} from "./model";

export function submissionMessage(delivery: Delivery, archiveId: string | null) {
  const message = archiveId ? tr("einvoicing-sent-archived", { id: archiveId }) : tr("einvoicing-sent");
  return delivery.protocol === Protocol.Ipostar
    ? tr(environmentLabels[delivery.tracking?.environment ?? ProviderEnvironment.Unspecified] ?? "postman-environment-unknown") + " · " + message : message;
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
      {tr("postman-updated", { date: formatLocalDateTime(status.synced_at) })}
    </span>}
    {status.failure && <bdi className="basis-full break-words text-destructive-text">{status.failure}</bdi>}
    {(status.mls_at || status.mls_reason) && <span className="basis-full break-words">
      MLS {status.mls_at && formatLocalDateTime(status.mls_at)} · <bdi>{status.mls_reason}</bdi>
    </span>}
  </div>;
}

type TrackingProps = {
  channel: Channel; delivery: Delivery; busy: boolean; onSync: (delivery: Delivery) => void;
};

export function DeliveryTrackingPanel({ open, toggle, ...props }: TrackingProps & { open: boolean; toggle: () => void }) {
  const { delivery } = props;
  if (!delivery.tracking && !delivery.provider_document_id) return null;
  return <div className="grid min-w-0 basis-full gap-2">
    <div className="flex flex-wrap items-center gap-2">
      {delivery.tracking && <TransferSummary status={delivery.tracking} />}
      <Button variant="outline" size="sm" aria-expanded={open} onClick={toggle}>
        <ChevronDown className={open ? "rotate-180" : ""} />{tr("postman-detail")}
      </Button>
    </div>
    {open && <TrackingDetail {...props} />}
  </div>;
}

function TrackingDetail({ channel, delivery, busy, onSync }: TrackingProps) {
  const [generation] = useState(currentGeneration);
  const [remaining, setRemaining] = useState(5);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const profile = channel.profile_name;
  const { id, tracking } = delivery;
  const allowed = canSync(channel, delivery);
  const automatic = allowed && remaining > 0 && awaitsUpdate(tracking);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const refresh = useCallback(async () => {
    if (!active.current || !allowed || !isCurrentGeneration(generation)) return;
    setError("");
    setRefreshing(true);
    try {
      const next = await einvoicingApi.syncDelivery(profile, id);
      if (active.current && next.id === id && next.channel === channel.name) onSync(next);
    } catch (cause) {
      setError(translateError(cause));
      setRemaining(0);
    } finally { setRefreshing(false); }
  }, [generation, profile, id, channel.name, allowed, onSync]);

  useEffect(() => {
    if (!automatic || busy || refreshing) return;
    const timer = window.setTimeout(() => {
      setRemaining(count => count - 1);
      if (!document.hidden) void refresh();
    }, 60_000);
    return () => window.clearTimeout(timer);
  }, [automatic, remaining, busy, refreshing, refresh]);

  return <div className="grid min-w-0 gap-2 border-t pt-2">
    <p className="text-muted-foreground">{tr("postman-scope")}</p>
    {tracking && tracking.receipt_received !== null &&
      <p>{tr(tracking.receipt_received ? "postman-as4-received" : "postman-as4-missing")}</p>}
    {allowed && <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" disabled={busy || refreshing} onClick={() => void refresh()}>
        <RefreshCw className={refreshing ? "animate-spin" : ""} />{tr("postman-refresh")}
      </Button>
      {automatic && <span className="text-xs text-muted-foreground">{tr("postman-auto")}</span>}
    </div>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    <StoredEvidence key={tracking?.synced_at} profile={profile} id={id} />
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
