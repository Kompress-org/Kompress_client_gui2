import { useEffect, useState, useSyncExternalStore } from "react";
import type { Permission } from "@/auth/authz";
import { translate as tr, translateError } from "@/i18n";
import type { ExactRecordTarget } from "@/records/lib/openExactRecord";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { exchangeRatesApi } from "../api";
import { WaitingReason, waitingRecords, type WaitingConversionsResponse } from "../waiting";

const reasons = {
  [WaitingReason.Publication]: "fx-wait-publication",
  [WaitingReason.Coverage]: "fx-wait-coverage",
  [WaitingReason.Unsupported]: "fx-wait-unsupported",
  [WaitingReason.MissingCustomRate]: "fx-wait-custom",
  [WaitingReason.Ready]: "fx-wait-ready",
  [WaitingReason.Owner]: "fx-wait-owner",
} satisfies Record<WaitingReason, string>;

export function WaitingConversions({ profile, permissions, onOpen }: {
  profile: string; permissions: Permission[]; onOpen: (target: ExactRecordTarget) => Promise<void>;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<WaitingConversionsResponse | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setData(null);
    setError("");
    exchangeRatesApi.listWaitingConversions(profile)
      .then((response) => { if (active) setData(response); })
      .catch((cause) => { if (active) setError(translateError(cause)); });
    return () => { active = false; };
  }, [profile, refresh]);
  const records = waitingRecords(profile, data?.rows ?? [], permissions);
  return <Card>
    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
      <CardTitle>{tr("fx-wait-title")}</CardTitle>
      <RefreshButton label={tr("msg-refresh")} loading={!data && !error} onRefresh={() => setRefresh((value) => value + 1)} />
    </CardHeader>
    <CardContent className="space-y-2 text-sm" aria-live="polite">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {!data && !error && <p>{tr("common-loading")}</p>}
      {data && !records.length && <p className="text-muted-foreground">{tr("fx-wait-empty")}</p>}
      {records.length > 0 && <ul className="max-h-72 divide-y overflow-auto">
        {records.map(({ target, amounts }) => (
          <li key={JSON.stringify([target.table, target.id])} className="flex flex-wrap items-start gap-x-4 gap-y-1 py-2">
            <Button type="button" className="h-auto whitespace-normal break-all p-0" variant="link" onClick={() => void onOpen(target)}>
              {target.table} #{target.id}
            </Button>
            <ul className="min-w-0 flex-1 basis-72 space-y-1">
              {amounts.map((row) => (
                <li key={JSON.stringify([row.rate_column, row.amount_column_name])} className="flex flex-wrap justify-between gap-x-3">
                  <span className="break-all">{row.rate_column} · {row.amount ? <>{row.amount_column_name} · {row.amount.amount} {row.amount.currency}</> : row.source_currency} → {row.target_currency}{row.date && <> · {formatTemporal(row.date)}</>}</span>
                  <span className={row.reason === WaitingReason.Ready ? "text-success-text" : "text-muted-foreground"}>
                    {tr(reasons[row.reason])}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>}
      {data?.has_more && <p className="text-muted-foreground">{tr("fx-wait-more")}</p>}
    </CardContent>
  </Card>;
}
