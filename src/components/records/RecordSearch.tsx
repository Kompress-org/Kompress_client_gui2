import { listAction } from "@/lib/keybindings";
import { Toolbar, ToolbarField } from "@/components/layout/Toolbar";
import { useRecordFormatting } from "@/hooks/useRecordFormatting";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useId, useRef, useState } from "react";
import { api, type SearchHit } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Search, SearchX, Table2, ExternalLink, ChevronLeft, ChevronRight } from "lucide-react";
import { directRecordNumber, recordIdFromResponse } from "@/lib/forms/openExactRecord";
import { assessSearchHit, responseMatchesSearchHit, type SearchHitAssessment } from "@/lib/forms/searchHit";
import { nextPickerIndex } from "@/lib/forms/pickerNavigation";
import { uiText } from "@/lib/uiText";
import { tableProfile, profileMetadataError } from "@/lib/forms/tableTarget";

const PAGE_SIZE = 50;
export type SearchMode = "tables" | "data";
type SearchAction = "search" | "retry" | "next" | "previous" | "more";
export type SearchOpenKind = "table" | "record";
type TableResult = { name: string; profile: string; error: string };
type SearchQuery = { profile: string; query: string; table: string };
type SearchResult = {
  key: string;
  table_name: string;
  profile_name: string;
  label: string;
  preview: string;
  raw: SearchHit;
  assessment: SearchHitAssessment;
  stale: boolean;
};

function hitText(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim() ? value : fallback;
}

type RecordSearchProps = {
  profile: string;
  catalogProfile: string;
  initialTable: string;
  requestedMode: SearchMode | null;
  open: boolean;
  onRecordOpened: (kind: SearchOpenKind) => void;
  narrowTable: string;
  onNarrow: (query: string) => void;
};

export function RecordSearch({ profile, catalogProfile, initialTable, requestedMode, open, onRecordOpened, narrowTable, onNarrow }: RecordSearchProps) {
  const ws = useWorkspace();
  const [mode, setMode] = useState<SearchMode>(initialTable ? "data" : "tables");
  const [tableQuery, setTableQuery] = useState("");
  const [tableResults, setTableResults] = useState<TableResult[]>([]);
  const [tableLoading, setTableLoading] = useState(false);
  const [tableError, setTableError] = useState("");
  const [tableHighlight, setTableHighlight] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [tableFilter, setTableFilter] = useState<string>(initialTable || "__all__");
  const [tables, setTables] = useState<string[]>([]);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [submittedSearch, setSubmittedSearch] = useState<SearchQuery | null>(null);
  const [validatingKey, setValidatingKey] = useState<string | null>(null);
  const [startOffset, setStartOffset] = useState(0);
  const [catalogError, setCatalogError] = useState("");
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [totalHint, setTotalHint] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null);
  const [desktopResults, setDesktopResults] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches);
  const resultsId = useId();
  const searchSequence = useRef(0);
  const validationSequence = useRef(0);
  const tableSequence = useRef(0);
  const scopeChosen = useRef(false);
  const openRef = useRef(open);
  openRef.current = open;

  const resultsRef = useRef<SearchResult[]>([]);
  resultsRef.current = results;

  const inputRef = useRef<HTMLInputElement>(null);
  const tableInputRef = useRef<HTMLInputElement>(null);
  const recordFormatting = useRecordFormatting(profile);

  function cancelDataRequests() {
    searchSequence.current += 1;
    validationSequence.current += 1;
    setValidatingKey(null);
    setLoading(false);
  }

  function clearDataResults() {
    cancelDataRequests();
    setResults([]);
    setSubmittedSearch(null);
    setOffset(0);
    setStartOffset(0);
    setHasMore(false);
    setTotalHint("");
    setError("");
    setHighlightedIndex(null);
  }

  useEffect(() => {
    if (open) (mode === "tables" ? tableInputRef : inputRef).current?.select();
    return () => {
      searchSequence.current += 1;
      validationSequence.current += 1;
      tableSequence.current += 1;
    };
  }, [open, mode]);

  useEffect(() => {
    cancelDataRequests();
    setTableLoading(false);
  }, [open, mode]);

  useEffect(() => {
    if (!scopeChosen.current) {
      setTableFilter(initialTable || "__all__");
      clearDataResults();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTable]);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const updateDesktopResults = () => setDesktopResults(media.matches);
    updateDesktopResults();
    media.addEventListener("change", updateDesktopResults);
    return () => media.removeEventListener("change", updateDesktopResults);
  }, []);

  useEffect(() => {
    if (!open || mode !== "data" || highlightedIndex === null) return;
    const layout = desktopResults ? "desktop" : "mobile";
    document.getElementById(`${resultsId}-${layout}-result-${highlightedIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [open, mode, desktopResults, highlightedIndex, resultsId]);

  useEffect(() => {
    if (!open || mode !== "data" || !profile) return;
    let cancelled = false;
    setCatalogLoading(true);
    setCatalogError("");
    api.getTableCatalog(profile).then((res: any) => {
      if (cancelled) return;
      const list: string[] = (res.tables ?? []).map((t: any) => t.name ?? t.table_name).filter(Boolean);
      setTables([...new Set(list)].sort());
    }).catch((cause) => {
      if (!cancelled) setCatalogError(translateError(cause));
    }).finally(() => {
      if (!cancelled) setCatalogLoading(false);
    });
    return () => { cancelled = true; };
  }, [open, mode, profile, catalogRetry]);

  async function loadTableResults() {
    const requestId = ++tableSequence.current;
    if (!catalogProfile) { setTableError(tr("msg-choose-a-workspace-first-home-workspace")); return; }
    setTableLoading(true);
    setTableHighlight(null);
    setTableError("");
    try {
      const response: any = await api.getTableCatalog(catalogProfile);
      if (requestId !== tableSequence.current || !openRef.current) return;
      const catalog: any[] = response.tables ?? response ?? [];
      const targets: TableResult[] = catalog.map((table) => {
        const name = String(table.name ?? table.table_name ?? table.id ?? "");
        const resolution = tableProfile(table, catalogProfile);
        return {
          name,
          profile: resolution.profile,
          error: resolution.conflict || resolution.malformed ? profileMetadataError(name, resolution) : "",
        };
      }).filter((table) => table.name).sort((a, b) => a.name.localeCompare(b.name));
      setTableResults(targets);
    } catch (cause) {
      if (requestId === tableSequence.current && openRef.current) setTableError(translateError(cause));
    } finally {
      if (requestId === tableSequence.current) setTableLoading(false);
    }
  }

  useEffect(() => {
    if (open && mode === "tables") void loadTableResults();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, catalogProfile]);

  const typedTable = tableQuery.trim().toLocaleLowerCase();
  // The table named exactly as typed comes first, then names starting with it, then the rest that contain it.
  const tableRank = (name: string) => name === typedTable ? 0 : name.startsWith(typedTable) ? 1 : 2;
  const visibleTables = tableResults
    .filter((table) => table.name.toLocaleLowerCase().includes(typedTable))
    .sort((a, b) => tableRank(a.name.toLocaleLowerCase()) - tableRank(b.name.toLocaleLowerCase()));
  // Like the TUI's lists, a non-empty list always has a row selected, and that row is the one Enter opens.
  const tableCurrent = visibleTables.length > 0 ? Math.min(tableHighlight ?? 0, visibleTables.length - 1) : null;

  useEffect(() => {
    if (open && tableCurrent !== null && mode === "tables") {
      document.getElementById(`${resultsId}-table-${tableCurrent}`)?.scrollIntoView({ block: "nearest" });
    }
  }, [open, mode, resultsId, tableCurrent]);

  function changeMode(next: SearchMode) {
    if (next === mode) return;
    cancelDataRequests();
    tableSequence.current += 1;
    setMode(next);
  }

  useEffect(() => {
    if (open && requestedMode) changeMode(requestedMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, requestedMode]);

  function openTable(table: TableResult) {
    if (!openRef.current || tableLoading) return;
    if (table.error) { setTableError(table.error); return; }
    if (ws.openRecordBuffer(table.profile, table.name)) onRecordOpened("table");
    else setTableError(tr("msg-search-hit-has-no-openable-workspace-target"));
  }

  async function doSearch(action: SearchAction = "search") {
    if (!openRef.current || mode !== "data") return;
    const append = action === "more";
    const nextOffset = action === "next" || append ? offset + PAGE_SIZE
      : action === "previous" ? Math.max(0, startOffset - PAGE_SIZE) : 0;
    const submitted = action === "search" ? { profile, query: q.trim(), table: tableFilter } : submittedSearch;
    cancelDataRequests();
    if (!submitted) return;
    if (!submitted.profile) { setError(tr("msg-choose-a-workspace-first-home-workspace")); return; }
    if (!submitted.query && submitted.table === "__all__") { setError(tr("msg-enter-a-search-query")); return; }
    const requestId = searchSequence.current;
    const navigationNumber = directRecordNumber(submitted.query);
    if (navigationNumber && submitted.table === "__all__") {
      setError(tr("msg-choose-a-table-before-opening-number-positions-and-ids-"));
      return;
    }
    setLoading(true);
    setHighlightedIndex(null);
    setError("");
    try {
      if (navigationNumber) {
        const response = await api.resolveRecordNavigationNumber(submitted.profile, submitted.table, navigationNumber);
        if (requestId !== searchSequence.current || !openRef.current) return;
        const id = recordIdFromResponse(response);
        if (!id) throw new Error(tr("dynamic-no-record-resolves-from-navigationnumber-with-the-confi", { navigationNumber }));
        if (!ws.openExactRecord(submitted.profile, submitted.table, id)) throw new Error(tr("msg-the-resolved-record-could-not-be-opened"));
        onRecordOpened("record");
        return;
      }
      const tableName = submitted.table === "__all__" ? null : submitted.table;
      const res = await api.search(submitted.profile, tableName, submitted.query, PAGE_SIZE, nextOffset);
      if (requestId !== searchSequence.current || !openRef.current) return;
      const hits = res.hits ?? [];
      // Tantivy search is same engine as picker — row_display_values is the label
      const mapped: SearchResult[] = hits.map((h, index) => {
        const values = h.row_display_values ?? h.rowDisplayValues;
        const label = Array.isArray(values) ? values.map(String).join(" · ") : "";
        return {
          key: `${requestId}:${nextOffset + index}`,
          table_name: hitText(h.table_name ?? h.tableName, tableName ?? ""),
          profile_name: hitText(h.profile_name, submitted.profile),
          label: label || hitText(h.label, String(h.id)),
          preview: hitText(h.content_json ?? h.preview ?? h.contentJson),
          raw: h,
          assessment: assessSearchHit(h),
          stale: false,
        };
      });
      if (append) setResults((prev) => [...prev, ...mapped]);
      else {
        setResults(mapped);
        // Like the TUI's lists, results arrive with a row selected, so the next Enter opens it.
        setHighlightedIndex(mapped.length > 0 ? 0 : null);
        setStartOffset(nextOffset);
      }
      setSubmittedSearch(submitted);
      const total = res.total_hits ?? res.totalHits;
      setHasMore(hits.length === PAGE_SIZE && (typeof total !== "number" || nextOffset + hits.length < total));
      setOffset(nextOffset);
      setTotalHint(typeof total === "number" ? tr("search-total-hits", { count: total }) : "");
    } catch (cause) {
      if (requestId === searchSequence.current && openRef.current) setError(translateError(cause));
    } finally {
      if (requestId === searchSequence.current) setLoading(false);
    }
  }

  async function openResult(result: SearchResult) {
    if (!openRef.current || loading || validatingKey === result.key) return;
    const validationId = ++validationSequence.current;
    setValidatingKey(null);
    setError("");
    if (result.stale || result.assessment.kind === "stale") {
      void doSearch("retry");
      return;
    }
    setValidatingKey(result.key);
    try {
      if (!result.profile_name || !result.table_name) throw new Error(tr("msg-search-hit-has-no-openable-workspace-target"));
      if (result.assessment.kind === "current") {
        const response = await api.getRecord(result.profile_name, result.table_name, result.assessment.id);
        if (validationId !== validationSequence.current || !openRef.current) return;
        if (!responseMatchesSearchHit(response, result.assessment.id)) throw new Error(tr("msg-search-hit-no-longer-matches-the-current-row"));
      }
      if (!resultsRef.current.some((item) => item.key === result.key)) return;
      const version = result.assessment.kind === "archived" ? result.assessment.version : undefined;
      if (!ws.openExactRecord(result.profile_name, result.table_name, result.assessment.id, version)) throw new Error(tr("msg-search-hit-has-no-openable-workspace-target"));
      onRecordOpened("record");
    } catch (cause) {
      if (validationId === validationSequence.current && openRef.current) {
        setResults((current) => current.map((item) => item.key === result.key ? { ...item, stale: true } : item));
        setError(translateError(cause));
      }
    } finally {
      if (validationId === validationSequence.current) setValidatingKey(null);
    }
  }

  function handleSearch() {
    void doSearch();
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    const action = listAction(event, "picker");
    if (event.nativeEvent.isComposing || event.keyCode === 229 || loading) return;
    // Like Helix's picker, Tab and S-Tab move through the results like C-n and C-p.
    if (action === "move_next" || action === "move_previous" || action === "command_autocomplete" || action === "command_autocomplete_previous") {
      if (results.length === 0) return;
      event.preventDefault();
      setHighlightedIndex((current) => nextPickerIndex(current, results.length, action === "move_next" || action === "command_autocomplete" ? 1 : -1));
    } else if (action === "select" && highlightedIndex !== null) {
      event.preventDefault();
      const result = results[highlightedIndex];
      if (result) void openResult(result);
    } else if (action === "select") {
      event.preventDefault();
      handleSearch();
    }
  }

  function handleTableKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    const action = listAction(event, "picker");
    if (event.nativeEvent.isComposing || event.keyCode === 229 || tableLoading) return;
    if (action === "move_next" || action === "move_previous" || action === "command_autocomplete" || action === "command_autocomplete_previous") {
      if (!visibleTables.length) return;
      event.preventDefault();
      setTableHighlight(nextPickerIndex(tableCurrent, visibleTables.length, action === "move_next" || action === "command_autocomplete" ? 1 : -1));
    } else if (action === "select") {
      event.preventDefault();
      const selected = tableCurrent === null ? undefined : visibleTables[tableCurrent];
      if (selected) void openTable(selected);
    }
  }

  function handleLoadMore() {
    void doSearch("more");
  }

  function handlePrevPage() {
    void doSearch("previous");
  }

  return (
    <div className="space-y-4" data-record-search>
      <div role="group" className="inline-flex rounded-md border bg-muted p-0.5" aria-label={tr("record-search-mode-label")}>
        <Button type="button" size="sm" variant={mode === "tables" ? "default" : "ghost"} aria-pressed={mode === "tables"} onClick={() => changeMode("tables")}>
          <Table2 />
          {tr("record-search-tables")}
        </Button>
        <Button type="button" size="sm" variant={mode === "data" ? "default" : "ghost"} aria-pressed={mode === "data"} onClick={() => changeMode("data")}>
          <Search />
          {tr("record-search-data")}
        </Button>
      </div>
      {mode === "tables" ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{tr("record-search-tables")}</CardTitle>
            <CardDescription>{tr("record-search-tables-description")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Toolbar>
              <ToolbarField grow className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  ref={tableInputRef}
                  value={tableQuery}
                  onChange={(event) => { setTableQuery(event.target.value); setTableHighlight(null); }}
                  onKeyDown={handleTableKeyDown}
                  placeholder={tr("gui-filter-tables")}
                  aria-label={tr("record-search-tables")}
                  className="pl-9"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={!tableLoading && visibleTables.length > 0}
                  aria-controls={`${resultsId}-tables`}
                  aria-activedescendant={tableCurrent === null ? undefined : `${resultsId}-table-${tableCurrent}`}
                />
              </ToolbarField>
              <Button type="button" variant="outline" disabled={tableLoading || !catalogProfile} onClick={() => void loadTableResults()}>
                {tr("record-search-retry-tables")}
              </Button>
            </Toolbar>
            {tableError && <ErrorAlert descriptionClassName="whitespace-pre-wrap break-words">{tableError}</ErrorAlert>}
            {tableLoading ? <Skeleton className="h-12 w-full" /> : (
              <ScrollArea id={`${resultsId}-tables`} role="listbox" aria-label={tr("record-search-tables")} className="max-h-[480px] overscroll-contain [&_[data-slot=scroll-area-viewport]]:max-h-[480px]">
                <div className="space-y-1 pr-3">
                  {visibleTables.map((table, index) => (
                    <Button
                      key={JSON.stringify([table.profile, table.name])}
                      id={`${resultsId}-table-${index}`}
                      type="button"
                      role="option"
                      aria-selected={tableCurrent === index}
                      variant={tableCurrent === index ? "secondary" : "ghost"}
                      className="flex h-auto w-full justify-between gap-3 whitespace-normal text-left"
                      onMouseEnter={() => setTableHighlight(index)}
                      onClick={() => void openTable(table)}
                    >
                      <span className="min-w-0 break-words">{table.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{table.profile}</span>
                    </Button>
                  ))}
                  {!visibleTables.length && <p className={uiText.hint}>{tr("gui-no-tables-match")}</p>}
                </div>
              </ScrollArea>
            )}
          </CardContent>
        </Card>
      ) : (
      <>
      {error && (
        <ErrorAlert descriptionClassName="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
            {error}
          </ErrorAlert>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{tr("gui-query")}</CardTitle>
          <CardDescription>{tr("record-search-data-description")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Toolbar>
            <ToolbarField grow className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                ref={inputRef}
                aria-label={tr("nav-search")}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  clearDataResults();
                }}
                placeholder={tr("gui-search-e-g-acme-status-active-or-6")}
                onKeyDown={handleSearchKeyDown}
                className="pl-9"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={!loading && results.length > 0}
                aria-controls={`${resultsId}-${desktopResults ? "desktop" : "mobile"}`}
                aria-activedescendant={loading || highlightedIndex === null ? undefined : `${resultsId}-${desktopResults ? "desktop" : "mobile"}-result-${highlightedIndex}`}
                aria-describedby={`${resultsId}-selection-status`}
              />
              <p id={`${resultsId}-selection-status`} className="sr-only" aria-live="polite">
                {highlightedIndex === null
                  ? ""
                  : tr(
                    "dynamic-result-value1-of-length-selected-value3",
                    {
                      value1: highlightedIndex + 1,
                      length: results.length,
                      value3: results[highlightedIndex]?.label ?? ""
                    }
                  )}
              </p>
            </ToolbarField>
            <Select
              value={tableFilter}
              onValueChange={(value) => {
                scopeChosen.current = true;
                setTableFilter(value);
                clearDataResults();
              }}
            >
              <SelectTrigger className="w-auto" aria-label={tr("record-search-scope")} disabled={catalogLoading}>
                <SelectValue placeholder={tr("grants-label-all-tables")} />
              </SelectTrigger>
              <SelectContent data-record-search>
                <SelectItem value="__all__">{tr("grants-label-all-tables")}</SelectItem>
                {[...new Set([...(tableFilter === "__all__" ? [] : [tableFilter]), ...tables])].map((t) => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={handleSearch} disabled={loading || !profile || (!q.trim() && tableFilter === "__all__")} className="w-auto">
              {loading ? tr("msg-searching") : tr("msg-search")}
            </Button>
          </Toolbar>
          {catalogError && (
            <ErrorAlert>
              {catalogError}
              <Button type="button" variant="outline" size="sm" className="ml-2" onClick={() => setCatalogRetry((current) => current + 1)}>
                {tr("record-search-retry-tables")}
              </Button>
            </ErrorAlert>
          )}
          <p className={uiText.hint}>{tr("record-search-data-hint")}</p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="max-w-full break-all">
              {tr("grants-profile-prefix")}
              <span className="font-medium text-foreground">{profile || "—"}</span>
            </span>
            {profile && tables.length > 0 && (
              <Badge variant="secondary" className="text-xs">
                {tables.length}
                {" "}
                {tr("msg-table-s")}
              </Badge>
            )}
            {totalHint && (
              <Badge variant="outline" className="max-w-full whitespace-normal break-all sm:ml-auto">
                {totalHint}
              </Badge>
            )}
          </div>
          {!profile && (
            <p className="text-xs text-warning-text">{tr("gui-choose-a-workspace-on-home-first")}</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-2">
          {results.length > 0 && submittedSearch?.query && submittedSearch.table === narrowTable && (
            <Button type="button" size="sm" className="order-last" onClick={() => onNarrow(submittedSearch.query)}>
              {tr("record-search-show-only")}
            </Button>
          )}
          <div>
            <CardTitle className="text-base">{tr("gui-results")}</CardTitle>
            <CardDescription>
              {loading
                ? tr("msg-searching")
                : results.length
                  ? tr(
                    "dynamic-length-value2-hit-s-value3",
                    {
                      length: results.length,
                      value2: hasMore ? "+" : "",
                      value3: startOffset ? ` · offset ${startOffset}` : ""
                    }
                  )
                  : submittedSearch ? tr("msg-no-results") : tr("msg-no-query-yet")}
            </CardDescription>
          </div>
          <div className="flex gap-1">
            <Button variant="outline" size="sm" disabled={loading || startOffset === 0} onClick={handlePrevPage}>
              <ChevronLeft />
              {tr("gui-prev")}
            </Button>
            <Button variant="outline" size="sm" disabled={loading || !hasMore} onClick={() => void doSearch("next")}>
              {tr("gui-next")}
              <ChevronRight />
            </Button>
          </div>
        </CardHeader>
        <CardContent aria-busy={loading}>
          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : results.length === 0 ? (
            <div className="py-10 text-center space-y-2" role="status">
              <SearchX className="mx-auto h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium">
                {submittedSearch ? tr("msg-no-results") : tr("msg-no-results-yet")}
              </p>
              <p className={uiText.hint}>
                {submittedSearch ? tr("msg-try-a-broader-query-or-switch-tables") : tr("record-search-data-hint")}
              </p>
            </div>
          ) : (
            <>
              <ScrollArea
                id={`${resultsId}-mobile`}
                role="listbox"
                aria-label={tr("gui-search-results")}
                className="max-h-[480px] overscroll-contain [&_[data-slot=scroll-area-viewport]]:max-h-[480px] [&_[data-slot=scroll-area-viewport]]:overscroll-contain md:hidden"
              >
                <div className="space-y-2 pr-3">
                  {results.map((r, index) => (
                    <div
                      key={r.key}
                      id={`${resultsId}-mobile-result-${index}`}
                      role="option"
                      aria-selected={highlightedIndex === index}
                      onMouseEnter={() => setHighlightedIndex(index)}
                      className={`rounded-md border p-3 ${highlightedIndex === index ? "bg-accent ring-2 ring-primary" : ""}`}
                    >
                      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                        <p className="min-w-0 break-words font-medium" title={recordFormatting.label(r.raw, r.label, r.table_name)}>{recordFormatting.label(r.raw, r.label, r.table_name)}</p>
                        <Badge
                          variant="outline"
                          className="max-w-full whitespace-normal break-all font-mono text-xs"
                        >
                          <Table2 className="mr-1 h-3 w-3 shrink-0" />
                          {r.table_name}
                        </Badge>
                      </div>
                      <p className="mt-2 break-words text-xs text-muted-foreground" title={r.preview}>
                        {r.preview || "—"}
                      </p>
                      <Badge
                        variant={r.stale || r.assessment.kind === "stale" ? "destructive" : "secondary"}
                        className="mt-2 max-w-full whitespace-normal break-all"
                      >
                        {r.stale ? tr("msg-stale-unavailable") : r.assessment.label}
                      </Badge>
                      <Button
                        className="mt-3 w-full"
                        size="sm"
                        variant="secondary"
                        disabled={validatingKey === r.key}
                        onClick={() => openResult(r)}
                      >
                        <ExternalLink />
                        {" "}
                        {validatingKey === r.key
                          ? tr("msg-validating")
                          : r.stale || r.assessment.kind === "stale"
                            ? tr("msg-refresh-retry")
                            : tr("msg-open")}
                      </Button>
                    </div>
                  ))}
                </div>
              </ScrollArea>
              <div
                id={`${resultsId}-desktop`}
                role="listbox"
                aria-label={tr("gui-search-results")}
                className="hidden rounded-md border overflow-hidden md:block"
              >
                <ScrollArea className="max-h-[480px] overscroll-contain [&_[data-slot=scroll-area-viewport]]:max-h-[480px] [&_[data-slot=scroll-area-viewport]]:overscroll-contain">
                  <Table>
                    <TableHeader className="sticky top-0 bg-card z-10">
                      <TableRow>
                        <TableHead>{tr("gui-label")}</TableHead>
                        <TableHead>{tr("td-col-table")}</TableHead>
                        <TableHead>{tr("gui-preview")}</TableHead>
                        <TableHead className="w-[100px] text-right"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {results.map((r, index) => (
                        <TableRow
                          key={r.key}
                          id={`${resultsId}-desktop-result-${index}`}
                          role="option"
                          aria-selected={highlightedIndex === index}
                          data-state={highlightedIndex === index ? "selected" : undefined}
                          onMouseEnter={() => setHighlightedIndex(index)}
                        >
                          <TableCell className="font-medium max-w-[260px] truncate" title={recordFormatting.label(r.raw, r.label, r.table_name)}>
                            <div>{recordFormatting.label(r.raw, r.label, r.table_name)}</div>
                            <Badge
                              variant={r.stale || r.assessment.kind === "stale" ? "destructive" : "secondary"}
                              className="mt-1 max-w-full whitespace-normal break-all text-xs"
                            >
                              {r.stale ? tr("msg-stale-unavailable") : r.assessment.label}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className="max-w-full whitespace-normal break-all font-mono text-xs"
                            >
                              <Table2 className="mr-1 h-3 w-3 shrink-0" />
                              {r.table_name}
                            </Badge>
                          </TableCell>
                          <TableCell
                            className="text-muted-foreground truncate max-w-[320px] text-xs"
                            title={r.preview}
                          >
                            {r.preview || "—"}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={validatingKey === r.key}
                              onClick={() => openResult(r)}
                            >
                              <ExternalLink />
                              {" "}
                              {validatingKey === r.key
                                ? tr("msg-checking")
                                : r.stale || r.assessment.kind === "stale"
                                  ? tr("msg-retry")
                                  : tr("msg-open")}
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ScrollArea>
              </div>
              {hasMore && (
                <div className="mt-3 flex justify-center">
                  <Button variant="outline" size="sm" onClick={handleLoadMore} disabled={loading}>
                    {tr("gui-load-more")}
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
      </>
      )}
    </div>
  );
}
