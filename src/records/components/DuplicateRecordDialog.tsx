import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { translate as tr } from "@/i18n";
import { RecordValueComparison } from "@/records/components/RecordModals";
import { duplicateCounts, type DuplicatePreview } from "@/records/lib/recordDuplicate";
import { hasRecordDraft } from "@/records/lib/rowKey";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatFieldValue, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { useWorkspace } from "@/workspace/store";

type Choice = "original" | "current" | null;

function display(value: string | null, type: string) {
  if (value === null) return tr("record-lookup-unset");
  return value === "" ? '""' : formatFieldValue(value, type.split("(")[0]);
}

function DuplicateRecordDialog({ profile, preview, choose }: {
  profile: string; preview: DuplicatePreview; choose: (choice: Choice) => void;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const buffers = useWorkspace(state => state.recordBuffers);
  const draft = preview.rows.find(row => hasRecordDraft(buffers, profile, row.table_name, row.id));
  const changed = preview.rows.filter(row => row.changes.length);
  const counts = duplicateCounts(preview);
  return <Dialog open onOpenChange={open => { if (!open) choose(null); }}>
    <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-3xl">
      <DialogHeader>
        <DialogTitle>{tr("record-duplicate-review")}</DialogTitle>
        <DialogDescription>{tr("record-duplicate-total", { count: preview.rows.length })}</DialogDescription>
      </DialogHeader>
      <div className="min-h-0 space-y-3 overflow-y-auto text-sm">
        <ul className="divide-y rounded-md border px-3">
          {Array.from(counts, ([table, count]) => (
            <li key={table} className="flex justify-between gap-2 py-2">
              <span className="min-w-0 [overflow-wrap:anywhere]">{table}</span>
              <span className="font-medium tabular-nums">{count}</span>
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground">{tr("record-duplicate-effects")}</p>
        {draft && <FeedbackAlert tone="warning">
          {tr("record-lookup-draft", { table: draft.table_name, id: draft.id })}
        </FeedbackAlert>}
        {changed.length > 0 && <p>{tr("record-duplicate-changes")}</p>}
        {changed.map(row => (
          <section key={JSON.stringify([row.table_name, row.id])} className="min-w-0 rounded-md border p-3">
            <h3 className="mb-1 font-medium [overflow-wrap:anywhere]">{row.table_name} #{row.id}</h3>
            <RecordValueComparison values={row.changes.map(change => ({
              column: change.column, saved: display(change.before, change.field_type), latest: display(change.after, change.field_type),
            }))} />
          </section>
        ))}
      </div>
      <DialogFooter className="flex-wrap">
        <Button type="button" variant="outline" onClick={() => choose(null)}>{tr("common-cancel")}</Button>
        {changed.length > 0 && <Button type="button" variant="outline" disabled={!!draft} onClick={() => choose("current")}>
          {tr("record-duplicate-current")}
        </Button>}
        <Button type="button" disabled={!!draft} onClick={() => choose("original")}>
          {changed.length ? tr("record-duplicate-original") : tr("record-duplicate-confirm")}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

export function useDuplicateReview(profile: string, active: boolean) {
  const [preview, setPreview] = useState<DuplicatePreview>();
  const pending = useRef<((choice: Choice) => void) | null>(null);
  const available = useRef(false);

  useEffect(() => {
    available.current = active;
    if (!active) setPreview(undefined);
    return () => {
      available.current = false;
      pending.current?.(null);
      pending.current = null;
    };
  }, [active, profile]);

  function review(next: DuplicatePreview): Promise<Choice> {
    if (!available.current || pending.current || !next.preview_token || !next.rows.length) return Promise.resolve(null);
    return new Promise<Choice>(resolve => {
      pending.current = resolve;
      setPreview(next);
    });
  }

  function choose(choice: Choice) {
    if (choice && preview?.rows.some(row => hasRecordDraft(useWorkspace.getState().recordBuffers, profile, row.table_name, row.id))) return;
    pending.current?.(choice);
    pending.current = null;
    setPreview(undefined);
  }

  return { review, dialog: active && preview && <DuplicateRecordDialog profile={profile} preview={preview} choose={choose} /> };
}
