import { useEffect, useRef, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { recordsApi } from "@/records/api";
import { RecordChangeReview } from "@/records/components/RecordChangeReview";
import type { RecordChangePreview } from "@/records/lib/recordChanges";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { useWorkspace } from "@/workspace/store";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { approvedRefresh, refreshDraft, refreshRequest, type UsageRecord } from "../customRateUsage";

type Outcome = { state: "saved" | "skipped" } | { state: "failed"; error: string };
type ReviewProps = { rateId: string; version: string; onSaved: () => void };

/** Preview only the next record. A previous refresh may have changed a shared ledger or an owned item. */
export function RefreshUsageReview({ rows, onReload, onClose, ...props }: ReviewProps & {
  rows: UsageRecord[]; onReload: () => void; onClose: () => void;
}) {
  const [results, setResults] = useState<Outcome[]>([]);
  const current = rows[results.length];
  if (current) return <ReviewRecord key={current.key} {...props} row={current}
    position={results.length + 1} count={rows.length}
    onFinish={result => setResults(previous => [...previous, result])}
    onStop={result => setResults(rows.map<Outcome>((_, index) => results[index]
      ?? (index === results.length ? result : { state: "skipped" })))} />;

  return <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-2xl">
    <DialogHeader>
      <DialogTitle>{tr("fx-usage-results")}</DialogTitle>
      <DialogDescription>{tr("fx-usage-saved", {
        count: results.filter(result => result.state === "saved").length, total: rows.length,
      })}</DialogDescription>
    </DialogHeader>
    <ul className="min-h-0 divide-y overflow-y-auto text-sm [overflow-wrap:anywhere]" aria-live="polite">
      {results.map((result, index) => <li key={rows[index].key} className="flex flex-wrap justify-between gap-2 py-2">
        <strong>{rows[index].table_name} #{rows[index].record_id}</strong>
        {result.state === "failed" ? <span className="whitespace-pre-wrap text-destructive-text">{result.error}</span>
          : result.state === "saved" ? <span className="text-success-text">{tr("gui-saved")}</span>
          : <span className="text-muted-foreground">{tr("fx-usage-skipped")}</span>}
      </li>)}
    </ul>
    <DialogFooter>
      <Button type="button" variant="outline" onClick={onClose}>{tr("import-progress-done-close")}</Button>
      <Button type="button" onClick={onReload}>{tr("fx-usage-reload")}</Button>
    </DialogFooter>
  </DialogContent>;
}

function ReviewRecord({ row, position, count, rateId, version, onSaved, onFinish, onStop }: ReviewProps & {
  row: UsageRecord; position: number; count: number; onFinish: (result: Outcome) => void; onStop: (result: Outcome) => void;
}) {
  const session = useWorkspaceSession();
  const buffers = useWorkspace(state => state.recordBuffers);
  const profile = row.target.profile;
  const [preview, setPreview] = useState<RecordChangePreview>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const running = useRef(false);
  const draft = refreshDraft(buffers, row, rateId, preview);
  const guard = preview && approvedRefresh(row, rateId, version, preview);
  const blocked = preview?.ledgers.some(ledger => ledger.blocked_columns.length);
  const problem = error || (draft ? tr("record-lookup-draft", { table: draft.table_name, id: draft.id })
    : blocked ? tr("ledger-preview-blocked") : preview && !guard ? tr("fx-usage-stale") : "");
  const unsaved: Outcome = problem ? { state: "failed", error: problem } : { state: "skipped" };

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const workspace = useWorkspace.getState();
      if (!session?.isCurrent() || workspace.selectedProfile !== profile || refreshDraft(workspace.recordBuffers, row, rateId)) {
        setError(tr("fx-usage-stale"));
        return;
      }
      recordsApi.previewRecordChange(profile, row.table_name, row.record_id, {}, row.row_revision, null, null, refreshRequest(row))
        .then(result => { if (active) setPreview(result); })
        .catch(cause => { if (active) setError(translateError(cause)); });
    });
    return () => { active = false; };
  }, [session, profile, row, rateId]);

  async function save() {
    if (running.current || problem || !guard) return;
    const workspace = useWorkspace.getState();
    if (!session?.isCurrent() || workspace.selectedProfile !== profile || refreshDraft(workspace.recordBuffers, row, rateId, preview)) {
      setError(tr("fx-usage-stale"));
      return;
    }
    running.current = true;
    setSaving(true);
    try {
      const result = await recordsApi.updateRecord(profile, row.table_name, row.record_id, {}, row.row_revision, null, null, guard);
      if (!result.success || result.updated_id !== row.record_id) throw new Error(tr("fx-usage-stale"));
      if (session.isCurrent()) onSaved();
      onFinish({ state: "saved" });
    } catch (cause) {
      // Discard the token even if the transport could not confirm the write's outcome.
      setPreview(undefined);
      setError(tr("fx-usage-save-error", { message: translateError(cause) }));
      setSaving(false);
    }
  }

  return <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-3xl" showCloseButton={!saving}
    onEscapeKeyDown={event => { if (saving) event.preventDefault(); }}
    onInteractOutside={event => { if (saving) event.preventDefault(); }}>
    <DialogHeader>
      <DialogTitle className="pr-5">{tr("fx-review-title")} · {position} / {count}</DialogTitle>
      <DialogDescription className="[overflow-wrap:anywhere]">
        {profile} · {tr("conversion-saved-custom")} #{rateId} · {tr("dynamic-v-version", { version })}<br />
        {tr("fx-usage-confirm-help")}
      </DialogDescription>
    </DialogHeader>
    {problem && (!blocked || !!error || draft) && <ErrorAlert>{problem}</ErrorAlert>}
    {preview
      ? <RecordChangeReview table={row.table_name} moves={[{ ...preview, id: row.record_id, owner: null }]} />
      : <p role="status" className="text-sm [overflow-wrap:anywhere]">
          {row.table_name} #{row.record_id}{!problem && <> · {tr("common-loading")}</>}
        </p>}
    <DialogFooter>
      {position < count && <Button type="button" variant="ghost" className="sm:mr-auto" disabled={saving} onClick={() => onStop(unsaved)}>
        {tr("fx-usage-stop")}
      </Button>}
      <Button type="button" variant="outline" disabled={saving} onClick={() => onFinish(unsaved)}>
        {tr(problem ? "gui-next" : "fx-usage-skip")}
      </Button>
      <Button type="button" disabled={saving || !!problem || !guard} onClick={() => void save()}>
        {tr(saving ? "msg-working" : "fx-usage-confirm")}
      </Button>
    </DialogFooter>
  </DialogContent>;
}
