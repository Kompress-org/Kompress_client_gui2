import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { vatComparison, type ReceivedVatDifference } from "./receivedInvoice";

export function VatRoundingWarning({ differences }: { differences: ReceivedVatDifference[] }) {
  if (!differences.length) return null;
  const { labels, rows } = vatComparison(differences);
  return <FeedbackAlert tone="warning" descriptionClassName="w-full gap-2">
    <h3 className="font-semibold">{tr("inbox-vat-warning")}</h3>
    <p>{tr("inbox-vat-preserved")}</p>
    {rows.map((row, i) => <dl key={i} className="grid w-full grid-cols-2 gap-2 border-t border-current/20 pt-2 sm:grid-cols-3">
      {row.map((value, j) => <div key={labels[j]} className="min-w-0">
        <dt className="text-xs">{tr(labels[j])}</dt>
        <dd className="font-semibold tabular-nums"><bdi>{value}</bdi></dd>
      </div>)}
    </dl>)}
  </FeedbackAlert>;
}
