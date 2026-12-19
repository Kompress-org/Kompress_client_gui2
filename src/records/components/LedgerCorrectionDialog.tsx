import { displayRecordCell as display } from "../lib/displayRecordCell";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { translate as tr, translateError } from "@/i18n";
import { RecordPickDialog } from "@/records/components/RecordPickDialog";
import { UnderlyingCopies } from "./LedgerChanges";
import { RateChanges } from "@/modules/exchange_rates/components/RateChanges";
import { canConfirmCorrection, correctionLimit, samePosting, togglePosting, type Correction, type Posting } from "@/records/lib/ledgerCorrections";
import { movementDelta, type DuplicateMovement } from "@/records/lib/recordDuplicate";
import { hasRecordDraft } from "@/records/lib/rowKey";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { useWorkspace } from "@/workspace/store";

function effects(movements: DuplicateMovement[]) {
  return movements.map(({ column, value }) =>
    column + " " + ("Money" in value || "Decimal" in value ? movementDelta(value) : tr("record-lookup-unset")),
  ).join(" · ");
}

export function LedgerCorrectionDialog({ profile, table, id, onBusy, onClose, onChange }: {
  profile: string; table: string; id: string; onBusy: (busy: boolean) => void; onClose: () => void;
  onChange: (id?: string) => Promise<void>;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [page, setPage] = useState({ offset: 0 });
  const [entries, setEntries] = useState<{ rows: Posting[]; more: boolean }>();
  const [selected, setSelected] = useState<Posting[]>([]);
  const [destination, setDestination] = useState<{ id: string; label: string }>();
  const [picking, setPicking] = useState(false);
  const [preview, setPreview] = useState<Correction>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const buffers = useWorkspace(state => state.recordBuffers);
  const affected = [
    { table_name: table, id },
    ...(destination ? [{ table_name: table, id: destination.id }] : []),
    ...selected.map(item => item.source),
  ];
  const draft = affected.find(row => hasRecordDraft(buffers, profile, row.table_name, row.id));
  const same = destination?.id === id;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setEntries(undefined);
    invoke<{ rows: Posting[]; more: boolean }>("ledger_sources", { profile, table, id, offset: page.offset })
      .then(result => { if (active) setEntries(result); })
      .catch(cause => { if (active) setError(translateError(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [profile, table, id, page]);

  async function reviewOrApply() {
    if (running.current || !selected.length || !destination || same || loading
      || (preview && !canConfirmCorrection(preview))
      || affected.some(row => hasRecordDraft(useWorkspace.getState().recordBuffers, profile, row.table_name, row.id))) return;
    running.current = true;
    setSaving(true);
    setError("");
    if (preview) onBusy(true);
    try {
      const result = await invoke<Correction>("ledger_correction", {
        profile, table, id, destination: destination.id, selections: selected.map(item => item.source),
        confirmation: preview?.preview_token ?? null,
      });
      if (!preview) {
        setPreview(result);
        return;
      }
      onClose();
      toast.success(tr("correction-saved"));
      await onChange(id).catch(cause => toast.error(translateError(cause)));
    } catch (cause) {
      setError(translateError(cause));
      setPreview(undefined);
    } finally {
      running.current = false;
      setSaving(false);
      if (preview) onBusy(false);
    }
  }

  return <>
    <Dialog open onOpenChange={open => { if (!open && !running.current && !picking) onClose(); }}>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{tr(preview ? "correction-review" : "correction-move")}</DialogTitle>
          <DialogDescription>{table} #{id}{destination && " → #" + destination.id + " " + destination.label}</DialogDescription>
        </DialogHeader>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        {draft && !saving && <FeedbackAlert tone="warning">{tr("record-lookup-draft", { table: draft.table_name, id: draft.id })}</FeedbackAlert>}
        <div key={preview ? "review" : "select"} className="min-h-0 space-y-3 overflow-y-auto text-sm [overflow-wrap:anywhere]">
          {!preview ? <>
            <p>{tr("correction-help")}</p>
            <Button type="button" variant="outline" disabled={saving} onClick={() => setPicking(true)}>
              {tr("correction-destination")}
            </Button>
            {same && <ErrorAlert>{tr("correction-same")}</ErrorAlert>}
            <p className="font-medium">{tr("correction-selected", { count: selected.length, limit: correctionLimit })}</p>
            {loading && <span role="status">{tr("gui-working")}</span>}
            {entries && !entries.rows.length && <p>{tr("correction-empty")}</p>}
            {entries?.rows.map(item => {
              const { source } = item;
              const existing = selected.find(row => samePosting(row.source, source));
              const checked = existing?.source.link_column === source.link_column;
              return <label key={JSON.stringify(source)} className="flex cursor-pointer items-start gap-3 border-t py-2">
                <Checkbox className="mt-1" checked={checked}
                  disabled={saving || (!checked && (!!existing || selected.length >= correctionLimit))}
                  onCheckedChange={next => setSelected(rows => togglePosting(rows, item, next === true))} />
                <span><span className="block font-medium">{source.table_name} #{source.id} · {source.link_column}</span>
                  <span className="text-muted-foreground">{effects(item.movements)}</span>
                </span>
              </label>;
            })}
            <div className="flex flex-wrap gap-2">
              {page.offset > 0 && <Button type="button" size="sm" variant="outline" disabled={loading || saving}
                onClick={() => setPage({ offset: page.offset - 50 })}>{tr("common-back")}</Button>}
              {entries?.more && <Button type="button" size="sm" variant="outline" disabled={loading || saving}
                onClick={() => setPage({ offset: page.offset + 50 })}>{tr("correction-next")}</Button>}
              {error && <Button type="button" size="sm" variant="outline" disabled={loading || saving}
                onClick={() => { setSelected([]); setPage({ offset: 0 }); }}>{tr("common-refresh")}</Button>}
            </div>
          </> : <>
            <p>{tr("correction-consequence")}</p>
            {preview.balances.some(balance => balance.blocked) && <ErrorAlert>{tr("correction-blocked")}</ErrorAlert>}
            {preview.balances.map(balance =>
              <div key={JSON.stringify([balance.id, balance.column])}
                className={"flex flex-wrap justify-between gap-2 border-b pb-2 " + (balance.blocked ? "font-medium text-destructive" : "")}>
                <span>#{balance.id} · {balance.column}</span>
                <span className="tabular-nums">{display(balance.before)} → {display(balance.after)}
                  {balance.blocked && " · " + tr("correction-negative")}</span>
              </div>)}
            {preview.rows.map(row => {
              const original = selected.find(item => samePosting(item.source, row));
              return <section key={JSON.stringify([row.table_name, row.id])} className="space-y-2 rounded-md border p-3">
                <h3 className="font-medium">{row.table_name} #{row.id}</h3>
                {original && <p className="text-muted-foreground">
                  #{id} · {effects(original.movements)} → #{destination?.id} · {effects(row.movements)}
                </p>}
                <UnderlyingCopies changes={row.underlying_copies} />
                <RateChanges changes={row.conversions} />
                {row.changes.map(change => <p key={change.column}>
                  {change.column} · {display(change.before, change.field_type)} → {display(change.after, change.field_type)}
                </p>)}
              </section>;
            })}
          </>}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>{tr("common-cancel")}</Button>
          {preview && <Button type="button" variant="outline" disabled={saving} onClick={() => setPreview(undefined)}>
            {tr("correction-edit")}
          </Button>}
          <Button type="button" disabled={loading || saving || !!draft || !selected.length || !destination || same
            || (!!preview && !canConfirmCorrection(preview))} onClick={() => void reviewOrApply()}>
            {saving ? tr("gui-working") : preview ? tr("correction-confirm", { count: selected.length }) : tr("correction-review")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <RecordPickDialog open={picking} onOpenChange={setPicking} profile={profile} fieldName={table} targetTable={table}
      onChoose={(next, values) => setDestination({ id: next, label: values.join(" · ") })} />
  </>;
}
