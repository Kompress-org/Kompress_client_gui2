import { useRecordFormatting } from "@/hooks/useRecordFormatting";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Search, SearchX, Table2, ExternalLink, ChevronLeft, ChevronRight } from "lucide-react";
import { directRecordNumber, recordIdFromResponse } from "@/lib/forms/openExactRecord";
import { assessSearchHit, responseMatchesSearchHit } from "@/lib/forms/searchHit";
import { nextPickerIndex } from "@/lib/forms/pickerNavigation";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { uiText } from "@/lib/uiText";
import { PageHeader } from "@/components/layout/PageHeader";

const PAGE_SIZE = 50;

export default function SearchPage() {
  const ws = useWorkspace();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [tableFilter, setTableFilter] = useState<string>("__all__");
  const [tables, setTables] = useState<string[]>([]);
  const [results, setResults] = useState<any[]>([]);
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
  const resultsRef = useRef<any[]>([]);
  resultsRef.current = results;

  const profile = ws.selectedProfileForTable || ws.selectedProfile;
  const recordFormatting = useRecordFormatting(profile);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const updateDesktopResults = () => setDesktopResults(media.matches);
    updateDesktopResults();
    media.addEventListener("change", updateDesktopResults);
    return () => media.removeEventListener("change", updateDesktopResults);
  }, []);

  useEffect(() => {
    if (highlightedIndex === null) return;
    const layout = desktopResults ? "desktop" : "mobile";
    document.getElementById(`${resultsId}-${layout}-result-${highlightedIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [desktopResults, highlightedIndex, resultsId]);

  useEffect(() => {
    if (!profile) return;
    api.getTableCatalog(profile).then((res: any) => {
      const list: string[] = (res.tables ?? []).map((t: any) => t.name ?? t.table_name).filter(Boolean).sort();
      setTables(list);
    }).catch(() => {});
  }, [profile]);

  async function doSearch(nextOffset = 0, append = false) {
    const requestId = ++searchSequence.current;
    validationSequence.current += 1;
    if (!profile) { setError(tr("msg-choose-a-workspace-first-home-workspace")); return; }
    if (!q.trim()) { setError(tr("msg-enter-a-search-query")); return; }
    const navigationNumber = directRecordNumber(q);
    if (navigationNumber) {
      if (tableFilter === "__all__") {
        setError(tr("msg-choose-a-table-before-opening-number-positions-and-ids-"));
        return;
      }
      setLoading(true);
      setError("");
      try {
        const response = await api.resolveRecordNavigationNumber(profile, tableFilter, navigationNumber);
        const id = recordIdFromResponse(response);
        if (!id) throw new Error(tr("dynamic-no-record-resolves-from-navigationnumber-with-the-confi", { navigationNumber: navigationNumber }));
        if (!confirmDiscardUnsavedChanges()) return;
        if (!ws.openExactRecord(profile, tableFilter, id)) throw new Error(tr("msg-the-resolved-record-could-not-be-opened"));
        nav("/record");
      } catch (e: any) {
        setError(translateError(e));
      } finally {
        setLoading(false);
      }
      return;
    }
    if (!append) setHighlightedIndex(null);
    setLoading(true);
    setError("");
    try {
      const tableName = tableFilter === "__all__" ? null : tableFilter;
      const res: any = await api.search(profile, tableName, q.trim(), PAGE_SIZE, nextOffset);
      if (requestId !== searchSequence.current) return;
      const hits: any[] = res.hits ?? res.results ?? res ?? [];
      // Tantivy search is same engine as picker — row_display_values is the label
      const mapped = hits.map((h: any, index: number) => ({
        key: `${requestId}:${nextOffset + index}`,
        id: assessSearchHit(h).id,
        table_name: h.table_name ?? h.tableName ?? tableName ?? "",
        profile_name: h.profile_name ?? profile,
        label: (h.row_display_values ?? h.rowDisplayValues ?? []).join(" · ") || h.label || String(h.id),
        preview: h.content_json ?? h.preview ?? h.contentJson ?? "",
        raw: h,
        assessment: assessSearchHit(h),
        validation: "idle" as "idle" | "validating" | "stale",
      }));
      if (append) setResults((prev) => [...prev, ...mapped]);
      else setResults(mapped);
      setHasMore(hits.length === PAGE_SIZE);
      setOffset(nextOffset);
      const total = res.total_hits ?? res.totalHits;
      if (typeof total === "number") setTotalHint(tr("search-total-hits", { count: total }));
      else setTotalHint(mapped.length ? tr("search-hit-count", { count: mapped.length, suffix: hits.length === PAGE_SIZE ? "+" : "" }) : "");
    } catch (e: any) {
      if (requestId !== searchSequence.current) return;
      setError(translateError(e));
    } finally {
      if (requestId === searchSequence.current) setLoading(false);
    }
  }

  async function openResult(result: any) {
    if (result.validation === "validating") return;
    const validationId = ++validationSequence.current;
    if (result.assessment.kind === "stale") {
      void doSearch(0, false);
      return;
    }
    if (result.assessment.kind === "archived") {
      if (!confirmDiscardUnsavedChanges()) return;
      if (ws.openExactRecord(result.profile_name, result.table_name, result.assessment.id, result.assessment.version)) nav("/record");
      else void doSearch(0, false);
      return;
    }
    if (!confirmDiscardUnsavedChanges()) return;
    setResults((current) => current.map((item) => item.key === result.key ? { ...item, validation: "validating" } : item));
    try {
      const response = await api.getRecord(result.profile_name, result.table_name, result.assessment.id);
      if (validationId !== validationSequence.current) return;
      if (!responseMatchesSearchHit(response, result.assessment.id)) throw new Error(tr("msg-search-hit-no-longer-matches-the-current-row"));
      if (!resultsRef.current.some((item) => item.key === result.key)) return;
      if (!ws.openExactRecord(result.profile_name, result.table_name, result.assessment.id)) throw new Error(tr("msg-search-hit-has-no-openable-workspace-target"));
      nav("/record");
    } catch {
      if (validationId === validationSequence.current) {
        setResults((current) => current.map((item) => item.key === result.key ? { ...item, validation: "stale" } : item));
      }
    }
  }

  function handleSearch() {
    doSearch(0, false);
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (results.length === 0) return;
      event.preventDefault();
      setHighlightedIndex((current) => nextPickerIndex(current, results.length, event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter" && highlightedIndex !== null) {
      event.preventDefault();
      const result = results[highlightedIndex];
      if (result) void openResult(result);
    } else if (event.key === "Enter") {
      handleSearch();
    }
  }

  function handleLoadMore() {
    doSearch(offset + PAGE_SIZE, true);
  }

  function handlePrevPage() {
    const next = Math.max(0, offset - PAGE_SIZE);
    doSearch(next, false);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<Search className="h-6 w-6 text-primary" />}
        title={tr("nav-search")}
        description={
          <>
            {tr("gui-global-search-across-the-workspace-same-tantivy-index-a")}
            <code className="text-xs">{tr("gui-column")}</code>
            {", "}
            <code className="text-xs">{tr("gui-data")}</code>
            {", "}
            <code className="text-xs">{tr("gui-order-by")}</code>
            {tr("gui-modifiers-with-a-table-selected")}
            <code className="text-xs">{tr("gui-number")}</code>
            {tr("gui-opens-that-id-or-visible-position-according-to-record-n")}
          </>
        }
      />

      {error && (
        <Alert variant="destructive">
          <AlertDescription className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
            {error}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{tr("gui-query")}</CardTitle>
          <CardDescription>
            {tr("gui-free-text-search-plus-column-constraints-on-the-server-")}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-0 basis-full sm:min-w-[240px] sm:flex-1">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setHighlightedIndex(null);
                }}
                placeholder={tr("gui-search-e-g-acme-status-active-or-6")}
                onKeyDown={handleSearchKeyDown}
                className="pl-9"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={results.length > 0}
                aria-controls={`${resultsId}-${desktopResults ? "desktop" : "mobile"}`}
                aria-activedescendant={highlightedIndex === null ? undefined : `${resultsId}-${desktopResults ? "desktop" : "mobile"}-result-${highlightedIndex}`}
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
            </div>
            <Select
              value={tableFilter}
              onValueChange={(value) => {
                setTableFilter(value);
                setHighlightedIndex(null);
              }}
            >
              <SelectTrigger className="w-full min-w-0 sm:w-[200px]">
                <SelectValue placeholder={tr("grants-label-all-tables")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">{tr("grants-label-all-tables")}</SelectItem>
                {tables.map((t) => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={handleSearch} disabled={loading || !q.trim()} className="w-full sm:w-auto">
              {loading ? tr("msg-searching") : tr("msg-search")}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="max-w-full break-all">
              {tr("grants-profile-prefix")}
              <span className="font-medium text-foreground">{profile || "—"}</span>
            </span>
            {profile && tables.length > 0 && (
              <Badge variant="secondary" className="text-[10px]">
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
                      value3: offset ? ` · offset ${offset}` : ""
                    }
                  )
                  : tr("msg-no-query-yet")}
            </CardDescription>
          </div>
          <div className="flex gap-1">
            <Button variant="outline" size="sm" disabled={loading || offset === 0} onClick={handlePrevPage}>
              <ChevronLeft className="h-4 w-4" />
              {tr("gui-prev")}
            </Button>
            <Button variant="outline" size="sm" disabled={loading || !hasMore} onClick={handleLoadMore}>
              {tr("gui-more")}
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : results.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <SearchX className="mx-auto h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium">
                {q.trim() ? tr("msg-no-results") : tr("msg-no-results-yet")}
              </p>
              <p className={uiText.hint}>
                {q.trim() ? tr("msg-try-a-broader-query-or-switch-tables") : tr("msg-enter-a-query-above-and-press-search-use-column-value-f")}
              </p>
            </div>
          ) : (
            <>
              <ScrollArea
                id={`${resultsId}-mobile`}
                role="listbox"
                aria-label={tr("gui-search-results")}
                className="max-h-[480px] overscroll-contain [&_[data-slot=scroll-area-viewport]]:overscroll-contain md:hidden"
              >
                <div className="space-y-2 pr-3">
                  {results.map((r: any, index: number) => (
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
                        variant={r.validation === "stale" || r.assessment.kind === "stale" ? "destructive" : "secondary"}
                        className="mt-2 max-w-full whitespace-normal break-all"
                      >
                        {r.validation === "stale" ? tr("msg-stale-unavailable") : r.assessment.label}
                      </Badge>
                      <Button
                        className="mt-3 w-full"
                        size="sm"
                        variant="secondary"
                        disabled={r.validation === "validating"}
                        onClick={() => openResult(r)}
                      >
                        <ExternalLink className="mr-1 h-3 w-3" />
                        {" "}
                        {r.validation === "validating"
                          ? tr("msg-validating")
                          : r.validation === "stale" || r.assessment.kind === "stale"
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
                <ScrollArea className="max-h-[480px] overscroll-contain [&_[data-slot=scroll-area-viewport]]:overscroll-contain">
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
                      {results.map((r: any, index: number) => (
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
                              variant={r.validation === "stale" || r.assessment.kind === "stale" ? "destructive" : "secondary"}
                              className="mt-1 max-w-full whitespace-normal break-all text-[10px]"
                            >
                              {r.validation === "stale" ? tr("msg-stale-unavailable") : r.assessment.label}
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
                              disabled={r.validation === "validating"}
                              onClick={() => openResult(r)}
                            >
                              <ExternalLink className="mr-1 h-3 w-3" />
                              {" "}
                              {r.validation === "validating"
                                ? tr("msg-checking")
                                : r.validation === "stale" || r.assessment.kind === "stale"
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
    </div>
  );
}
