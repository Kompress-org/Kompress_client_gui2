import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import type { DocumentSource } from "@/documents/lib/documentSnapshot";
import { sourcePathLabel, sourceRecordTarget } from "@/documents/lib/documentSources";
import { translate as tr, translateError } from "@/i18n";
import { sameCopiedMovement } from "@/records/lib/copiedFields";
import { displayRecordCell } from "@/records/lib/displayRecordCell";
import { invoke } from "@/shared/api/transport";
import { getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { recordResolvedLinks } from "@/records/lib/linkVersions";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import type { HistoryPreviewPayload } from "./historyPreview";
import { RowTimeline } from "./RowTimeline";
import { LedgerMovements, loadPosition, type LedgerPosition } from "./LedgerMovements";
import { fieldsAtPosition, linkSourcePath, samePosition, type TimelineField, type TimelineRow } from "./timelineFields";
import { ChildGroups, fetchSavedRecord, SnapshotFields } from "./SavedChildren";
import { sourceRecordLink, sourceRecordPath, type SourceRecordTarget } from "./sourceRecord";

export type { SourceRecordTarget } from "./sourceRecord";

type PreviewProps = {
  target: SourceRecordTarget;
  sources: readonly DocumentSource[];
};

type SourceData = {
  payload: HistoryPreviewPayload | null;
  position: LedgerPosition;
  pinned: Map<string, TimelineField>;
};

async function readSource(target: SourceRecordTarget): Promise<SourceData> {
  const { profile, table, id, version } = target;
  // A link may have copied a balance before its target generation was saved.
  // Read its path from the original snapshot, never the latest movement.
  const { copy } = target;
  const origin = target.via ?? target;
  const position = copy
    ? await loadPosition(profile, copy.table, copy.id, "0", [], { column: copy.field.column, expectedRevision: copy.revision })
    : await loadPosition(origin.profile, origin.table, origin.id, origin.version, target.via?.path ?? [], undefined, target.via?.sourcePathIds);
  if (!position || !samePosition({ table, id, version: target.positionVersion ?? version }, position)
    || (copy && !sameCopiedMovement(copy.field.source_entry_id, position.movements))) {
    throw new Error(tr("row-history-unavailable"));
  }
  const pinned = new Map<string, TimelineField>();
  if (copy || target.via) {
    const row = await invoke<TimelineRow>("get_row_history", { profile, table, id, version });
    for (const field of fieldsAtPosition(row.fields, position.pinned)) {
      if (field.currentName && Object.hasOwn(position.pinned, field.key)) pinned.set(field.currentName, field);
    }
    // A copy can still point at an unsaved generation. Never fill gaps in
    // that historical view from a row whose ledger may have moved since.
    if (!row.versions.some((item) => item.version === version)) return { payload: null, position, pinned };
  }
  const payload = await fetchSavedRecord(profile, target);
  if (!payload) throw new Error(tr("ui-saved-version-no-readable-payload"));
  return { payload, position, pinned };
}

function SourceStep({ target, sources, onOpen }: PreviewProps & { onOpen: (next: SourceRecordTarget) => void }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [result, setResult] = useState<SourceData | { error: string }>();
  useEffect(() => {
    let cancelled = false;
    void readSource(target).then((data) => {
      if (!cancelled) setResult(data);
    }).catch((cause) => { if (!cancelled) setResult({ error: translateError(cause) }); });
    return () => { cancelled = true; };
  }, [target]);

  if (!result) return <p role="status">{tr("common-loading")}</p>;
  if ("error" in result) return <ErrorAlert>{tr("msg-preview-unavailable")} {result.error}</ErrorAlert>;
  const { payload, pinned, position } = result;
  const links = recordResolvedLinks(payload?.raw);
  const copied = target.copy?.field;

  function linkButton(next: SourceRecordTarget, label?: string) {
    return (
      <button key={JSON.stringify(next)} type="button" onClick={() => onOpen(next)}
        className="flex w-full cursor-pointer items-center gap-1 rounded px-1 py-1 text-left text-primary-text hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring">
        <span className="min-w-0">
          {label && <span className="block text-xs text-muted-foreground">{label}</span>}
          {next.profile !== target.profile && next.profile + " / "}{next.table} #{next.id} · {tr("dynamic-v-version", { version: next.version })}
        </span>
        <ChevronRight className="ml-auto size-4 shrink-0" />
      </button>
    );
  }

  return (
    <>
      {copied && <div className="my-2 rounded-md border p-2">
        <p className="text-xs text-muted-foreground">{tr("copied-fields-saved-copy")} · {copied.column}</p>
        <p className="whitespace-pre-wrap font-medium">{displayRecordCell(copied.copied, copied.field_type)}</p>
      </div>}
      <LedgerMovements position={position} />
      {!payload && <>
        {!copied && [...pinned.values()].map(field => <p key={field.key}>
          {field.name} · {displayRecordCell(field.value, field.fieldType)}
        </p>)}
        <p className="text-muted-foreground">{tr("row-history-reference-only")}</p>
        <div className="mt-2 flex items-center gap-2">
          {tr("row-history-current")}
          <RowTimeline profile={target.profile} table={target.table} recordId={target.id} disabled={false}
            canRestore={false} onRestored={() => {}} />
        </div>
      </>}
      {payload && <SnapshotFields profile={target.profile} table={target.table} payload={payload} renderField={({ name, value }, table) => {
        const held = pinned.get(name);
        if (held?.unavailable) return tr("row-history-unavailable");
        if (held && (!held.value || !("Link" in held.value) || held.value.Link.id !== value)) {
          return displayRecordCell(held.value, held.fieldType);
        }
        const link = sourceRecordLink(target.profile, table, value, Object.hasOwn(links, name) ? links[name] : undefined, sources);
        if (!link) return null;
        if (link.status !== "saved") return <span className="text-muted-foreground">
          {link.status === "restricted" ? tr("data-menu-status-restricted") : tr("ui-unavailable")}
        </span>;
        const saved = { ...link.target, via: linkSourcePath(target, name) };
        if (!link.issueSources.length) return linkButton(saved);
        return (
          <>
            {linkButton(saved, tr("documents-saved-link"))}
            {link.issueSources.map((source) => {
              const next = sourceRecordTarget(source, sources);
              const label = [tr("documents-used-in-issue"), sourcePathLabel(source, sources)].filter(Boolean).join(" · ");
              return next && linkButton(next, label);
            })}
          </>
        );
      }} />}
      {payload && <ChildGroups groups={payload.ownedChildren} onOpen={(child) => onOpen({ ...child, profile: target.profile })} />}
    </>
  );
}

export function SourceRecordPreview({ target, sources, onBack }: PreviewProps & { onBack: () => void }) {
  const [path, setPath] = useState([target]);
  const current = path.at(-1)!;
  return (
    <>
      <div className="flex items-center gap-3">
        <Button size="sm" type="button" variant="outline" onClick={() => path.length === 1 ? onBack() : setPath(path.slice(0, -1))}>
          <ArrowLeft />{tr("common-back")}
        </Button>
        <h3 aria-live="polite" className="text-sm font-semibold [overflow-wrap:anywhere]">
          {current.profile} / {current.table} #{current.id} · {tr("dynamic-v-version", { version: current.version })}
        </h3>
      </div>
      {path.map((step, index) => (
        <div key={index} hidden={step !== current} className="min-h-0 overflow-y-auto overscroll-contain text-sm">
          <SourceStep target={step} sources={sources} onOpen={(next) => setPath((previous) => sourceRecordPath(previous, next))} />
        </div>
      ))}
    </>
  );
}
