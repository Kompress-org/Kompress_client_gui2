import { useEffect, useState, useSyncExternalStore } from "react";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { exchangeRatesApi } from "../api";
import { changedRatios, type ChangedRate } from "../changedRates";

/** Tells an open record that a rate it uses was corrected. The amounts change only after a review. */
export function ChangedRates({ profile, table, id, rowRevision, dataRevision, dirty, canUpdate, disabled, onReview }: {
  profile: string; table: string; id: string; rowRevision: string; dataRevision: number;
  dirty: boolean; canUpdate: boolean; disabled: boolean; onReview: (rateColumn: string) => void;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const [loaded, setLoaded] = useState<{ rowRevision: string; rates: ChangedRate[] } | null>(null);
  useEffect(() => {
    let active = true;
    exchangeRatesApi.listChangedRates(profile, table, id)
      .then(({ rates }) => { if (active) setLoaded({ rowRevision, rates }); })
      // The notice is only extra information. The record works without it.
      .catch(() => { if (active) setLoaded(null); });
    return () => { active = false; };
  }, [profile, table, id, rowRevision, dataRevision]);

  const rates = loaded?.rowRevision === rowRevision ? loaded.rates : [];
  if (!rates.length) return null;
  return <div className="shrink-0 px-4 py-2" aria-live="polite">
    <FeedbackAlert tone="warning" descriptionClassName="space-y-2">
      {rates.map(rate => <div key={rate.rate_column} className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {rates.length > 1 && <strong>{rate.rate_column} · </strong>}
          {tr("fx-changed-rate", { date: formatTemporal(rate.used.conversion_basis_date), ...changedRatios(rate, formatTemporal) })}
          {!rate.refreshable && <> {tr("fx-changed-kept")}</>}
        </span>
        {rate.refreshable && canUpdate && <Button type="button" size="sm" variant="outline" disabled={disabled}
          onClick={() => onReview(rate.rate_column)}>
          {tr(dirty ? "fx-refresh-review" : "fx-changed-review")}
        </Button>}
      </div>)}
    </FeedbackAlert>
  </div>;
}
