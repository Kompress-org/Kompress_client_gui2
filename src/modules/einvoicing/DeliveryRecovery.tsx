import { useState } from "react";
import { translate as tr } from "@/i18n";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { einvoicingApi, type Delivery } from "./api";
import { isPostman, Protocol } from "./postman/model";
import { archivePending, DeliveryResolution, DeliveryStatus, resolutions, statusLabel } from "./delivery";

export function DeliveryRecovery({ profile, delivery, archiveEnabled, busy, disabled, run }: {
  profile: string; delivery: Delivery; archiveEnabled: boolean; busy: boolean; disabled: boolean;
  run: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const [choice, setChoice] = useState<DeliveryResolution>();
  const [providerId, setProviderId] = useState(delivery.provider_document_id);
  const [evidence, setEvidence] = useState("");
  const decision = delivery.reconciliation;
  const undelivered = delivery.status === DeliveryStatus.Accepted;
  const choices = resolutions(delivery);
  const resolution = choices.find(value => value === choice);
  const needsId = isPostman(delivery.protocol) && resolution === DeliveryResolution.Accepted;
  const blocked = disabled && delivery.protocol === Protocol.Ipostar;
  // The server compares these decisions with what the provider reports now.
  const unavailable = (value: DeliveryResolution) => blocked && (undelivered || value === DeliveryResolution.Accepted);
  const canSave = !busy && resolution && evidence.trim() && !unavailable(resolution) && (!needsId || providerId.trim());

  return <>
    {delivery.retried && <span>{tr("delivery-retried")}</span>}
    {delivery.archive_id && <span>{tr("delivery-archived", { id: delivery.archive_id })}</span>}
    {archivePending(delivery) && <span className="text-warning-text">{tr("delivery-archive-pending")}</span>}
    {archiveEnabled && delivery.status === DeliveryStatus.Accepted && !delivery.archive_id &&
      <Button size="sm" variant="outline" disabled={busy}
        onClick={() => run(() => einvoicingApi.archiveDelivery(profile, delivery.id))}>{tr("delivery-archive")}</Button>}
    {decision && <p className="basis-full break-words">
      {tr("delivery-resolved", { previous: tr(statusLabel(decision.previous_status)), actor: decision.decided_by,
        date: formatLocalDateTime(decision.decided_at) })} {decision.evidence}
    </p>}
    {decision?.contradicted && <p className="basis-full text-warning-text">{tr("delivery-contradicted")}</p>}
    {delivery.can_reconcile && <details className="min-w-0 basis-full">
      <summary className="cursor-pointer font-medium">{tr("delivery-reconcile")}</summary>
      <div className="mt-2 grid gap-2">
        <p>{tr(undelivered ? "delivery-undelivered-help" : "delivery-reconcile-help")}</p>
        {blocked && <p className="text-warning-text">{tr("postman-verify")}</p>}
        <p className="break-all font-mono text-xs">{delivery.submission_origin} · {delivery.submission_key}<br />SHA-256 {delivery.document_sha256}</p>
        <fieldset className="flex flex-wrap gap-3" disabled={busy}>
          {choices.map(value =>
            <label key={value} className="flex items-center gap-1">
              <input type="radio" name={`resolution-${delivery.id}`} checked={resolution === value}
                disabled={unavailable(value)} onChange={() => setChoice(value)} />
              {tr(value === DeliveryResolution.Accepted ? "delivery-confirm-accepted"
                : undelivered ? "delivery-confirm-undelivered" : "delivery-confirm-not-accepted")}
            </label>)}
        </fieldset>
        <label>{tr("delivery-provider-id")}{needsId && " *"}
          <Input value={providerId} readOnly={!!delivery.provider_document_id} disabled={busy}
            maxLength={512} onChange={event => setProviderId(event.target.value)} />
        </label>
        <label>{tr("delivery-evidence")} *
          <Textarea rows={2} maxLength={2000} disabled={busy} value={evidence} onChange={event => setEvidence(event.target.value)} />
        </label>
        <Button className="justify-self-start" size="sm" disabled={!canSave}
          onClick={() => resolution && run(() => einvoicingApi.reconcileDelivery(profile, delivery, resolution, evidence.trim(), providerId.trim()))}>
          {tr("delivery-confirm")}
        </Button>
      </div>
    </details>}
  </>;
}
