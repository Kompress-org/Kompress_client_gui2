import { useCallback, useEffect, useRef, useState } from "react";
import { BookmarkCheck, ChevronDown, ChevronRight, ExternalLink, RefreshCw } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { filterHistoryHitsForRecord } from "@/documents/lib/recordDocuments";
import { recordsApi } from "@/records/api";
import { historyApi } from "@/records/history/api";
import { historyPreviewValue, normalizeHistoryPreview, type HistoryPreviewPayload } from "@/records/history/historyPreview";
import { savedVersionFromHit, savedVersionTargetFromHit } from "@/records/history/historyVersionTarget";
import type { ExactRecordTarget } from "@/records/lib/openExactRecord";
import { useRecordFormatting } from "@/records/useRecordFormatting";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Placeholder } from "@/shared/layout/Placeholder";
import { formatTemporal } from "@/shared/temporal/temporal";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";

type HistoryEntryRow = {
  key: string;
  version: number;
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
  viewingSavedVersion: boolean;
  canSaveVersion: boolean;
  saveVersionBlockedReason?: string;
  busy: boolean;
  disabled?: boolean;
  recordDataRevision: number;
  onSaveVersion: () => void;
  onOpenVersion: (target: ExactRecordTarget) => void;
};

export function RecordHistoryPanel({
  profile,
  table,
  recordId,
  viewingSavedVersion,
  canSaveVersion,
  saveVersionBlockedReason,
  busy,
  disabled = false,
  recordDataRevision,
  onSaveVersion,
  onOpenVersion,
}: RecordHistoryPanelProps) {
  const formatting = useRecordFormatting(profile);
  const [rows, setRows] = useState<HistoryEntryRow[]>([]);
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
      const seen = new Set<number>();
      for (const hit of matched) {
        const target = savedVersionTargetFromHit(hit, profile, table);
        const version = target?.version ?? savedVersionFromHit(hit);
        if (!target || !version || seen.has(version)) continue;
        seen.add(version);
        const timestamp = String(hit.saved_at ?? hit.savedAt ?? hit.created_at ?? hit.createdAt ?? "").trim();
        mapped.push({
          key: `${target.id}:${version}`,
          version,
          timestamp,
          target,
        });
      }
      mapped.sort((left, right) => right.version - left.version);
      setRows(mapped);
    } catch (cause) {
      if (req === requestSeq.current) setError(translateError(cause));
    } finally {
      if (req === requestSeq.current) setLoading(false);
    }
  }, [profile, recordId, table]);

  useEffect(() => {
    setExpandedKey("");
    setSnapshots({});
    void loadHistory();
    return () => { requestSeq.current += 1; };
  }, [loadHistory, recordDataRevision]);

  async function toggleSnapshot(entry: HistoryEntryRow) {
    if (expandedKey === entry.key) {
      setExpandedKey("");
      return;
    }
    setExpandedKey(entry.key);
    if (snapshots[entry.key]?.status === "data") return;
    setSnapshots((current) => ({ ...current, [entry.key]: { status: "loading" } }));
    try {
      const data = await recordsApi.getRecordVersion(entry.target.profile, entry.target.table, entry.target.id, entry.version);
      const payload = normalizeHistoryPreview(data);
      setSnapshots((current) => ({
        ...current,
        [entry.key]: payload
          ? { status: "data", payload }
          : { status: "error", message: tr("ui-saved-version-no-readable-payload") },
      }));
    } catch (cause) {
      setSnapshots((current) => ({
        ...current,
        [entry.key]: { status: "error", message: translateError(cause) },
      }));
    }
  }

  if (!recordId) {
    return (
      <div className="p-4">
        <Placeholder className="text-xs">{tr("record-history-save-first")}</Placeholder>
      </div>
    );
  }

  const saveDisabled = !canSaveVersion || Boolean(saveVersionBlockedReason) || viewingSavedVersion || busy || disabled;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {tr("record-inspector-tab-history")}
        </h3>
        <Badge variant="secondary" className="h-4 px-1.5 font-mono text-[11px] leading-none">
          {rows.length}
        </Badge>
        <div className="ml-auto flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-xs"
            disabled={saveDisabled}
            title={saveVersionBlockedReason || tr("gui-save-version")}
            onClick={onSaveVersion}
          >
            <BookmarkCheck className="size-3.5" />
            {tr("gui-save-version")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="size-7"
            disabled={loading}
            aria-label={tr("common-refresh")}
            title={tr("common-refresh")}
            onClick={() => void loadHistory()}
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      {error && (
        <ErrorAlert descriptionClassName="break-words text-xs whitespace-pre-wrap">{error}</ErrorAlert>
      )}

      {loading && rows.length === 0 ? (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-md border border-dashed bg-muted px-3 py-4 text-center text-xs text-muted-foreground">
          {tr("record-history-empty")}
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
                    <div className="mb-1.5 font-medium text-muted-foreground">{tr("record-history-preview-title")}</div>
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
                      snapshot.payload.fields.length === 0 ? (
                        <p className="text-muted-foreground">{tr("gui-saved-version-no-business-fields")}</p>
                      ) : (
                        <dl className="divide-y">
                          {snapshot.payload.fields.map((field) => (
                            <div key={field.name} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-2 py-1">
                              <dt className="truncate text-muted-foreground" title={field.name}>{field.name}</dt>
                              <dd className="break-words font-medium">
                                {formatting.field(table, field.name, historyPreviewValue(field.value))}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      )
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
