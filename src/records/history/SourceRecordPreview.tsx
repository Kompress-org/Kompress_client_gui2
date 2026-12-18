import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import type { DocumentSource } from "@/documents/lib/documentSnapshot";
import { translate as tr, translateError } from "@/i18n";
import { displayRecordCell } from "@/records/lib/displayRecordCell";
import { invoke } from "@/shared/api/transport";
import { getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { recordResolvedLinks } from "@/records/lib/linkVersions";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import type { HistoryPreviewPayload } from "./historyPreview";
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
  payload: HistoryPreviewPayload;
  position: LedgerPosition;
  pinned: Map<string, TimelineField>;
};

async function readSource(target: SourceRecordTarget): Promise<SourceData> {
  const { profile, table, id, version } = target;
  // A link may have copied a balance before its target generation was saved.
  // Read its path from the original snapshot, never the latest movement.
  const origin = target.via ?? target;
  const position = await loadPosition(origin.profile, origin.table, origin.id, origin.version, target.via?.path ?? []);
  if (!position || !samePosition(target, position)) throw new Error(tr("row-history-unavailable"));
  const payload = await fetchSavedRecord(profile, target);
  if (!payload) throw new Error(tr("ui-saved-version-no-readable-payload"));
  const pinned = new Map<string, TimelineField>();
  if (Object.keys(position.pinned).length) {
    const row = await invoke<TimelineRow>("get_row_history", { profile, table, id, version });
    for (const field of fieldsAtPosition(row.fields, position.pinned)) {
      if (field.currentName && Object.hasOwn(position.pinned, field.key)) pinned.set(field.currentName, field);
    }
  }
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
  const links = recordResolvedLinks(payload.raw);

  function linkButton(next: SourceRecordTarget, label?: string) {
    return (
      <button key={next.version} type="button" onClick={() => onOpen(next)}
        className="flex w-full cursor-pointer items-center gap-1 rounded px-1 py-1 text-left text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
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
      <LedgerMovements position={position} />
      <SnapshotFields profile={target.profile} table={target.table} payload={payload} renderField={({ name, value }, table) => {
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
        if (!link.issueVersions.length) return linkButton(saved);
        return (
          <>
            {linkButton(saved, tr("documents-saved-link"))}
            {link.issueVersions.map((version) => linkButton({ ...link.target, version }, tr("documents-used-in-issue")))}
          </>
        );
      }} />
      <ChildGroups groups={payload.ownedChildren} onOpen={(child) => onOpen({ ...child, profile: target.profile })} />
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
