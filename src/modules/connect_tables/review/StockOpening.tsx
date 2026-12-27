import { useEffect, useState, useSyncExternalStore } from "react";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { connectApi, OpeningState, type OpeningRequest, type OpeningReview } from "../api";

const reasons: Partial<Record<OpeningState, string>> = {
  [OpeningState.Negative]: "connect-opening-negative",
  [OpeningState.Reserved]: "connect-opening-reserved",
  [OpeningState.Occupied]: "connect-opening-occupied",
  [OpeningState.Broken]: "connect-opening-broken",
  [OpeningState.SourceNegative]: "connect-opening-source-negative",
  [OpeningState.InvalidCost]: "connect-opening-invalid-cost",
  [OpeningState.MissingNumber]: "connect-opening-missing-number",
  [OpeningState.AverageRequired]: "connect-opening-average-required",
};

export function StockOpening({ profile, period }: { profile: string; period: string }) {
  const [names, setNames] = useState<string[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void connectApi.list(profile).then(({ connections }) => {
      if (active) setNames(connections.filter(item => item.opening).map(item => item.name));
    }, cause => { if (active) setError(translateError(cause)); });
    return () => { active = false; };
  }, [profile]);
  if (error) return <ErrorAlert>{error}</ErrorAlert>;
  return names.map(connection => <OpeningButton key={connection} multiple={names.length > 1}
    request={{ profile, period: Number(period), connection }} />);
}

function OpeningButton({ request, multiple }: { request: OpeningRequest; multiple: boolean }) {
  useTranslation();
  const order = useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [review, setReview] = useState<OpeningReview>();
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  async function preview() {
    setBusy(true);
    setSaved(false);
    setError("");
    setSelected([]);
    try {
      setReview(await connectApi.previewOpening(request));
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!review) return;
    setBusy(true);
    setError("");
    try {
      await connectApi.saveOpening(request, review.digest, selected);
      setSaved(true);
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      // A lost response can mean the save succeeded. Always review afresh.
      setReview(undefined);
      setBusy(false);
    }
  }

  return <section className="space-y-3 border-t pt-4" aria-busy={busy}>
    {!review && <Button disabled={busy} onClick={() => void preview()}>
      {tr("connect-opening-open")}{multiple && ` · ${request.connection}`}
    </Button>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {saved && <FeedbackAlert tone="success">{tr("connect-opening-saved")}</FeedbackAlert>}
    {review && <>
      <h3 className="font-medium">{review.previous_profile} → {review.label} · {formatTemporal(review.date, order)}</h3>
      {!review.lines.length ? <FeedbackAlert>{tr("connect-opening-empty")}</FeedbackAlert> : <>
        {review.corrections && <p className="text-sm">{tr("connect-opening-select")}</p>}
        <div className="max-h-96 overflow-auto rounded-md border">
          <Table>
            <TableHeader><TableRow>
              <TableHead>{tr("connect-opening-card")}</TableHead>
              <TableHead>{tr("connect-opening-goods")}</TableHead>
              <TableHead>{tr("connect-opening-batch")}</TableHead>
              <TableHead className="text-right">{tr("connect-opening-quantity")}</TableHead>
              <TableHead className="text-right">{tr("connect-opening-cost")}</TableHead>
            </TableRow></TableHeader>
            <TableBody>{review.lines.map(line => {
              const blocked = line.state !== OpeningState.Add && line.state !== OpeningState.Correct;
              const reason = reasons[line.state];
              return <TableRow key={line.source_row}>
                <TableCell>
                  <label className="flex items-center gap-2">
                    {review.corrections && <input type="checkbox" disabled={busy || blocked}
                      checked={selected.includes(line.source_row)}
                      onChange={() => setSelected(items => items.includes(line.source_row)
                        ? items.filter(n => n !== line.source_row) : [...items, line.source_row])} />}
                    {line.number}
                  </label>
                  {review.corrections && line.state === OpeningState.Add && tr("connect-opening-new")}
                  {reason && <span className="text-destructive-text">{tr(reason)}</span>}
                </TableCell>
                <TableCell>{line.goods}</TableCell>
                <TableCell>{line.batch}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {line.previous_quantity && `${line.previous_quantity} → `}{line.quantity}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {line.previous_cost && line.cost && line.previous_cost.amount !== line.cost.amount && `${line.previous_cost.amount} → `}
                  {line.cost?.amount} {line.cost?.currency}
                </TableCell>
              </TableRow>;
            })}</TableBody>
          </Table>
        </div>
        <p className="text-right font-medium">{review.corrections
          ? tr("connect-opening-selected", { count: selected.length })
          : tr("connect-opening-total", { count: review.lines.length, amount: review.total?.amount ?? "", currency: review.total?.currency ?? "" })}</p>
      </>}
      {!review.corrections && review.left_out > 0 && <p className="text-right text-sm text-muted-foreground">
        {tr("connect-opening-left-out", { count: review.left_out })}
      </p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={() => setReview(undefined)}>{tr("common-cancel")}</Button>
        {!!review.lines.length && <Button disabled={busy || (review.corrections && !selected.length)} onClick={() => void save()}>{tr("common-save")}</Button>}
      </div>
    </>}
  </section>;
}
