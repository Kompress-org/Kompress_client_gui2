import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { translate as tr } from "@/i18n";
import { UnderlyingCopies, ValueChanges } from "./LedgerChanges";
import { RateChanges } from "@/modules/exchange_rates/components/RateChanges";
import {
  duplicateCounts, initialDuplicateOptions, movementDelta, type DuplicateMovement, type DuplicateOptions, type DuplicatePreview,
} from "@/records/lib/recordDuplicate";
import { hasRecordDraft } from "@/records/lib/rowKey";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatFieldValue, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { formatError } from "@/shared/utils/utils";
import { useWorkspace } from "@/workspace/store";

type LoadPreview = (options: DuplicateOptions) => Promise<DuplicatePreview>;
type Choice = { options: DuplicateOptions; preview: DuplicatePreview } | null;

function movementText({ value, effective_on }: DuplicateMovement) {
  if ("Boolean" in value) return tr(value.Boolean ? "common-yes" : "common-no");
  if ("Text" in value) return effective_on ? `${value.Text} · ${formatFieldValue(effective_on, "date")}` : value.Text;
  return movementDelta(value);
}

function DuplicateRecordDialog({ profile, initial, load, choose }: {
  profile: string; initial: DuplicatePreview; load: LoadPreview; choose: (choice: Choice) => void;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [review, setReview] = useState({ options: initialDuplicateOptions, preview: initial });
  const [pending, setPending] = useState<DuplicateOptions>();
  const [failure, setFailure] = useState<{ options: DuplicateOptions; message: string }>();
  const { preview, options } = review;
  const buffers = useWorkspace(state => state.recordBuffers);
  const draft = preview.rows.find(row => hasRecordDraft(buffers, profile, row.table_name, row.id));
  const changed = preview.rows.filter(row => row.changes.length || row.underlying_copies?.length || row.conversions.length);
  const hasRates = preview.rows.some(row => row.conversions.length > 0);
  const counts = duplicateCounts(preview);
  const posting = preview.rows.filter(row => row.movements.length);
  const movementCount = posting.reduce((sum, row) => sum + row.movements.length, 0);

  async function update(next: DuplicateOptions) {
    if (pending) return;
    setPending(next);
    setFailure(undefined);
    try {
      const result = await load(next);
      setReview({ options: next, preview: result });
    } catch (reason) {
      setFailure({ options: next, message: formatError(reason) });
    } finally {
      setPending(undefined);
    }
  }

  return <Dialog open onOpenChange={open => { if (!open) choose(null); }}>
    <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-3xl">
      <DialogHeader>
        <DialogTitle>{tr("record-duplicate-review")}</DialogTitle>
        <DialogDescription>{tr("record-duplicate-total", { count: preview.rows.length })}</DialogDescription>
      </DialogHeader>
      <div className="min-h-0 space-y-3 overflow-y-auto text-sm" aria-busy={!!pending}>
        <ul className="divide-y rounded-md border px-3">
          {Array.from(counts, ([table, count]) => (
            <li key={table} className="flex justify-between gap-2 py-2">
              <span className="min-w-0 [overflow-wrap:anywhere]">{table}</span>
              <span className="font-medium tabular-nums">{count}</span>
            </li>
          ))}
        </ul>
        {(preview.omitted.length > 0 || options.include_posting_children) && (
          <section className="space-y-2 rounded-md border p-3">
            {preview.omitted.length > 0 && <>
              <h3 className="font-medium">{tr("record-duplicate-omitted")}</h3>
              <ul>
                {preview.omitted.map(({ table_name, count }) => (
                  <li key={table_name} className="flex justify-between gap-2 [overflow-wrap:anywhere]">
                    <span>{table_name}</span><span className="tabular-nums">{count}</span>
                  </li>
                ))}
              </ul>
              <p className="text-muted-foreground">{tr("record-duplicate-branches")}</p>
            </>}
            <label className="flex cursor-pointer items-start gap-2 font-medium">
              <Checkbox className="mt-0.5" disabled={!!pending} checked={(pending ?? options).include_posting_children}
                onCheckedChange={checked => update({ ...options, include_posting_children: checked === true })} />
              {tr("record-duplicate-include")}
            </label>
          </section>
        )}
        {draft && <FeedbackAlert tone="warning">
          {tr("record-lookup-draft", { table: draft.table_name, id: draft.id })}
        </FeedbackAlert>}
        {(preview.can_refresh_copied || options.refresh_copied) && <section className="space-y-2">
          <label className="flex cursor-pointer items-start gap-2 font-medium">
            <Checkbox className="mt-0.5" disabled={!!pending} checked={(pending ?? options).refresh_copied}
              onCheckedChange={checked => update({ ...options, refresh_copied: checked === true })} />
            {tr(hasRates ? "fx-duplicate-current" : "record-duplicate-current")}
          </label>
          {hasRates && <p className="text-muted-foreground">{tr("fx-duplicate-rate-help")}</p>}
        </section>}
        {(changed.length > 0 || preview.can_refresh_copied) && <p className="text-muted-foreground">
          {tr("record-duplicate-original")}
        </p>}
        {changed.map(row => (
          <section key={JSON.stringify([row.table_name, row.id])} className="min-w-0 rounded-md border p-3">
            <h3 className="mb-1 font-medium [overflow-wrap:anywhere]">{row.table_name} #{row.id}</h3>
            <ValueChanges changes={row.changes} />
            <UnderlyingCopies changes={row.underlying_copies} />
            <RateChanges changes={row.conversions} />
          </section>
        ))}
        {failure && <FeedbackAlert tone="error">
          <p>{failure.message}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => update(initialDuplicateOptions)}>
              {tr("common-back")}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => update(failure.options)}>
              {tr("common-retry")}
            </Button>
          </div>
        </FeedbackAlert>}
        {!failure && <div aria-live="polite">
          {pending ? <p>{tr("common-loading")}</p> : movementCount === 0 ?
            <p className="text-muted-foreground">{tr("record-duplicate-no-movements")}</p> :
            <FeedbackAlert tone="warning">
              <p className="font-medium">{tr("record-duplicate-postings", { count: movementCount })}</p>
              {posting.map(row => (
                <section key={JSON.stringify([row.table_name, row.id])} className="mt-2 w-full">
                  <h3 className="font-medium">{row.table_name} #{row.id}</h3>
                  <ul>
                    {row.movements.map((movement, index) => (
                      <li key={index} className="flex flex-wrap justify-between gap-x-3 py-0.5">
                        <span>{movement.target_id === null
                          ? tr("record-duplicate-new-owner", { table: movement.table_name })
                          : `${movement.table_name} #${movement.target_id}`} · {movement.column}</span>
                        <strong className="tabular-nums">{movementText(movement)}</strong>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </FeedbackAlert>}
        </div>}
      </div>
      <DialogFooter className="flex-wrap">
        <Button type="button" variant="outline" onClick={() => choose(null)}>{tr("common-cancel")}</Button>
        <Button type="button" disabled={!!draft || !!pending || !!failure || !preview.preview_token || !preview.rows.length}
          onClick={() => choose(review)}>
          {movementCount ? tr("record-duplicate-confirm-post") : tr("record-duplicate-confirm")}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

export function useDuplicateReview(profile: string, active: boolean) {
  const [dialog, setDialog] = useState<{ initial: DuplicatePreview; load: LoadPreview }>();
  const pending = useRef<((choice: Choice) => void) | null>(null);
  const session = useRef<symbol | undefined>(undefined);

  useEffect(() => {
    session.current = active ? Symbol() : undefined;
    setDialog(undefined);
    return () => {
      session.current = undefined;
      pending.current?.(null);
      pending.current = null;
    };
  }, [active, profile]);

  async function review(load: LoadPreview): Promise<Choice> {
    const current = session.current;
    if (!current || pending.current) return null;
    const initial = await load(initialDuplicateOptions);
    if (session.current !== current || pending.current || !initial.preview_token || !initial.rows.length) return null;
    return new Promise<Choice>(resolve => {
      pending.current = resolve;
      setDialog({ initial, load });
    });
  }

  function choose(choice: Choice) {
    if (choice?.preview.rows.some(row => hasRecordDraft(useWorkspace.getState().recordBuffers, profile, row.table_name, row.id))) return;
    pending.current?.(choice);
    pending.current = null;
    setDialog(undefined);
  }

  return { review, dialog: active && dialog && <DuplicateRecordDialog profile={profile} {...dialog} choose={choose} /> };
}
