import { translate as tr } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatTemporal } from "@/shared/temporal/temporal";
import { correctionFieldLabel, paymentChanged, paymentComparison, validCorrection, type ActivePaymentNotice, type InvoiceCorrection } from "./correction";

function CorrectionField({ path }: { path: string }) {
  const label = correctionFieldLabel(path);
  return <>
    {label && <p className="font-semibold">{tr(label)}</p>}
    <p className="font-mono text-xs"><bdi>{path}</bdi></p>
  </>;
}

export function CorrectionReview({ correction, originalId, confirmation }: {
  correction: InvoiceCorrection;
  originalId?: string | null;
  confirmation?: { checked: boolean; disabled: boolean; onChange: (checked: boolean) => void };
}) {
  if (!validCorrection(correction)) return <ErrorAlert>{tr("einvoicing-correction-incomplete")}</ErrorAlert>;
  const sensitive = paymentChanged(correction);
  return <section className="grid min-w-0 gap-2 rounded-lg border p-3 text-sm [overflow-wrap:anywhere]">
    <h3 className="font-semibold">{tr("einvoicing-correction-title")}</h3>
    <p>{tr("einvoicing-correction-effect")}</p>
    <div>
      <p>{tr("inbox-prior")} · <bdi className="font-medium">{correction.original_number}</bdi>
        {" · "}{formatTemporal(correction.original_issue_date)}
        {originalId && <> · {tr("einvoicing-correction-receipt")} #{originalId}</>}
      </p>
      <p className="break-all font-mono text-xs text-muted-foreground">XML SHA-256 · {correction.original_xml_sha256}</p>
    </div>
    {sensitive && <FeedbackAlert tone="warning">{tr("einvoicing-correction-payment-warning")}</FeedbackAlert>}
    <ul className="max-h-64 divide-y overflow-auto rounded-md border">
      {correction.changes.map((change, i) => <li key={i} className={change.payment_sensitive ? "bg-warning-surface p-2" : "p-2"}>
        {change.payment_sensitive && <p className="font-semibold text-warning-text">{tr("einvoicing-correction-payment")}</p>}
        <CorrectionField path={change.path} />
        <dl className="mt-1 grid gap-2 sm:grid-cols-2">
          {[[tr("einvoicing-correction-before"), change.before], [tr("einvoicing-correction-after"), change.after]].map(([label, value]) =>
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="whitespace-pre-wrap font-medium"><bdi>{value || tr("einvoicing-correction-empty")}</bdi></dd>
            </div>)}
        </dl>
      </li>)}
    </ul>
    {confirmation && <label className="flex items-start gap-2 font-medium">
      <input type="checkbox" className="mt-1" checked={confirmation.checked} disabled={confirmation.disabled}
        onChange={event => confirmation.onChange(event.target.checked)} />
      {tr(sensitive ? "einvoicing-correction-confirm-payment" : "einvoicing-correction-confirm")}
    </label>}
  </section>;
}

export function ActivePaymentReview({ notice, active, replacement }: {
  notice: ActivePaymentNotice; active: InvoiceCorrection; replacement: InvoiceCorrection | null;
}) {
  return <section className="grid min-w-0 gap-2 rounded-lg border border-warning-text p-3 text-sm [overflow-wrap:anywhere]">
    <h3 className="font-semibold">{tr("einvoicing-correction-active")} #{notice.id}</h3>
    <p>{tr(notice.message)}</p>
    <ul className="max-h-64 divide-y overflow-auto">
      {paymentComparison(active, replacement).map(row => <li key={row.path} className="py-2">
        <CorrectionField path={row.path} />
        <dl className="grid gap-2 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted-foreground">{tr("einvoicing-correction-current")}</dt>
            <dd className="whitespace-pre-wrap font-medium"><bdi>{row.current || tr("einvoicing-correction-empty")}</bdi></dd>
          </div>
          {replacement && <div>
            <dt className="text-xs text-warning-text">{tr(row.restored
              ? "einvoicing-correction-restored" : "einvoicing-correction-proposed")}</dt>
            <dd className="whitespace-pre-wrap font-medium"><bdi>{row.proposed || tr("einvoicing-correction-empty")}</bdi></dd>
          </div>}
        </dl>
      </li>)}
    </ul>
  </section>;
}
