import { displayRecordCell as display } from "../lib/displayRecordCell";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { translate as tr, translateError } from "@/i18n";
import { SnapshotGraph } from "@/records/history/versions/SnapshotGraph";
import { copiedSource } from "@/records/history/versions/sources";
import type { VersionMember } from "@/records/history/versions/versionGraph";
import { isCompanyTable } from "@/records/lib/companies";
import { canApplyCopiedFields, chooseCopiedField, isStaleCopy, type CopiedChoice, type CopiedField, type CopiedPreview, type CopiedSelection } from "@/records/lib/copiedFields";
import { hasRecordDraft } from "@/records/lib/rowKey";
import { copiedResets } from "@/records/lib/overrideResets";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { useWorkspace } from "@/workspace/store";
import { RecordChanges, sourcePosition, ValueChanges } from "./LedgerChanges";

const overrideChoices: CopiedChoice[] = ["keep", "refresh", "reset_override", "refresh_replace_override"];
const staleChoices: CopiedChoice[] = ["keep", "refresh", "keep_as_manual"];

function choiceLabel(choice: CopiedChoice, manual: boolean) {
  switch (choice) {
    case "keep": return tr(manual ? "registry-keep" : "copied-fields-unchanged");
    case "refresh": return tr(manual ? "copied-fields-refresh-keep" : "gui-refresh");
    case "reset_override": return tr("copied-fields-reset");
    case "refresh_replace_override": return tr("copied-fields-replace");
    case "keep_as_manual": return tr("record-keep-manual");
  }
}

/** One copied field with its values, and the choices it allows. */
export function FieldChoice({ field, choice, reviewing, saving, onSelect, onOpen }: {
  field: CopiedField; choice: CopiedChoice; reviewing: boolean; saving: boolean;
  onSelect?: (choice: CopiedChoice) => void; onOpen?: () => void;
}) {
  const manual = field.manual != null;
  const company = isCompanyTable(field.source_table);
  const choices = company ? overrideChoices.filter(action => action === "keep" || action === "reset_override")
    : manual ? overrideChoices : isStaleCopy(field) ? staleChoices : null;
  const showLatest = !reviewing || choice !== "reset_override";
  return <fieldset disabled={saving} className="min-w-0 space-y-2 rounded-md border p-3">
    <legend className="px-1 font-semibold">{field.column}</legend>
    <button type="button" disabled={!onOpen} className="inline-flex items-center gap-1 text-sm text-primary hover:underline disabled:text-muted-foreground" onClick={onOpen}>
      {field.source_table} #{field.source_id} · {sourcePosition(field.source_revision, field.source_entry_id)}
      {onOpen ? <ChevronRight className="size-4" /> : tr("ui-unavailable")}
    </button>
    <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <div>
        <dt className="text-xs text-muted-foreground">{tr("copied-fields-saved-copy")}</dt>
        <dd className="whitespace-pre-wrap">{display(field.copied, field.field_type)}</dd>
      </div>
      {showLatest && <div>
        <dt className="text-xs text-muted-foreground">{tr("record-link-latest")} · {sourcePosition(field.latest_revision, field.latest_entry_id)}</dt>
        <dd className="whitespace-pre-wrap">{display(field.latest, field.field_type)}</dd>
      </div>}
      {manual && <div>
        <dt className="text-xs text-muted-foreground">{tr("copied-fields-manual")}</dt>
        <dd className="whitespace-pre-wrap">{display(field.manual, field.field_type)}</dd>
      </div>}
      {reviewing && <div>
        <dt className="text-xs text-muted-foreground">{tr("copied-fields-after")}</dt>
        <dd className="whitespace-pre-wrap font-semibold">{display(field.after, field.field_type)}</dd>
      </div>}
    </dl>
    {!onSelect || (company && !manual) ? null : reviewing ? <p className="border-t pt-2">{choiceLabel(choice, manual)}</p>
      : choices ? <div className="space-y-1.5 border-t pt-2">
        {choices.map(action => <label key={action} className="flex items-start gap-2">
          <input type="radio" className="mt-1 shrink-0 accent-primary" name={field.column} checked={choice === action}
            onChange={() => onSelect(action)} />
          {choiceLabel(action, manual)}
        </label>)}
      </div> : <label className="flex items-center gap-2">
        <Checkbox checked={choice === "refresh"} disabled={saving}
          onCheckedChange={checked => onSelect(checked === true ? "refresh" : "keep")} />
        {tr("gui-refresh")}
      </label>}
  </fieldset>;
}

export function CopiedFieldsDialog({ profile, ownerProfile, table, id, revision, readOnly, start, onBusy, onClose, onChange }: {
  profile: string; ownerProfile: string; table: string; id: string; revision: string; readOnly: boolean;
  /** Opens at the preview of this choice, made on the field itself. */
  start?: CopiedSelection;
  onBusy: (busy: boolean) => void; onClose: () => void; onChange: (id?: string) => Promise<void>;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [fields, setFields] = useState<CopiedField[]>();
  const [source, setSource] = useState<{ member: VersionMember; title: string }>();
  const [selections, setSelections] = useState<CopiedSelection[]>(() => start ? [start] : []);
  const [review, setReview] = useState<CopiedPreview>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const buffers = useWorkspace(state => state.recordBuffers);
  const affected = [{ table_name: table, id, profile: ownerProfile }, ...(review?.ledgers ?? []).map(row => ({ ...row, profile }))];
  const draft = affected.find(row => hasRecordDraft(buffers, row.profile, row.table_name, row.id));
  const canSubmit = !readOnly && !draft && !!fields && (review ? canApplyCopiedFields(review, selections) : selections.length > 0);
  const discard = useDraftAction([profile, table, id, revision, selections, review, saving]);
  function cancel() {
    if (running.current) return;
    void discard(selections.length > 1 ? {
      title: tr("gui-discard-unsaved-changes"),
      description: tr("record-discard-copies", { count: selections.length, table, id }),
      confirmLabel: tr("common-discard"),
      destructive: true,
    } : null, onClose);
  }

  useEffect(() => {
    let active = true;
    const load = async (selections: CopiedSelection[]) => {
      const result = await invoke<CopiedPreview>("copied_fields", { profile, table, id, revision, selections, confirmation: null });
      if (!active) return;
      setFields(result.fields);
      if (selections.length) setReview(result);
    };
    load(start ? [start] : []).catch(cause => {
      if (!active) return;
      setError(translateError(cause));
      if (!start) return;
      // The choice is no longer possible. The reason stays above the fields as they are now.
      setSelections([]);
      load([]).catch(() => {});
    });
    return () => { active = false; };
  }, [profile, table, id, revision, start]);

  async function reviewOrApply() {
    if (running.current || !canSubmit || affected.some(row =>
      hasRecordDraft(useWorkspace.getState().recordBuffers, row.profile, row.table_name, row.id))) return;
    running.current = true;
    setSaving(true);
    setError("");
    if (review) onBusy(true);
    try {
      const result = await invoke<CopiedPreview>("copied_fields", {
        profile, table, id, revision, selections, confirmation: review?.preview_token ?? null,
      });
      if (!review) {
        setFields(result.fields);
        setReview(result);
        return;
      }
      onClose();
      toast.success(tr("msg-saved"));
      await onChange(id).catch(cause => toast.error(translateError(cause)));
    } catch (cause) {
      setError(translateError(cause));
      setReview(undefined);
    } finally {
      running.current = false;
      setSaving(false);
      if (review) onBusy(false);
    }
  }

  const otherChanges = review?.changes.filter(change => !selections.some(item => item.column === change.column));
  const resets = review ? copiedResets(selections) : [];
  return <Dialog open onOpenChange={open => {
    if (open || running.current) return;
    if (source) setSource(undefined);
    else cancel();
  }}>
    <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{tr(review ? "copied-fields-review" : "copied-fields-title")}</DialogTitle>
        <DialogDescription>{table} #{id}</DialogDescription>
      </DialogHeader>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {!!resets.length && !source && <FeedbackAlert tone="warning">{tr("record-reset-many-detail", { count: resets.length })}</FeedbackAlert>}
      {draft && !saving && <FeedbackAlert tone="warning">{tr("record-lookup-draft", { table: draft.table_name, id: draft.id })}</FeedbackAlert>}
      <div hidden={!!source} key={review ? "review" : "select"} className="min-h-0 space-y-3 overflow-y-auto text-sm [overflow-wrap:anywhere]">
        {!fields && !error && <p>{tr("common-loading")}</p>}
        {fields && !review && <p>{tr(!fields.length ? "copied-fields-empty" : readOnly ? "record-state-read-only" : "copied-fields-help")}</p>}
        {(review?.fields ?? fields)?.map(field => {
          const choice = selections.find(item => item.column === field.column)?.action ?? "keep";
          if (review && choice === "keep") return null;
          const target = copiedSource(field);
          return <FieldChoice key={field.column} onOpen={target ? () => setSource({ member: target, title: sourcePosition(field.source_revision, field.source_entry_id) }) : undefined} field={field} choice={choice} reviewing={!!review} saving={saving}
            onSelect={readOnly ? undefined : action => setSelections(current => chooseCopiedField(current, field, action))} />;
        })}
        {!!otherChanges?.length && <div className="space-y-1">
          <h3 className="font-semibold">{tr("copied-fields-related")}</h3>
          <ValueChanges changes={otherChanges} />
        </div>}
        {review && <RecordChanges records={review.ledgers} title={tr("ledger-preview-title")} />}
        {review && !review.preview_token && !review.ledgers.some(row => row.blocked_columns.length) &&
          <p>{tr("grants-no-changes")}</p>}
      </div>
      {source ? <div className="min-h-0 space-y-3 overflow-y-auto">
        <Button type="button" variant="outline" onClick={() => setSource(undefined)}>{tr("common-back")}</Button>
        <SnapshotGraph first={{ members: [source.member], title: source.title }} />
      </div> : <DialogFooter>
        <Button type="button" variant="outline" disabled={saving} onClick={cancel}>{tr(readOnly ? "common-back" : "common-cancel")}</Button>
        {review && <Button type="button" variant="outline" disabled={saving} onClick={() => setReview(undefined)}>{tr("common-back")}</Button>}
        {!readOnly && <Button type="button" disabled={saving || !canSubmit} onClick={() => void reviewOrApply()}>
          {resets.length ? tr("record-reset-many-save", { count: resets.length }) : tr(review ? "record-grid-save-changes" : "gui-preview")}
        </Button>}
      </DialogFooter>}
    </DialogContent>
  </Dialog>;
}
