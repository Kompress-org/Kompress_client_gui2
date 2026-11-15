import { listAction } from "@/lib/keybindings";
import { useRecordFormatting } from "@/hooks/useRecordFormatting";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useId, useRef, useState } from "react";
import { api, type SearchField, type SearchHit } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, Table2, X } from "lucide-react";
import { directRecordNumber, recordIdFromResponse } from "@/lib/forms/openExactRecord";
import { assessSearchHit, responseMatchesSearchHit, type SearchHitAssessment } from "@/lib/forms/searchHit";
import { nextPickerIndex } from "@/lib/forms/pickerNavigation";
import { tableProfile, profileMetadataError } from "@/lib/forms/tableTarget";
import { formatFieldValue } from "@/lib/temporal";

const PAGE_SIZE = 50;
export type SearchMode = "tables" | "data";
type SearchAction = "search" | "retry" | "more";
export type SearchOpenKind = "table" | "record";
type TableResult = { name: string; profile: string; error: string; linksTo: string[] };
type TableDetail = {
  name: string;
  columns?: { name: string; field_type?: string }[];
  row_display_columns?: string[];
  child_references?: { table: string; column: string }[];
};
// Newest rows shown for the selected table, so a table is recognised by what it holds.
const TABLE_SAMPLE_ROWS = 8;
export type SearchQuery = { profile: string; query: string; table: string; fields: SearchField[] };
type SearchResult = {
  key: string;
  table_name: string;
  profile_name: string;
  label: string;
  raw: SearchHit;
  assessment: SearchHitAssessment;
  stale: boolean;
};

function hitText(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim() ? value : fallback;
}

// A hit's stored values as text, like the TUI picker's preview: empty for null, list items joined.
function contentText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(contentText).filter(Boolean).join(", ");
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function hitContent(hit: SearchHit): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(hitText(hit.content_json ?? hit.contentJson, "{}"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key, contentText(value)]));
  } catch {
    return {};
  }
}

type RecordSearchProps = {
  profile: string;
  catalogProfile: string;
  initialTable: string;
  requestedMode: SearchMode | null;
  open: boolean;
  onRecordOpened: (kind: SearchOpenKind) => void;
  narrowTable: string;
  onNarrow: (filter: { query: string; fields: SearchField[] }) => void;
  onTableSearched: (search: SearchQuery) => void;
};

export function RecordSearch({ profile, catalogProfile, initialTable, requestedMode, open, onRecordOpened, narrowTable, onNarrow, onTableSearched }: RecordSearchProps) {
  const ws = useWorkspace();
  const [mode, setMode] = useState<SearchMode>(initialTable ? "data" : "tables");
  const [tableQuery, setTableQuery] = useState("");
  const [tableResults, setTableResults] = useState<TableResult[]>([]);
  const [tableLoading, setTableLoading] = useState(false);
  const [tableError, setTableError] = useState("");
  const [tableHighlight, setTableHighlight] = useState<number | null>(null);
  const [tableDetails, setTableDetails] = useState<Record<string, TableDetail[]>>({});
  const [tableSamples, setTableSamples] = useState<Record<string, SearchHit[] | null>>({});
  const [q, setQ] = useState("");
  const [tableFilter, setTableFilter] = useState<string>(initialTable || "__all__");
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const [tables, setTables] = useState<string[]>([]);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [submittedSearch, setSubmittedSearch] = useState<SearchQuery | null>(null);
  const [validatingKey, setValidatingKey] = useState<string | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [totalHint, setTotalHint] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null);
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

  const searchColumns = tableFilter === "__all__" ? [] : recordFormatting.columns(tableFilter);
  const fields: SearchField[] = searchColumns.flatMap((column) => {
    const value = (fieldValues[column] ?? "").trim();
    return value ? [{ column, value }] : [];
  });

  useEffect(() => {
    setFieldValues({});
  }, [tableFilter, profile]);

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

  // Like the TUI's picker, a non-empty list always has a row selected, and that row is the one Enter opens.
  const current = results.length > 0 ? Math.min(highlightedIndex ?? 0, results.length - 1) : null;

  const selectedResult = current === null ? null : results[current];
  const selectedContent = selectedResult ? hitContent(selectedResult.raw) : {};
  // Columns in the table's order, like the form; before the schema arrives, the hit's own keys.
  const schemaColumns = selectedResult ? recordFormatting.columns(selectedResult.table_name) : [];
  const previewColumns = schemaColumns.length
    ? schemaColumns.filter((column) => column in selectedContent)
    : Object.keys(selectedContent).sort();

  useEffect(() => {
    if (!open || mode !== "data" || current === null) return;
    document.getElementById(`${resultsId}-result-${current}`)?.scrollIntoView({ block: "nearest" });
  }, [open, mode, current, resultsId]);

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
          linksTo: [...new Set((table.depends_on ?? table.dependsOn ?? []).map((dependency: any) => String(dependency.table_name ?? dependency.tableName ?? "")).filter(Boolean))] as string[],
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
  const selectedTable = tableCurrent === null ? null : visibleTables[tableCurrent];
  const selectedTableDetail = selectedTable ? tableDetails[selectedTable.profile]?.find((table) => table.name === selectedTable.name) : undefined;

  // Column names and types come with the profile's details, fetched once per profile.
  const selectedTableProfile = open && mode === "tables" ? selectedTable?.profile ?? "" : "";
  useEffect(() => {
    if (!selectedTableProfile || tableDetails[selectedTableProfile]) return;
    let cancelled = false;
    api.getProfileDetails(selectedTableProfile).then((details: any) => {
      if (!cancelled) setTableDetails((current) => ({ ...current, [selectedTableProfile]: details.tables ?? [] }));
    }).catch(() => {
      // Without details the pane still shows what the catalog knows.
      if (!cancelled) setTableDetails((current) => ({ ...current, [selectedTableProfile]: [] }));
    });
    return () => { cancelled = true; };
  }, [selectedTableProfile, tableDetails]);

  const selectedTableKey = selectedTableProfile && selectedTable ? JSON.stringify([selectedTable.profile, selectedTable.name]) : "";
  useEffect(() => {
    if (!selectedTableKey || selectedTableKey in tableSamples) return;
    const [sampleProfile, sampleTable] = JSON.parse(selectedTableKey) as [string, string];
    let cancelled = false;
    // A short wait, so moving quickly through the list does not fetch every table passed over.
    const id = setTimeout(() => {
      api.search(sampleProfile, sampleTable, "", [], TABLE_SAMPLE_ROWS, 0).then((res) => {
        if (!cancelled) setTableSamples((current) => ({ ...current, [selectedTableKey]: res.hits ?? [] }));
      }).catch(() => {
        if (!cancelled) setTableSamples((current) => ({ ...current, [selectedTableKey]: null }));
      });
    }, 150);
    return () => { cancelled = true; clearTimeout(id); };
  }, [selectedTableKey, tableSamples]);

  const sampleRows = selectedTableKey ? tableSamples[selectedTableKey] : undefined;
  // Every column of the table; before its details arrive, the keys the rows carry.
  const sampleColumns = selectedTableDetail?.columns?.length
    ? selectedTableDetail.columns.map((column) => ({ name: column.name, fieldType: column.field_type ?? "text" }))
    : [...new Set((sampleRows ?? []).flatMap((hit) => Object.keys(hitContent(hit))))].map((name) => ({ name, fieldType: "text" }));
  // Rows come newest first and a row's position is its number in the table, so the newest one's position is the row count.
  const tableRowCount = sampleRows?.length ? Number(sampleRows[0].position) || null : sampleRows ? 0 : null;
  const linkedFrom = [...new Set((selectedTableDetail?.child_references ?? []).map((reference) => reference.table))];

  // A linked table is one step away: picking it puts its name in the filter, which selects it.
  function showTable(name: string) {
    setTableQuery(name);
    setTableHighlight(null);
    tableInputRef.current?.focus();
  }

  function openSampleRow(table: TableResult, hit: SearchHit) {
    const assessment = assessSearchHit(hit);
    if (assessment.kind !== "current") return;
    if (ws.openExactRecord(table.profile, table.name, assessment.id)) onRecordOpened("record");
    else setTableError(tr("msg-search-hit-has-no-openable-workspace-target"));
  }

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
    const nextOffset = append ? resultsRef.current.length : 0;
    const submitted = action === "search" ? { profile, query: q.trim(), table: tableFilter, fields } : submittedSearch;
    cancelDataRequests();
    if (!submitted) return;
    // Without a workspace, the line under the input says so.
    if (!submitted.profile) { clearDataResults(); return; }
    // Across all tables there is nothing to list until something is typed; `:number` only opens on Enter.
    if ((!submitted.query && submitted.fields.length === 0 && submitted.table === "__all__") || directRecordNumber(submitted.query)) {
      clearDataResults();
      return;
    }
    const requestId = searchSequence.current;
    setLoading(true);
    setError("");
    try {
      const tableName = submitted.table === "__all__" ? null : submitted.table;
      const res = await api.search(submitted.profile, tableName, submitted.query, submitted.fields, PAGE_SIZE, nextOffset);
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
          raw: h,
          assessment: assessSearchHit(h),
          stale: false,
        };
      });
      if (append) setResults((prev) => [...prev, ...mapped]);
      else {
        setResults(mapped);
        setHighlightedIndex(mapped.length > 0 ? 0 : null);
      }
      setSubmittedSearch(submitted);
      if (!append && mapped.length > 0 && (submitted.query || submitted.fields.length > 0) && submitted.table !== "__all__") onTableSearched(submitted);
      const total = res.total_hits ?? res.totalHits;
      setHasMore(hits.length === PAGE_SIZE && (typeof total !== "number" || nextOffset + hits.length < total));
      setTotalHint(typeof total === "number" ? tr("search-total-hits", { count: total }) : "");
    } catch (cause) {
      if (requestId === searchSequence.current && openRef.current) setError(translateError(cause));
    } finally {
      if (requestId === searchSequence.current) setLoading(false);
    }
  }

  // The list follows the query as it is typed, like the TUI's picker.
  useEffect(() => {
    if (!open || mode !== "data") return;
    const id = setTimeout(() => void doSearch(), q.trim() || fields.length > 0 ? 250 : 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, q, tableFilter, profile, fieldValues]);

  async function openNavigationNumber(navigationNumber: string) {
    cancelDataRequests();
    if (!profile) { setError(tr("msg-choose-a-workspace-first-home-workspace")); return; }
    if (tableFilter === "__all__") { setError(tr("msg-choose-a-table-before-opening-number-positions-and-ids-")); return; }
    const requestId = searchSequence.current;
    setError("");
    try {
      const response = await api.resolveRecordNavigationNumber(profile, tableFilter, navigationNumber);
      if (requestId !== searchSequence.current || !openRef.current) return;
      const id = recordIdFromResponse(response);
      if (!id) throw new Error(tr("dynamic-no-record-resolves-from-navigationnumber-with-the-confi", { navigationNumber }));
      if (!ws.openExactRecord(profile, tableFilter, id)) throw new Error(tr("msg-the-resolved-record-could-not-be-opened"));
      onRecordOpened("record");
    } catch (cause) {
      if (requestId === searchSequence.current && openRef.current) setError(translateError(cause));
    }
  }

  function loadMoreNear(index: number) {
    if (hasMore && !loading && index >= results.length - 10) void doSearch("more");
  }

  async function openResult(result: SearchResult) {
    if (!openRef.current || validatingKey === result.key) return;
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

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    const action = listAction(event, "picker");
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    // Like Helix's picker, Tab and S-Tab move through the results like C-n and C-p.
    if (action === "move_next" || action === "move_previous" || action === "command_autocomplete" || action === "command_autocomplete_previous") {
      if (results.length === 0) return;
      event.preventDefault();
      const next = nextPickerIndex(current, results.length, action === "move_next" || action === "command_autocomplete" ? 1 : -1);
      setHighlightedIndex(next);
      if (next !== null) loadMoreNear(next);
    } else if (action === "select") {
      event.preventDefault();
      const navigationNumber = directRecordNumber(q);
      if (navigationNumber) void openNavigationNumber(navigationNumber);
      else if (current !== null && results[current]) void openResult(results[current]);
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
        <div className="space-y-2">
          <div className="relative min-w-0">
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
          </div>
          {tableError && (
            <p className="flex flex-wrap items-center gap-2 whitespace-pre-wrap text-xs text-destructive [overflow-wrap:anywhere]" role="alert">
              {tableError}
              <Button type="button" variant="outline" size="sm" disabled={tableLoading || !catalogProfile} onClick={() => void loadTableResults()}>
                {tr("record-search-retry-tables")}
              </Button>
            </p>
          )}
          <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div
              id={`${resultsId}-tables`}
              role="listbox"
              aria-label={tr("record-search-tables")}
              aria-busy={tableLoading}
              className="max-h-[min(60dvh,560px)] overflow-y-auto overscroll-contain rounded-md border"
            >
              {!tableLoading && visibleTables.map((table, index) => (
                <div
                  key={JSON.stringify([table.profile, table.name])}
                  id={`${resultsId}-table-${index}`}
                  role="option"
                  aria-selected={tableCurrent === index}
                  onMouseEnter={() => setTableHighlight(index)}
                  onClick={() => void openTable(table)}
                  className={`flex min-w-0 cursor-pointer items-baseline gap-3 px-3 py-1.5 text-sm ${tableCurrent === index ? "bg-accent text-accent-foreground" : ""}`}
                >
                  <span className="min-w-0 flex-1 truncate" title={table.name}>{table.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{table.profile}</span>
                </div>
              ))}
              {(tableLoading || !visibleTables.length) && (
                <p className="px-3 py-2 text-sm text-muted-foreground" role="status">
                  {tableLoading ? tr("common-loading") : tr("gui-no-tables-match")}
                </p>
              )}
            </div>
            {!tableLoading && selectedTable && (
              <div className="hidden max-h-[min(60dvh,560px)] min-w-0 content-start gap-3 overflow-y-auto rounded-md border p-3 text-sm md:grid">
                <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                  {tableRowCount !== null && (
                    <>
                      <dt className="text-muted-foreground">{tr("record-search-rows")}</dt>
                      <dd>{tableRowCount}</dd>
                    </>
                  )}
                  {[{ label: tr("record-search-links-to"), tables: selectedTable.linksTo }, { label: tr("record-search-linked-from"), tables: linkedFrom }]
                    .filter((links) => links.tables.length > 0)
                    .map((links) => (
                      <div key={links.label} className="contents">
                        <dt className="text-muted-foreground">{links.label}</dt>
                        <dd className="min-w-0 [overflow-wrap:anywhere]">
                          {links.tables.map((name, index) => (
                            <span key={name}>
                              {index > 0 && ", "}
                              <button type="button" className="hover:underline" onClick={() => showTable(name)}>{name}</button>
                            </span>
                          ))}
                        </dd>
                      </div>
                    ))}
                </dl>
                {sampleRows === undefined || (!selectedTableDetail && !tableDetails[selectedTable.profile]) ? (
                  <p className="text-muted-foreground">{tr("common-loading")}</p>
                ) : sampleRows === null ? null : (
                  // The table's columns as the header and its newest rows under them, so its shape and contents read at once.
                  <div className="min-w-0 overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr>
                          {sampleColumns.map((column) => (
                            <th key={column.name} className="whitespace-nowrap pb-1 pr-4 text-left font-normal text-muted-foreground">{column.name}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {sampleRows.map((hit, index) => {
                          const content = hitContent(hit);
                          return (
                            <tr key={`${String(hit.id)}:${index}`} className="cursor-pointer border-t hover:bg-accent hover:text-accent-foreground" onClick={() => openSampleRow(selectedTable, hit)}>
                              {sampleColumns.map((column) => {
                                const value = formatFieldValue(content[column.name] ?? "", column.fieldType);
                                return <td key={column.name} className="max-w-[16rem] truncate whitespace-nowrap py-0.5 pr-4" title={value}>{value}</td>;
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {sampleRows.length === 0 && <p className="pt-1 text-muted-foreground">{tr("gui-no-rows-in-this-table")}</p>}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                ref={inputRef}
                aria-label={tr("nav-search")}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={tr("gui-search-e-g-acme-status-active-or-6")}
                onKeyDown={handleSearchKeyDown}
                className="pl-9"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={results.length > 0}
                aria-controls={`${resultsId}-results`}
                aria-activedescendant={current === null ? undefined : `${resultsId}-result-${current}`}
                aria-describedby={`${resultsId}-selection-status`}
              />
              <p id={`${resultsId}-selection-status`} className="sr-only" aria-live="polite">
                {current === null
                  ? ""
                  : tr(
                    "dynamic-result-value1-of-length-selected-value3",
                    {
                      value1: current + 1,
                      length: results.length,
                      value3: results[current]?.label ?? ""
                    }
                  )}
              </p>
            </div>
            <Select
              value={tableFilter}
              onValueChange={(value) => {
                scopeChosen.current = true;
                setTableFilter(value);
                clearDataResults();
              }}
            >
              <SelectTrigger className="w-auto max-w-[40%]" aria-label={tr("record-search-scope")} disabled={catalogLoading}>
                <SelectValue placeholder={tr("grants-label-all-tables")} />
              </SelectTrigger>
              <SelectContent data-record-search>
                <SelectItem value="__all__">{tr("grants-label-all-tables")}</SelectItem>
                {[...new Set([...(tableFilter === "__all__" ? [] : [tableFilter]), ...tables])].map((t) => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {tableFilter !== "__all__" && (
              <Button type="button" size="sm" variant="ghost" aria-expanded={fieldsOpen} onClick={() => setFieldsOpen(!fieldsOpen)}>
                {tr("record-search-by-fields")}
              </Button>
            )}
            {results.length > 0 && submittedSearch && (submittedSearch.query || submittedSearch.fields.length > 0) && submittedSearch.table === narrowTable && (
              <Button type="button" size="sm" variant="ghost" onClick={() => onNarrow({ query: submittedSearch.query, fields: submittedSearch.fields })}>
                {tr("record-search-show-only")}
              </Button>
            )}
          </div>
          {fieldsOpen && tableFilter !== "__all__" && (
            <div className="grid max-h-64 grid-cols-1 gap-2 overflow-auto rounded-md border p-3 md:grid-cols-2">
              {searchColumns.map((column) => (
                <label key={column} className="min-w-0 space-y-1 text-xs">
                  <span>{column}</span>
                  <Input
                    value={fieldValues[column] ?? ""}
                    onChange={(event) => setFieldValues((current) => ({ ...current, [column]: event.target.value }))}
                    onKeyDown={handleSearchKeyDown}
                  />
                </label>
              ))}
            </div>
          )}
          {fields.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {fields.map((field) => (
                <Badge key={field.column} variant="secondary" className="max-w-full gap-1">
                  <span className="truncate">{field.column}: {field.value}</span>
                  <button type="button" aria-label={`${tr("common-remove")}: ${field.column}`} onClick={() => setFieldValues((current) => ({ ...current, [field.column]: "" }))}>
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
            </div>
          )}
          {!profile && <p className="text-xs text-warning-text">{tr("gui-choose-a-workspace-on-home-first")}</p>}
          {error && <p className="whitespace-pre-wrap text-xs text-destructive [overflow-wrap:anywhere]" role="alert">{error}</p>}
          {catalogError && (
            <p className="flex flex-wrap items-center gap-2 text-xs text-destructive" role="alert">
              {catalogError}
              <Button type="button" variant="outline" size="sm" onClick={() => setCatalogRetry((current) => current + 1)}>
                {tr("record-search-retry-tables")}
              </Button>
            </p>
          )}
          <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div
              id={`${resultsId}-results`}
              role="listbox"
              aria-label={tr("gui-search-results")}
              aria-busy={loading}
              className="max-h-[min(60dvh,560px)] overflow-y-auto overscroll-contain rounded-md border"
              onScroll={(event) => {
                const list = event.currentTarget;
                if (list.scrollTop + list.clientHeight >= list.scrollHeight - 80) loadMoreNear(results.length);
              }}
            >
              {results.map((r, index) => {
                const label = recordFormatting.label(r.raw, r.label, r.table_name);
                const stale = r.stale || r.assessment.kind === "stale";
                return (
                  <div
                    key={r.key}
                    id={`${resultsId}-result-${index}`}
                    role="option"
                    aria-selected={current === index}
                    onMouseEnter={() => setHighlightedIndex(index)}
                    onClick={() => void openResult(r)}
                    className={`flex min-w-0 cursor-pointer items-baseline gap-3 px-3 py-1.5 text-sm ${current === index ? "bg-accent text-accent-foreground" : ""}`}
                  >
                    <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
                    {tableFilter === "__all__" && <span className="shrink-0 font-mono text-xs text-muted-foreground">{r.table_name}</span>}
                    {validatingKey === r.key
                      ? <span className="shrink-0 text-xs text-muted-foreground">{tr("msg-checking")}</span>
                      : (stale || r.assessment.kind === "archived") && (
                        <Badge variant={stale ? "destructive" : "secondary"} className="shrink-0 text-xs">
                          {r.stale ? tr("msg-stale-unavailable") : r.assessment.label}
                        </Badge>
                      )}
                  </div>
                );
              })}
              {results.length === 0 && (
                <p className="px-3 py-2 text-sm text-muted-foreground" role="status">
                  {loading ? tr("msg-searching") : !q.trim() && tableFilter === "__all__" ? tr("msg-enter-a-search-query") : directRecordNumber(q) ? tr("record-search-data-hint") : tr("msg-no-results")}
                </p>
              )}
            </div>
            {selectedResult && (
              <dl className="hidden max-h-[min(60dvh,560px)] grid-cols-[auto_minmax(0,1fr)] content-start gap-x-3 gap-y-1 overflow-y-auto rounded-md border p-3 text-sm md:grid">
                {previewColumns.map((column) => (
                  <div key={column} className="contents">
                    <dt className="text-muted-foreground">{column}</dt>
                    <dd className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{recordFormatting.field(selectedResult.table_name, column, selectedContent[column])}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {loading && results.length > 0 ? tr("msg-searching") : totalHint}
          </p>
        </div>
      )}
    </div>
  );
}
