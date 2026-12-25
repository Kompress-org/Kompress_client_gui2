import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Search, X } from "lucide-react";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { recordsApi, type SearchHit } from "@/records/api";
import type { KeptEdits } from "@/records/buffers";
import { exactRecordTarget, normalizeRecordId } from "@/records/lib/openExactRecord";
import { prefetchTableOpen } from "@/records/lib/recordPrefetch";
import type { ActiveRecordFilter } from "@/records/lib/recordEditorHelpers";
import { useRecordFormatting } from "@/records/useRecordFormatting";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Skeleton } from "@/shared/ui/skeleton";

const PAGE_SIZE = 40;

type RailRow = {
  id: string;
  label: string;
  raw: SearchHit;
};

export type RecordRowRailProps = {
  profile: string;
  searchProfile: string;
  table: string;
  currentRecordId: string;
  currentDirty: boolean;
  kept: KeptEdits[];
  recordFilter: ActiveRecordFilter | null;
  recordDataRevision: number;
  disabled?: boolean;
  onSelectRow: (id: string) => void;
};

export const RecordRowRail = memo(function RecordRowRail({
  profile,
  searchProfile,
  table,
  currentRecordId,
  currentDirty,
  kept,
  recordFilter,
  recordDataRevision,
  disabled = false,
  onSelectRow,
}: RecordRowRailProps) {
  useTranslation();
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<RailRow[]>([]);
  const [totalHits, setTotalHits] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const requestSeq = useRef(0);
  const session = useWorkspaceSession();
  const hoverPrefetchTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(hoverPrefetchTimer.current), []);
  const warmRow = useCallback((id: string) => {
    window.clearTimeout(hoverPrefetchTimer.current);
    if (!id || id === currentRecordId) return;
    hoverPrefetchTimer.current = window.setTimeout(() => {
      const target = exactRecordTarget(profile, table, id);
      if (target) prefetchTableOpen(session, profile, searchProfile, table, target);
    }, 40);
  }, [currentRecordId, profile, searchProfile, session, table]);
  const cancelWarmRow = useCallback(() => {
    window.clearTimeout(hoverPrefetchTimer.current);
  }, []);
  const formatting = useRecordFormatting(profile);
  const formattedLabels = useMemo(
    () => rows.map((row) => formatting.label(row.raw, row.label, table)),
    [rows, formatting, table],
  );

  const keptIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of kept) {
      if (item.row.kind === "record") ids.add(item.row.id);
    }
    return ids;
  }, [kept]);

  const fetchRows = useCallback(async (offset: number, append: boolean) => {
    if (!profile || !table) return;
    const seq = ++requestSeq.current;
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError("");
    try {
      const filterFields = recordFilter?.fields ?? [];
      const effectiveProfile = filterFields.some((field) => field.kind === "child") ? searchProfile : profile;
      const combinedQuery = [recordFilter?.query, query.trim()].filter(Boolean).join(" ");
      const res = await recordsApi.search(effectiveProfile, table, combinedQuery, filterFields, PAGE_SIZE, offset);
      if (seq !== requestSeq.current) return;
      const hits = res.hits ?? [];
      const mapped: RailRow[] = [];
      const seen = new Set<string>();
      for (const hit of hits) {
        const id = normalizeRecordId(hit.id);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const rawDisplay = hit.row_display_values ?? hit.rowDisplayValues;
        const fallback = Array.isArray(rawDisplay)
          ? rawDisplay.map(String).filter((part) => part.trim()).join(" · ") || `#${id}`
          : `#${id}`;
        mapped.push({ id, label: fallback, raw: hit });
      }
      const total = typeof res.total_hits === "number"
        ? res.total_hits
        : typeof res.totalHits === "number"
          ? res.totalHits
          : null;
      setTotalHits(total);
      setHasMore(hits.length === PAGE_SIZE && (total === null || offset + hits.length < total));
      setRows((prev) => {
        if (!append) return mapped;
        const existing = new Set(prev.map((row) => row.id));
        return [...prev, ...mapped.filter((row) => !existing.has(row.id))];
      });
    } catch (cause) {
      if (seq === requestSeq.current) setError(translateError(cause));
    } finally {
      if (seq === requestSeq.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [profile, searchProfile, table, recordFilter, query]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchRows(0, false);
    }, query.trim() ? 200 : 0);
    return () => {
      window.clearTimeout(timer);
      requestSeq.current += 1;
    };
  }, [fetchRows, recordDataRevision]);

  return (
    <aside className="record-row-rail flex min-h-0 flex-col border-r bg-card" aria-label={tr("record-rail-heading")}>
      <div className="flex shrink-0 items-center gap-1.5 border-b px-3 py-2">
        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {tr("record-rail-heading")}
        </span>
        {totalHits !== null && (
          <Badge variant="secondary" className="h-4 px-1.5 font-mono text-[11px] leading-none tabular-nums">
            {totalHits}
          </Badge>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="ml-auto size-6"
          disabled={loading}
          aria-label={tr("common-refresh")}
          title={tr("common-refresh")}
          onClick={() => void fetchRows(0, false)}
        >
          <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </div>
      <div className="shrink-0 border-b px-2.5 py-2">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-2 size-3.5 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tr("record-rail-search")}
            aria-label={tr("record-rail-search")}
            className="h-7 pr-7 pl-7 text-xs"
          />
          {query && (
            <button
              type="button"
              aria-label={tr("gui-clear-filter")}
              title={tr("gui-clear-filter")}
              onClick={() => setQuery("")}
              className="absolute right-1.5 inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            >
              <X className="size-3" />
            </button>
          )}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {loading && rows.length === 0 ? (
          <div className="space-y-1.5 p-2.5">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : error ? (
          <div className="p-3 text-xs text-destructive-text break-words">{error}</div>
        ) : rows.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            {tr("record-rail-empty")}
          </div>
        ) : (
          <ul className="divide-y">
            {rows.map((row, index) => {
              const active = row.id === currentRecordId;
              const dirtyRow = keptIds.has(row.id) || (active && currentDirty);
              const display = formattedLabels[index] ?? row.label;
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    disabled={disabled}
                    aria-current={active ? "true" : undefined}
                    onMouseEnter={() => warmRow(row.id)}
                    onMouseLeave={cancelWarmRow}
                    onFocus={() => warmRow(row.id)}
                    onClick={() => onSelectRow(row.id)}
                    className={`flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60 ${active ? "bg-selection text-selection-foreground" : "hover:bg-accent hover:text-accent-foreground"}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium">{display}</div>
                      <div className="font-mono text-[11px] text-muted-foreground tabular-nums">#{row.id}</div>
                    </div>
                    {dirtyRow && (
                      <span
                        className="size-2 shrink-0 rounded-full bg-warning"
                        title={tr("record-rail-kept-draft")}
                        aria-label={tr("record-rail-kept-draft")}
                      />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {hasMore && !loading && (
          <div className="border-t p-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 w-full text-xs"
              disabled={loadingMore}
              onClick={() => void fetchRows(rows.length, true)}
            >
              {loadingMore ? tr("msg-loading") : tr("record-rail-load-more")}
            </Button>
          </div>
        )}
      </div>
    </aside>
  );
});
