import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { recordsApi, type SearchHit } from "@/records/api";
import type { KeptEdits } from "@/records/buffers";
import { normalizeRecordId } from "@/records/lib/openExactRecord";
import type { ActiveRecordFilter } from "@/records/lib/recordEditorHelpers";
import { useRecordFormatting } from "@/records/useRecordFormatting";
import { OpenBesideButton } from "@/records/panes/OpenBesideButton";
import { isBesideKey } from "@/records/panes/openBeside";
import { useWorkspace } from "@/workspace/store";
import { Badge } from "@/shared/ui/badge";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Skeleton } from "@/shared/ui/skeleton";

const PAGE_SIZE = 40;
const SEARCH_LIMIT = 200; // The server caps each full-text search at this many hits.

type RailRow = {
  id: string;
  label: string;
  raw: SearchHit;
};

export type RecordRowRailProps = {
  bufferKey: string;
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

export function RecordRowRail({
  bufferKey,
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
  const otherId = useWorkspace((state) => {
    const otherKey = state.recordPanes?.keys.find((key) => key !== bufferKey);
    if (!otherKey) return undefined;
    const other = state.recordBuffers.find((b) => b.key === otherKey && b.profile === profile && b.table === table);
    return other?.gridSelectedId ?? (other?.version ? undefined : other?.id);
  });
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<RailRow[]>([]);
  const [totalHits, setTotalHits] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const requestSeq = useRef(0);
  const scope = JSON.stringify([profile, searchProfile, table, recordFilter?.query, recordFilter?.fields, query.trim()]);
  const extent = useRef({ scope: "", count: 0 });
  const [loadedScope, setLoadedScope] = useState("");
  const formatting = useRecordFormatting(profile);

  const keptIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of kept) {
      if (item.row.kind === "record") ids.add(item.row.id);
    }
    return ids;
  }, [kept]);

  const fetchRows = useCallback(async (append: boolean) => {
    if (!profile || !table) return;
    const loaded = extent.current.scope === scope ? extent.current.count : 0;
    if (append && !loaded) return;
    const offset = append ? loaded : 0;
    const target = append ? PAGE_SIZE : Math.max(PAGE_SIZE, Math.ceil(loaded / PAGE_SIZE) * PAGE_SIZE);
    const seq = ++requestSeq.current;
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError("");
    try {
      const filterFields = recordFilter?.fields ?? [];
      const combinedQuery = [recordFilter?.query, query.trim()].filter(Boolean).join(" ");
      const hits: SearchHit[] = [];
      let total: number | null = null;
      let more = false;
      while (hits.length < target) {
        const limit = Math.min(SEARCH_LIMIT, target - hits.length);
        const res = await recordsApi.search(searchProfile, table, combinedQuery, filterFields, limit, offset + hits.length);
        if (seq !== requestSeq.current) return;
        const batch = res.hits ?? [];
        hits.push(...batch);
        total = res.total_hits ?? res.totalHits ?? null;
        more = batch.length === limit && (total === null || offset + hits.length < total);
        if (!more) break;
      }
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
      extent.current = { scope, count: offset + hits.length };
      setLoadedScope(scope);
      setTotalHits(total);
      setHasMore(more);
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
  }, [profile, searchProfile, table, recordFilter, query, scope]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchRows(false);
    }, query.trim() ? 200 : 0);
    return () => {
      window.clearTimeout(timer);
      requestSeq.current += 1;
    };
  }, [fetchRows, recordDataRevision]);

  return (
    <aside className="record-row-rail flex min-h-0 flex-col border-r bg-card" aria-label={tr("record-rail-heading")}>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b px-3 py-2">
        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {tr("record-rail-heading")}
        </span>
        {totalHits !== null && (
          <Badge variant="secondary" className="h-4 px-1.5 font-mono text-[11px] leading-none tabular-nums">
            {totalHits}
          </Badge>
        )}
        <RefreshButton className="ml-auto" loading={loading} disabled={loading} onRefresh={() => fetchRows(false)} />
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
          <ul className="record-text divide-y">
            {rows.map((row) => {
              const active = row.id === currentRecordId;
              const dirtyRow = keptIds.has(row.id) || (active && currentDirty);
              const display = formatting.label(row.raw, row.label, table);
              const target = { kind: "record", profile, table, id: row.id } as const;
              const openBeside = () => useWorkspace.getState().openRecordBeside(target);
              return (
                <li key={row.id} className={`flex items-center pr-2 ${active ? "bg-selection text-selection-foreground" : ""}`}>
                  <button
                    type="button"
                    disabled={disabled || scope !== loadedScope}
                    aria-current={active ? "true" : undefined}
                    onClick={(event) => event.altKey ? openBeside() : onSelectRow(row.id)}
                    onKeyDown={(event) => {
                      if (!isBesideKey(event)) return;
                      event.preventDefault();
                      if (!event.repeat) openBeside();
                    }}
                    className={`flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60 ${active ? "" : "hover:bg-accent hover:text-accent-foreground"}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium">{display}</div>
                      <div className="font-mono text-[0.6875em] text-muted-foreground tabular-nums [overflow-wrap:anywhere]">#{row.id}</div>
                    </div>
                    {dirtyRow && (
                      <span
                        className="size-2 shrink-0 rounded-full bg-warning"
                        title={tr("record-rail-kept-draft")}
                        aria-label={tr("record-rail-kept-draft")}
                      />
                    )}
                  </button>
                  <OpenBesideButton target={target} label={display} disabled={disabled || scope !== loadedScope} otherRow={row.id === otherId} />
                </li>
              );
            })}
          </ul>
        )}
        {hasMore && (
          <div className="border-t p-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 w-full text-xs"
              disabled={loading || loadingMore || scope !== loadedScope}
              onClick={() => void fetchRows(true)}
            >
              {loadingMore ? tr("msg-loading") : tr("record-rail-load-more")}
            </Button>
          </div>
        )}
      </div>
    </aside>
  );
}
