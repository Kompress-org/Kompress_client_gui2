import { displayRecordCell as display } from "../lib/displayRecordCell";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { translate as tr, translateError } from "@/i18n";
import { recordsApi, type LookupRestorePreview } from "@/records/api";
import { RecordValueComparison } from "@/records/components/RecordModals";
import { RecordSelectionDialog } from "@/records/components/RecordSelectionDialog";
import { hasRecordDraft } from "@/records/lib/rowKey";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { useWorkspace } from "@/workspace/store";

const MAX_SELECTION = 500;
const PAGE_SIZE = 20;

export function LookupRestoreDialog({ profile, table, recordId, initialPreview, disabled, onClose, onSaving, onRestored }: {
  profile: string; table: string; recordId: string; disabled: boolean;
  initialPreview?: LookupRestorePreview;
  onClose: () => void; onSaving: (saving: boolean) => void; onRestored: () => void;
}) {
  const [selected, setSelected] = useState<Record<string, string>>({ [recordId]: "" });
  const ids = useMemo(() => Object.keys(selected), [selected]);
  const [picking, setPicking] = useState(false);
  const [page, setPage] = useState(0);
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [preview, setPreview] = useState<LookupRestorePreview | null>(initialPreview ?? null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const applying = useRef(false);
  const buffers = useWorkspace(state => state.recordBuffers);
  const rows = preview?.rows ?? [];
  const draft = rows.find(row => hasRecordDraft(buffers, profile, row.table_name, row.id));
  const results = preview?.results ?? [];
  const pages = Math.ceil((rows.length + results.length) / PAGE_SIZE);
  const start = page * PAGE_SIZE;
  const end = start + PAGE_SIZE;
  const calculated = results.slice(Math.max(0, start - rows.length), Math.max(0, end - rows.length));

  useEffect(() => {
    if (preview) return;
    let current = true;
    recordsApi.previewLookupRestore(profile, table, ids)
      .then(result => { if (current) setPreview(result); })
      .catch(cause => { if (current) setError(translateError(cause)); });
    return () => { current = false; };
  }, [profile, table, ids]);

  function review(selection: Record<string, string>) {
    setPage(0);
    setPreview(null);
    setError("");
    setSelected({ ...selection });
  }

  async function restore() {
    if (disabled || applying.current || !preview?.preview_token || !rows.length || draft) return;
    const currentBuffers = useWorkspace.getState().recordBuffers;
    if (rows.some(row => hasRecordDraft(currentBuffers, profile, row.table_name, row.id))) return;
    applying.current = true;
    setSaving(true);
    onSaving(true);
    try {
      const result = await recordsApi.restoreLookups(profile, table, ids, preview.preview_token);
      toast.success(tr("record-lookup-restored", { count: result.rows.length }));
      onRestored();
    } catch (cause) {
      // The record or its source may have changed. Never reuse an earlier approval.
      setPreview(null);
      setError(translateError(cause));
    } finally {
      applying.current = false;
      setSaving(false);
      onSaving(false);
    }
  }

  function comparison(row: LookupRestorePreview["rows"][number]) {
    return (
      <section key={JSON.stringify([row.table_name, row.id])} className="min-w-0 rounded-md border p-3">
        <h3 className="mb-1 text-sm font-medium [overflow-wrap:anywhere]">{row.table_name} #{row.id}</h3>
        {row.changes.length ? <RecordValueComparison values={row.changes.map(change => ({
          column: change.column, saved: display(change.before, change.field_type, change.before_label), latest: display(change.after, change.field_type, change.after_label),
        }))} /> : <p className="text-sm text-muted-foreground">{tr("record-lookup-unchanged")}</p>}
      </section>
    );
  }

  if (picking) return <RecordSelectionDialog open onOpenChange={setPicking} profile={profile} table={table}
    title={tr("record-lookup-select")} description={tr("record-lookup-select-help", { limit: MAX_SELECTION })}
    limit={MAX_SELECTION} required selected={selected} onApply={review} />;

  return <Dialog open onOpenChange={open => { if (!open && !applying.current) onClose(); }}>
    <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-3xl" showCloseButton={!saving}>
      <DialogHeader>
        <DialogTitle>{tr("record-lookup-restore")}</DialogTitle>
        <DialogDescription>{tr("record-lookup-explain")}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="min-w-0 [overflow-wrap:anywhere]">{profile} / {table} · {ids.length === 1
          ? `#${ids[0]}` : tr("admin-reindex-selection-count", { count: ids.length })}</span>
        <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setPicking(true)}>
          {tr("record-lookup-select")}
        </Button>
      </div>
      <div key={page} className="min-h-0 space-y-3 overflow-y-auto" aria-live="polite">
        {error && <ErrorAlert>{error}</ErrorAlert>}
        {!preview && !error && <LoadingStatus label={tr("msg-working")} />}
        {preview && preview.skipped_count > 0 &&
          <FeedbackAlert tone="warning">{tr("record-lookup-skipped", { count: preview.skipped_count })}</FeedbackAlert>}
        {preview && !rows.length && <FeedbackAlert>{tr("record-lookup-empty")}</FeedbackAlert>}
        {!saving && draft && <FeedbackAlert tone="warning">
          {tr("record-lookup-draft", { table: draft.table_name, id: draft.id })}
        </FeedbackAlert>}
        {rows.slice(start, end).map(comparison)}
        {calculated.length > 0 && <>
          <h2 className="text-sm font-semibold">{tr("record-lookup-results")}</h2>
          {calculated.map(comparison)}
        </>}
      </div>
      {pages > 1 && <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Button type="button" size="sm" variant="outline" disabled={!page || saving} onClick={() => setPage(page - 1)}>{tr("admin-reindex-previous-page")}</Button>
        {tr("admin-reindex-page", { page: page + 1, pages })}
        <Button type="button" size="sm" variant="outline" disabled={page + 1 >= pages || saving} onClick={() => setPage(page + 1)}>{tr("admin-reindex-next-page")}</Button>
      </div>}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={saving} onClick={onClose}>{tr(rows.length ? "record-lookup-keep" : "common-cancel")}</Button>
        {error ? <Button type="button" onClick={() => review(selected)}>{tr("record-lookup-retry")}</Button>
          : rows.length > 0 && <Button type="button" disabled={saving || disabled || !!draft || !preview?.preview_token}
              onClick={() => void restore()}>
              {saving ? tr("msg-working") : tr("record-lookup-confirm", { count: rows.length })}
            </Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
