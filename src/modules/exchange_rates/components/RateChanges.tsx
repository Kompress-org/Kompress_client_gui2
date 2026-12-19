import { translate as tr } from "@/i18n";
import { useSyncExternalStore } from "react";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { rateRatio, type AcceptedRate, type RateChange, type ReviewedConversion } from "../rateReview";

function Quote({ quote, waiting }: { quote: ReviewedConversion | AcceptedRate | null; waiting?: boolean }) {
  if (!quote) return <p className="text-muted-foreground">{tr(waiting ? "fx-rate-waiting" : "fx-rate-empty")}</p>;
  return <>
    {"original" in quote && <div className="font-medium tabular-nums">{quote.original.amount} {quote.original.currency} → {quote.converted.amount} {quote.converted.currency}</div>}
    <div>{rateRatio(quote)}</div>
    <div className="text-xs text-muted-foreground">
      {tr("data-menu-fx-basis-date")} {formatTemporal(quote.conversion_basis_date)}
      {quote.rate_date && <> · {tr("data-menu-fx-rate-date")} {formatTemporal(quote.rate_date)}</>}
    </div>
    <div className="text-xs text-muted-foreground">
      {quote.custom_rate_record_id
        ? <>{tr("conversion-saved-custom")} #{quote.custom_rate_record_id}
          {quote.custom_rate_version && <> · {tr("dynamic-v-version", { version: quote.custom_rate_version })}</>}
          {"custom_rate_row_revision" in quote && quote.custom_rate_row_revision && <> · {tr("fx-rate-revision", { revision: quote.custom_rate_row_revision })}</>}</>
        : <>{quote.source_id} {quote.official_observation_id && <>#{quote.official_observation_id}</>}</>}
      {"evidence_id" in quote && quote.evidence_id !== "0" && <> · {tr("data-menu-fx-proof")} #{quote.evidence_id}</>}
    </div>
    {"selection_reason" in quote && quote.selection_reason && <p className="text-xs">{quote.selection_reason}</p>}
  </>;
}

export function RateChanges({ changes }: { changes: RateChange[] }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  return changes.map((change) => <section key={JSON.stringify([change.table_name, change.id, change.rate_column, change.amount_column])} className="space-y-2 border-t pt-2">
    <h4 className="font-medium">{change.table_name} #{change.id} · {change.rate_column}{change.amount_column && <> · {change.amount_column}</>}</h4>
    <dl className="grid gap-3 sm:grid-cols-2">
      <div><dt className="text-muted-foreground">{tr("inventory-before")}</dt><dd><Quote quote={change.before ?? change.before_rate} waiting={change.before_waiting} /></dd></div>
      <div><dt className="text-muted-foreground">{tr("inventory-after")}</dt><dd><Quote quote={change.after ?? change.after_rate} waiting={change.waiting} /></dd></div>
    </dl>
  </section>);
}
