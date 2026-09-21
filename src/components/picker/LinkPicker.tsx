import { useRecordFormatting } from "@/hooks/useRecordFormatting";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/api/tauri";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useWorkspace } from "@/stores/app";
import { nextPickerIndex } from "@/lib/forms/pickerNavigation";
import { assessSearchHit, responseMatchesSearchHit } from "@/lib/forms/searchHit";
import { uiText } from "@/lib/uiText";

export function LinkPicker({
  open,
  onOpenChange,
  fieldName,
  targetTable,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  fieldName: string;
  targetTable: string;
  onSelect: (id: string, displayValues: string[]) => void;
}) {
  const ws = useWorkspace();
  const recordFormatting = useRecordFormatting(ws.selectedProfileForTable || ws.selectedProfile);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null);
  const resultsId = useId();
  const resultsScrollerRef = useRef<HTMLDivElement>(null);
  const requestSequence = useRef(0);
  const validationSequence = useRef(0);
  const resultsRef = useRef<any[]>([]);
  resultsRef.current = results;

  async function search(append = false) {
    const requestId = ++requestSequence.current;
    validationSequence.current += 1;
    const profile = ws.selectedProfileForTable || ws.selectedProfile;
    if (!profile || !targetTable) return;
    setBusy(true);
    try {
      const offset = append ? resultsRef.current.length : 0;
      const res: any = await api.search(profile, targetTable, q, 60, offset);
      if (requestId !== requestSequence.current) return;
      const hits: any[] = res.hits ?? res.results ?? [];
      const mapped = hits.map((h: any, index: number) => ({
        key: `${requestId}:${offset + index}`,
        id: assessSearchHit(h).id,
        raw: h,
        label: h.row_display_values?.join(" · ") || h.content_json?.slice(0, 80) || String(h.id),
        displayValues: (h.row_display_values ?? h.rowDisplayValues ?? []).map(String),
        table: h.table_name ?? targetTable,
        preview: h.content_json ?? "",
        assessment: assessSearchHit(h),
        validation: "idle" as "idle" | "validating" | "stale",
      }));
      if (!append) setHighlightedIndex(null);
      const nextResults = append ? [...resultsRef.current, ...mapped] : mapped;
      resultsRef.current = nextResults;
      setResults(nextResults);
      setHasMore(hits.length === 60);
    } catch {} finally {
      if (requestId === requestSequence.current) setBusy(false);
    }
  }

  useEffect(() => {
    setHighlightedIndex(null);
    if (open) search(false);
    else {
      requestSequence.current += 1;
      validationSequence.current += 1;
    }
  }, [open, targetTable]);
  useEffect(() => {
    requestSequence.current += 1;
    validationSequence.current += 1;
    setHighlightedIndex(null);
    resultsRef.current = [];
    setResults([]);
    setHasMore(false);
    const id = setTimeout(() => { if (open) search(false); }, 300);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => {
    if (highlightedIndex === null) return;
    const row = document.getElementById(`${resultsId}-result-${highlightedIndex}`);
    if (row && resultsScrollerRef.current?.contains(row)) {
      row.scrollIntoView({ block: "nearest" });
    }
  }, [highlightedIndex, resultsId]);

  async function chooseResult(index: number) {
    const result = results[index];
    if (!result) return;
    if (result.validation === "validating") return;
    if (result.assessment.kind === "stale") {
      void search(false);
      return;
    }
    if (result.assessment.kind === "archived") {
      return;
    }
    const validationId = ++validationSequence.current;
    setResults((current) => current.map((item) => item.key === result.key ? { ...item, validation: "validating" } : item));
    try {
      const profile = ws.selectedProfileForTable || ws.selectedProfile;
      if (!profile) throw new Error(tr("msg-workspace-unavailable"));
      const response = await api.getRecord(profile, result.table, result.assessment.id);
      if (validationId !== validationSequence.current || !resultsRef.current.some((item) => item.key === result.key) || !responseMatchesSearchHit(response, result.assessment.id)) throw new Error(tr("msg-stale-search-hit"));
      onSelect(result.assessment.id, result.displayValues);
      onOpenChange(false);
    } catch {
      if (validationId === validationSequence.current) setResults((current) => current.map((item) => item.key === result.key ? { ...item, validation: "stale" } : item));
    }
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex((current) => nextPickerIndex(current, results.length, event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter" && highlightedIndex !== null) {
      event.preventDefault();
      chooseResult(highlightedIndex);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid max-h-[calc(100dvh-2rem)] max-w-2xl grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
        <DialogHeader>
          <DialogTitle>{tr("msg-choose")}{fieldName || targetTable}</DialogTitle>
          <DialogDescription>
            {tr("gui-related-record-picker-type-to-search-supports-column-da")}
          </DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)_auto_auto] gap-3">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder={tr("gui-search-related-records")}
            autoFocus
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-haspopup="grid"
            aria-controls={resultsId}
            aria-activedescendant={highlightedIndex === null ? undefined : `${resultsId}-result-${highlightedIndex}`}
          />
          <div
            ref={resultsScrollerRef}
            className="flex min-h-0 max-h-[50dvh] overflow-x-hidden overflow-y-auto rounded-lg border"
          >
            <Table id={resultsId} role="grid">
              <TableHeader>
                <TableRow>
                  <TableHead>{tr("gui-label")}</TableHead>
                  <TableHead>{tr("td-col-table")}</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {results.map((r, index) => (
                  <TableRow
                    key={r.key}
                    id={`${resultsId}-result-${index}`}
                    aria-selected={highlightedIndex === index}
                    data-state={highlightedIndex === index ? "selected" : undefined}
                    onMouseEnter={() => setHighlightedIndex(index)}
                  >
                    <TableCell className="font-medium">
                      <div>{recordFormatting.label(r.raw, r.label, r.table)}</div>
                      <Badge
                        variant={r.validation === "stale" || r.assessment.kind === "stale" ? "destructive" : "secondary"}
                        className="mt-1 text-[10px]"
                      >
                        {r.validation === "stale" ? tr("msg-stale-unavailable") : r.assessment.label}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{r.table}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        disabled={r.validation === "validating" || r.assessment.kind === "archived"}
                        title={r.assessment.kind === "archived" ? tr("msg-archived-versions-cannot-be-linked-as-current-records") : undefined}
                        onClick={() => chooseResult(index)}
                      >
                        {r.validation === "validating"
                          ? tr("msg-checking")
                          : r.assessment.kind === "archived"
                            ? tr("msg-archived")
                            : r.validation === "stale" || r.assessment.kind === "stale"
                              ? tr("msg-refresh")
                              : tr("msg-select")}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {results.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3} className="text-center text-muted-foreground">
                      {busy ? tr("msg-searching") : tr("msg-no-results-2")}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {hasMore && (
            <Button variant="outline" size="sm" onClick={() => search(true)}>{tr("gui-load-more")}</Button>
          )}
          <p className={uiText.hint}>{tr("gui-select-enter-choose-esc-close")}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function WorkspacePicker({
  open,
  onOpenChange,
  targetTable,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  targetTable?: string;
  onSelect: (profile: string, table: string, id: string, version?: number) => void;
}) {
  const ws = useWorkspace();
  const recordFormatting = useRecordFormatting(ws.selectedProfileForTable || ws.selectedProfile);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null);
  const resultsId = useId();
  const resultsScrollerRef = useRef<HTMLDivElement>(null);
  const requestSequence = useRef(0);
  const validationSequence = useRef(0);
  const profile = ws.selectedProfileForTable || ws.selectedProfile;

  useEffect(() => {
    setHighlightedIndex(null);
    setResults([]);
  }, [profile, targetTable]);

  useEffect(() => {
    const requestId = ++requestSequence.current;
    validationSequence.current += 1;
    setHighlightedIndex(null);
    setResults([]);
    setSearchError("");
    setSearching(false);
    if (!open || (!targetTable && !q.trim())) return;
    if (!profile) {
      setSearchError(tr("msg-choose-a-workspace-first-home-workspace"));
      return;
    }
    setSearching(true);
    const id = setTimeout(async () => {
      try {
        const res: any = await api.search(profile, targetTable ?? null, q, 60, 0);
        if (requestId !== requestSequence.current) return;
        const hits: any[] = res.hits ?? [];
        setHighlightedIndex(null);
        setResults(hits.map((hit, index) => ({ ...hit, key: `${requestId}:${index}`, profile_name: profile, assessment: assessSearchHit(hit), validation: "idle" })));
      } catch (error) {
        if (requestId === requestSequence.current) setSearchError(translateError(error));
      } finally {
        if (requestId === requestSequence.current) setSearching(false);
      }
    }, 300);
    return () => {
      clearTimeout(id);
      requestSequence.current += 1;
    };
  }, [q, open, profile, targetTable, refreshNonce]);

  useEffect(() => {
    if (highlightedIndex === null) return;
    const row = document.getElementById(`${resultsId}-result-${highlightedIndex}`);
    if (row && resultsScrollerRef.current?.contains(row)) {
      row.scrollIntoView({ block: "nearest" });
    }
  }, [highlightedIndex, resultsId]);

  async function choose(hit: any) {
    const table = hit.table_name ?? hit.tableName;
    if (typeof table !== "string" || !table.trim()) {
      setResults((current) => current.map((item) => item.key === hit.key ? { ...item, validation: "stale" } : item));
      setRefreshNonce((current) => current + 1);
      return;
    }
    if (hit.assessment.kind === "stale") {
      setRefreshNonce((current) => current + 1);
      return;
    }
    if (hit.assessment.kind === "archived") {
      onSelect(hit.profile_name, table, hit.assessment.id, hit.assessment.version);
      onOpenChange(false);
      return;
    }
    const validationId = ++validationSequence.current;
    setResults((current) => current.map((item) => item.key === hit.key ? { ...item, validation: "validating" } : item));
    try {
      const response = await api.getRecord(hit.profile_name, table, hit.assessment.id);
      if (validationId !== validationSequence.current || !responseMatchesSearchHit(response, hit.assessment.id)) throw new Error(tr("msg-stale-search-hit"));
      onSelect(hit.profile_name, table, hit.assessment.id);
      onOpenChange(false);
    } catch {
      if (validationId === validationSequence.current) setResults((current) => current.map((item) => item.key === hit.key ? { ...item, validation: "stale" } : item));
    }
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex((current) => nextPickerIndex(current, results.length, event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter" && highlightedIndex !== null) {
      event.preventDefault();
      const hit = results[highlightedIndex];
      if (hit) choose(hit);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid max-h-[calc(100dvh-2rem)] max-w-2xl grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
        <DialogHeader>
          <DialogTitle>{targetTable ? tr("record-search-current-table") : tr("gui-workspace-search")}</DialogTitle>
          <DialogDescription>{targetTable || tr("gui-search-across-all-tables-in-the-workspace")}</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-3">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder={tr(targetTable ? "record-search-current-table" : "gui-search-workspace")}
            autoFocus
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-haspopup="listbox"
            aria-controls={resultsId}
            aria-activedescendant={highlightedIndex === null ? undefined : `${resultsId}-result-${highlightedIndex}`}
          />
          <div
            ref={resultsScrollerRef}
            className="flex min-h-0 max-h-[50dvh] overflow-x-hidden overflow-y-auto rounded-lg border"
          >
            <Table id={resultsId} role="listbox">
              <TableHeader aria-hidden="true">
                <TableRow>
                  <TableHead>{tr("gui-label")}</TableHead>
                  <TableHead>{tr("td-col-table")}</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {results.map((h: any, index) => (
                  <TableRow
                    key={h.key}
                    id={`${resultsId}-result-${index}`}
                    role="option"
                    aria-selected={highlightedIndex === index}
                    data-state={highlightedIndex === index ? "selected" : undefined}
                    onMouseEnter={() => setHighlightedIndex(index)}
                  >
                    <TableCell>
                      <div>
                        {recordFormatting.label(h, String(h.id))}
                      </div>
                      <Badge
                        variant={h.validation === "stale" || h.assessment.kind === "stale" ? "destructive" : "secondary"}
                        className="mt-1 text-[10px]"
                      >
                        {h.validation === "stale" ? tr("msg-stale-unavailable") : h.assessment.label}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{h.table_name ?? h.tableName}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" disabled={h.validation === "validating"} onClick={() => choose(h)}>
                        {h.validation === "validating"
                          ? tr("msg-checking")
                          : h.validation === "stale" || h.assessment.kind === "stale"
                            ? tr("msg-retry")
                            : tr("msg-open")}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {results.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3} className="text-center text-muted-foreground">
                      {searchError ? <span role="alert" className="text-destructive">{searchError}</span> : (
                        <span role="status">{tr(searching ? "gui-searching" : "gui-no-results")}</span>
                      )}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
