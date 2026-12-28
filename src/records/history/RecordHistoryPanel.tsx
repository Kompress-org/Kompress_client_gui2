import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, ExternalLink, RefreshCw } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { filterHistoryHitsForRecord } from "@/documents/lib/recordDocuments";
import { recordsApi } from "@/records/api";
import { historyApi } from "@/records/history/api";
import { normalizeHistoryPreview, type HistoryPreviewPayload } from "@/records/history/historyPreview";
import { SavedChildren, SnapshotFields } from "@/records/history/SavedChildren";
import { savedVersionFromHit, savedVersionTargetFromHit } from "@/records/history/historyVersionTarget";
import type { ExactRecordTarget, RecordVersion } from "@/records/lib/openExactRecord";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Placeholder } from "@/shared/layout/Placeholder";
import { formatTemporal } from "@/shared/temporal/temporal";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";
import { RowTimeline } from "./RowTimeline";

type HistoryEntryRow = {
  key: string;
  version: RecordVersion;
  timestamp: string;
  target: ExactRecordTarget;
};

type SnapshotState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "data"; payload: HistoryPreviewPayload };

export type RecordHistoryPanelProps = {
  profile: string;
  table: string;
  recordId: string;
  busy: boolean;
  recordDataRevision: number;
  onOpenVersion: (target: ExactRecordTarget) => void;
};

export function RecordHistoryPanel(props: RecordHistoryPanelProps) {
  return <RecordHistory key={JSON.stringify([props.profile, props.table, props.recordId])} {...props} />;
}

function RecordHistory({
  profile,
  table,
  recordId,
  busy,
  recordDataRevision,
  onOpenVersion,
}: RecordHistoryPanelProps) {
  const [rows, setRows] = useState<HistoryEntryRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [expandedKey, setExpandedKey] = useState("");
  const [snapshots, setSnapshots] = useState<Record<string, SnapshotState>>({});
  const requestSeq = useRef(0);

  const loadHistory = useCallback(async () => {
    if (!profile || !table || !recordId) {
      setRows([]);
      setError("");
      return;
    }
    const req = ++requestSeq.current;
    setLoading(true);
    setError("");
    try {
      const res: any = await historyApi.searchHistory(profile, table, recordId);
      if (req !== requestSeq.current) return;
      const hits: any[] = res?.hits ?? res?.results ?? [];
      const matched = filterHistoryHitsForRecord(hits, recordId);
      const mapped: HistoryEntryRow[] = [];
      const seen = new Set<RecordVersion>();
      for (const hit of matched) {
        const target = savedVersionTargetFromHit(hit, profile, table);
        const version = target?.version ?? savedVersionFromHit(hit);
        if (!target || !version || seen.has(version)) continue;
        seen.add(version);
        const timestamp = String(hit.saved_at ?? hit.savedAt ?? hit.created_at ?? hit.createdAt ?? "").trim();
        mapped.push({
          key: JSON.stringify([target.profile, target.table, target.id, version]),
          version,
          timestamp,
          target,
        });
      }
      mapped.sort((left, right) => right.version.length - left.version.length || right.version.localeCompare(left.version));
      setRows(mapped);
      const keys = new Set(mapped.map((row) => row.key));
      setExpandedKey((key) => keys.has(key) ? key : "");
      setSnapshots((current) => Object.fromEntries(Object.entries(current).filter(([key]) => keys.has(key))));
    } catch (cause) {
      if (req === requestSeq.current) setError(translateError(cause));
    } finally {
      if (req === requestSeq.current) setLoading(false);
    }
  }, [profile, recordId, table]);

  useEffect(() => {
    void loadHistory();
    return () => { requestSeq.current += 1; };
  }, [loadHistory, recordDataRevision]);

  async function toggleSnapshot(entry: HistoryEntryRow) {
    if (expandedKey === entry.key) {
      setExpandedKey("");
      return;
    }
    setExpandedKey(entry.key);
    if (snapshots[entry.key]?.status === "data" || snapshots[entry.key]?.status === "loading") return;
    const pending: SnapshotState = { status: "loading" };
    setSnapshots((current) => ({ ...current, [entry.key]: pending }));
    function finish(snapshot: SnapshotState) {
      setSnapshots((current) => current[entry.key] === pending ? { ...current, [entry.key]: snapshot } : current);
    }
    try {
      const data = await recordsApi.getRecordVersion(entry.target.profile, entry.target.table, entry.target.id, entry.version);
      const payload = normalizeHistoryPreview(data);
      finish(payload
        ? { status: "data", payload }
        : { status: "error", message: tr("ui-saved-version-no-readable-payload") });
    } catch (cause) {
      finish({ status: "error", message: translateError(cause) });
    }
  }

  if (!recordId) {
    return (
      <div className="p-4">
        <Placeholder className="text-xs">{tr("record-history-save-first")}</Placeholder>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {tr("record-inspector-tab-history")}
        </h3>
        <Badge variant="secondary" className="h-4 px-1.5 font-mono text-[11px] leading-none">
          {rows?.length ?? 0}
        </Badge>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="ml-auto size-7"
          disabled={loading}
          aria-label={tr("common-refresh")}
          title={tr("common-refresh")}
          onClick={() => void loadHistory()}
        >
          <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </div>

      {error && (
        <ErrorAlert descriptionClassName="break-words text-xs whitespace-pre-wrap">{error}</ErrorAlert>
      )}

      {rows === null && !error ? (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : !rows?.length ? (
        <div className="rounded-md border border-dashed bg-muted px-3 py-4 text-center text-xs text-muted-foreground">
          <p className="font-medium">{tr("record-history-empty")}</p>
          <p className="mt-1">{tr("record-history-automatic")}</p>
        </div>
      ) : (
        <div className="divide-y rounded-md border">
          {rows.map((entry) => {
            const expanded = expandedKey === entry.key;
            const snapshot = snapshots[entry.key];
            return (
              <div key={entry.key} className="space-y-2 px-3 py-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => void toggleSnapshot(entry)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {expanded ? <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" /> : <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />}
                    <Badge variant="outline" className="font-mono text-xs">v{entry.version}</Badge>
                    <span className="min-w-0 truncate text-xs text-muted-foreground">
                      {entry.timestamp ? formatTemporal(entry.timestamp) : "—"}
                    </span>
                  </button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 shrink-0 text-xs"
                    disabled={busy}
                    onClick={() => onOpenVersion(entry.target)}
                  >
                    <ExternalLink className="size-3.5" />
                    {tr("record-history-open-read-only")}
                  </Button>
                </div>
                {expanded && (
                  <div className="rounded-md border bg-muted p-2 text-xs">
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 font-medium text-muted-foreground">
                      {tr("record-history-preview-title")}
                      <RowTimeline profile={entry.target.profile} table={entry.target.table} recordId={entry.target.id}
                        initialVersion={String(entry.version)} disabled={busy} canRestore={false} onRestored={() => {}} />
                    </div>
                    {snapshot?.status === "loading" && (
                      <div className="space-y-1.5">
                        <Skeleton className="h-5 w-full" />
                        <Skeleton className="h-5 w-full" />
                      </div>
                    )}
                    {snapshot?.status === "error" && (
                      <p className="text-destructive-text break-words">{snapshot.message}</p>
                    )}
                    {snapshot?.status === "data" && (
                      <>
                        <SnapshotFields profile={entry.target.profile} table={entry.target.table} payload={snapshot.payload} />
                        <SavedChildren profile={entry.target.profile} groups={snapshot.payload.ownedChildren} />
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
