import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { translate as tr, translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { formatFieldValue } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import type { RecordPoint } from "./timelineFields";

type Preview = {
  previewToken: string;
  changes: { column: string; fieldType: string; before: string | null; after: string | null }[];
};

export function RestoreVersion({ profile, point, disabled, onRestored }: {
  profile: string; point: RecordPoint; disabled: boolean; onRestored: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");

  async function review() {
    setOpen(true);
    setBusy(true);
    setError("");
    setPreview(undefined);
    try {
      setPreview(await invoke<Preview>("preview_row_restore", { profile, ...point }));
    } catch (reason) {
      setError(translateError(reason));
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    if (busy || disabled || !preview?.previewToken || !preview.changes.length) return;
    setBusy(true);
    try {
      await invoke("restore_row_version", { profile, ...point, previewToken: preview.previewToken });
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
      <Button type="button" size="sm" variant="outline" disabled={disabled || busy} onClick={review}>
        <RotateCcw /> {tr("row-history-restore")}
      </Button>
      <Dialog open={open} onOpenChange={(value) => { if (!busy) setOpen(value); }}>
        <DialogContent className="sm:max-w-2xl" showCloseButton={!busy}>
          <DialogHeader>
            <DialogTitle>{tr("row-history-restore")} · {point.table} #{point.id} · {tr("dynamic-v-version", { version: point.version })}</DialogTitle>
            <DialogDescription>{tr("row-history-restore-scope")}</DialogDescription>
          </DialogHeader>
          {error && <ErrorAlert>{error}</ErrorAlert>}
          {busy && !preview && <p className="text-sm text-muted-foreground">{tr("common-loading")}</p>}
          {preview && (preview.changes.length ? (
            <table className="w-full table-fixed text-left text-sm [overflow-wrap:anywhere]">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="p-2">{tr("row-history-field")}</th>
                  <th className="p-2">{tr("row-history-current")}</th>
                  <th className="p-2">{tr("row-history-after")}</th>
                </tr>
              </thead>
              <tbody>
                {preview.changes.map(({ column, fieldType, before, after }) => (
                  <tr key={column} className="border-b align-top">
                    <th scope="row" className="p-2 font-medium">{column}</th>
                    <td className="whitespace-pre-wrap p-2 text-muted-foreground">{before == null ? "—" : formatFieldValue(before, fieldType)}</td>
                    <td className="whitespace-pre-wrap p-2">{after == null ? "—" : formatFieldValue(after, fieldType)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="text-sm">{tr("row-history-no-changes")}</p>)}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>{tr("common-cancel")}</Button>
            {error && <Button type="button" disabled={busy || disabled} onClick={review}>{tr("common-refresh")}</Button>}
            {!!preview?.changes.length && (
              <Button type="button" disabled={busy || disabled || !preview.previewToken} onClick={restore}>
                {busy ? tr("common-loading") : tr("row-history-confirm")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
