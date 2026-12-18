import { useState, useSyncExternalStore } from "react";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { translate as tr, translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { displayRecordCell } from "../lib/displayRecordCell";
import type { RecordCell, RecordFieldKind } from "../lib/recordCell";
import { getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import type { RecordPoint } from "./timelineFields";
import { Checkbox } from "@/shared/ui/checkbox";
import { useWorkspace } from "@/workspace/store";
import { hasRecordDraft } from "@/records/lib/rowKey";
import { canRestore, type RestoreChange, type RestoreCopy, type RestorePreview } from "./restoreReview";

function RestoreValue({ value, type, copy }: { value: RecordCell | null; type: RecordFieldKind; copy: RestoreCopy | null }) {
  const display = (amount: RecordCell | null) => displayRecordCell(amount, type);
  return <>
    {display(value)}
    {copy && <div className="space-y-0.5 pt-1 text-xs text-muted-foreground">
      {copy.overridden && <div>{tr("copied-fields-manual")}</div>}
      {copy.overridden && <div>{tr("copied-fields-saved-copy")} · {display(copy.underlying)}</div>}
      <div>#{copy.id} · {tr("dynamic-v-version", { version: copy.version })}</div>
      {copy.entry && <div>{tr("copied-fields-movement", { id: copy.entry })}</div>}
    </div>}
  </>;
}

function Changes({ changes }: { changes: RestoreChange[] }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  if (!changes.length) return <p className="text-sm text-muted-foreground">{tr("row-history-no-changes")}</p>;
  return (
    <table className="w-full table-fixed text-left text-sm [overflow-wrap:anywhere]">
      <thead>
        <tr className="border-b text-xs text-muted-foreground">
          <th className="p-2">{tr("row-history-field")}</th>
          <th className="p-2">{tr("row-history-current")}</th>
          <th className="p-2">{tr("row-history-after")}</th>
        </tr>
      </thead>
      <tbody>
        {changes.map(({ column, fieldType, before, after, sourceChanged, copyBefore, copyAfter }) => (
          <tr key={column} className="border-b align-top">
            <th scope="row" className="p-2 font-medium">
              {column}
              {sourceChanged && <span className="block text-xs text-muted-foreground">{tr("row-history-source-changed")}</span>}
            </th>
            <td className="whitespace-pre-wrap p-2 text-muted-foreground"><RestoreValue value={before} type={fieldType} copy={copyBefore} /></td>
            <td className="whitespace-pre-wrap p-2"><RestoreValue value={after} type={fieldType} copy={copyAfter} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function RestoreVersion({ profile, point, disabled, onRestored }: {
  profile: string; point: RecordPoint; disabled: boolean; onRestored: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<RestorePreview>();
  const [includeOwned, setIncludeOwned] = useState(false);
  const buffers = useWorkspace(state => state.recordBuffers);
  const draft = preview?.items.find(item => hasRecordDraft(buffers, profile, item.table, item.id));
  const [error, setError] = useState("");

  async function review(withItems: boolean) {
    setIncludeOwned(withItems);
    setOpen(true);
    setBusy(true);
    setError("");
    setPreview(undefined);
    try {
      setPreview(await invoke<RestorePreview>("preview_row_restore", { profile, ...point, includeOwned: withItems }));
    } catch (reason) {
      setError(translateError(reason));
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    if (busy || disabled || !preview || !canRestore(preview, includeOwned)) return;
    if (preview.items.some(item => hasRecordDraft(useWorkspace.getState().recordBuffers, profile, item.table, item.id))) return;
    setBusy(true);
    try {
      await invoke("restore_row_version", { profile, ...point, includeOwned, previewToken: preview.previewToken });
    } catch (reason) {
      setError(translateError(reason));
      setPreview(undefined);
      return;
    } finally {
      setBusy(false);
    }
    setOpen(false);
    toast.success(tr("row-history-restored"));
    onRestored(point.id);
  }

  return (
    <>
      <Button type="button" size="sm" variant="outline" disabled={disabled || busy} onClick={() => review(false)}>
        <RotateCcw /> {tr("row-history-restore")}
      </Button>
      <Dialog open={open} onOpenChange={(value) => { if (!busy) setOpen(value); }}>
        <DialogContent className="sm:max-w-2xl" showCloseButton={!busy}>
          <DialogHeader>
            <DialogTitle>{tr("row-history-restore")} · {point.table} #{point.id} · {tr("dynamic-v-version", { version: point.version })}</DialogTitle>
            <DialogDescription>{tr("row-history-restore-scope")}</DialogDescription>
          </DialogHeader>
          <label className="flex items-center gap-2 text-sm font-medium">
            <Checkbox disabled={busy} checked={includeOwned} onCheckedChange={checked => review(checked === true)} />
            {tr("row-history-restore-items")}
          </label>
          {draft && <ErrorAlert>{tr("record-lookup-draft", { table: draft.table, id: draft.id })}</ErrorAlert>}
          {error && <ErrorAlert>{error}</ErrorAlert>}
          {busy && !preview && <p className="text-sm text-muted-foreground">{tr("common-loading")}</p>}
          {preview && <div className="max-h-[50dvh] space-y-3 overflow-y-auto">
            <Changes changes={preview.changes} />
            {includeOwned && !preview.items.length && <p className="text-sm">{tr("row-history-no-items")}</p>}
            {preview.items.map(item => (
              <section key={JSON.stringify([item.table, item.id])} className="space-y-2 rounded-md border p-3">
                <h4 className="text-sm font-medium">
                  {item.table} #{item.id}
                  {item.version !== "0" && <> · {tr("dynamic-v-version", { version: item.version })}</>}
                </h4>
                {item.issue ? <ErrorAlert>
                  {tr(`row-history-item-${item.issue}`)}
                  {item.issue === "incompatible" && <ul className="list-disc pl-5">
                    {item.incompatibleColumns.map(column => <li key={column}>{column}</li>)}
                  </ul>}
                </ErrorAlert>
                  : <Changes changes={item.changes} />}
              </section>
            ))}
          </div>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>{tr("common-cancel")}</Button>
            {error && <Button type="button" disabled={busy || disabled} onClick={() => review(includeOwned)}>{tr("common-refresh")}</Button>}
            {canRestore(preview, includeOwned) && (
              <Button type="button" disabled={busy || disabled || !!draft} onClick={restore}>
                {busy ? tr("common-loading") : tr("row-history-confirm")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
