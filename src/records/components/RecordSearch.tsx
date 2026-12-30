import { listAction } from "@/shared/keybindings/keybindings";
import { useDeferredLoading } from "@/shared/utils/useDeferredLoading";
import { prefetchTableOpen } from "@/records/lib/recordPrefetch";
import { recordSearchProfile } from "@/records/lib/searchProfile";
import { TableMapAction, useTableMap } from "@/records/recordMap/TableMapAction";
import { useRecordFormatting } from "@/records/useRecordFormatting";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { recordsApi, type SearchField, type SearchHit } from "@/records/api";
import { useWorkspace } from "@/workspace/store";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Badge } from "@/shared/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { ArrowRight, ChevronRight, Columns2, ExternalLink, Search, Table2, X } from "lucide-react";
import { besideRecord, isBesideKey } from "@/records/panes/openBeside";
import { directRecordNumber, recordIdFromResponse, type RecordVersion } from "@/records/lib/openExactRecord";
import { assessSearchHit, responseMatchesSearchHit, type SearchHitAssessment } from "@/records/lib/searchHit";
import { nextPickerIndex } from "@/records/lib/pickerNavigation";
import { tableProfile, profileMetadataError } from "@/tables/lib/tableTarget";
import { formatFieldValue } from "@/shared/temporal/temporal";
import { workspaceTableName } from "@/workspace/workspaceCache";

const PAGE_SIZE = 50;
export type SearchMode = "tables" | "data";
type SearchAction = "search" | "retry" | "more";
type Destination = "current" | "beside";
export type SearchOpenKind = "table" | "record";
type TableResult = { name: string; profile: string; error: string; linksTo: string[] };
// Newest rows shown for the selected table, so a table is recognised by what it holds.
const TABLE_SAMPLE_ROWS = 8;
// On phones a result's second line also shows this many filled columns beyond its display values.
const PHONE_SNIPPET_FIELDS = 2;
export type SearchQuery = { profile: string; query: string; table: string; fields: SearchField[] };
type SearchResult = {
  key: string;
  table_name: string;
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

function hitDisplayValues(hit: SearchHit): string[] {
  const values = hit.row_display_values ?? hit.rowDisplayValues;
  return Array.isArray(values) ? values.map(String) : [];
}

/** Choosing a row for a link instead of opening it: the data search with its scope locked to the link's table. */
export type SearchPick = {
  table: string;
  field: string;
  initialQuery?: string;
  onChoose: (id: string, displayValues: string[]) => void;
  onVisit?: (id: string, version?: string) => void;
  onCancel: () => void;
  /** On touch screens the panel opens on the list without the keyboard, and the keyboard's Search key only hides it. */
  touch?: boolean;
};

type RecordSearchProps = {
  profile: string;
  catalogProfile: string;
  initialTable: string;
  requestedMode: SearchMode | null;
  open: boolean;
  onRecordOpened: (kind: SearchOpenKind) => void;
  narrowTable: string;
  onNarrow: (filter: { query: string; fields: SearchField[] }) => void;
  activeFilter: { query: string; fields: SearchField[] } | null;
  pick?: SearchPick;
};

export const RecordSearch = memo(function RecordSearch({ profile, catalogProfile, initialTable, requestedMode, open, onRecordOpened, narrowTable, onNarrow, activeFilter, pick }: RecordSearchProps) {
  useTranslation();
  const ws = useWorkspace(useShallow((state) => ({
    openExactRecord: state.openExactRecord,
    openRecordBuffer: state.openRecordBuffer,
    openRecordBeside: state.openRecordBeside,
    hasSource: !!state.activeRecordBufferKey,
  })));
  const session = useWorkspaceSession();
  const picking = !!pick;
  const canOpenBeside = !picking && ws.hasSource;
  const modeRequest = open ? picking ? "data" : requestedMode : null;
  const [previousModeRequest, setPreviousModeRequest] = useState(modeRequest);
  const [mode, setMode] = useState<SearchMode>(picking ? "data" : modeRequest ?? (initialTable ? "data" : "tables"));
  if (previousModeRequest !== modeRequest) {
    setPreviousModeRequest(modeRequest);
    if (modeRequest) setMode(modeRequest);
  }
  const [tableQuery, setTableQuery] = useState("");
  const { openTableMap, tableMap } = useTableMap(catalogProfile, open && mode === "tables" && !picking);
  const [tableError, setTableError] = useState("");
  const [tableHighlight, setTableHighlight] = useState<number | null>(null);
  const [tableSamples, setTableSamples] = useState<Record<string, SearchHit[] | null>>({});
  const [q, setQ] = useState(pick?.initialQuery ?? "");
  const [tableFilter, setTableFilter] = useState<string>(initialTable || "__all__");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [submittedSearch, setSubmittedSearch] = useState<SearchQuery | null>(null);
  const [validatingKey, setValidatingKey] = useState<string | null>(null);
  const searchProfile = recordSearchProfile(profile, catalogProfile);
  const activeCatalogProfile = mode === "tables" ? catalogProfile : searchProfile;
  // A locked scope needs no table list.
  const catalog = useMemo(() => !picking && activeCatalogProfile ? session?.tableCatalog(activeCatalogProfile) : undefined, [picking, session, activeCatalogProfile]);
  const catalogTables = useWorkspaceResource(catalog);
  const ownerProfile = useCallback((name: string, hit?: SearchHit) => {
    const table = catalogTables?.find((entry) => workspaceTableName(entry) === name);
    const fallback = name === initialTable ? profile : searchProfile;
    return hitText(hit?.profile_name, tableProfile(table, fallback).profile);
  }, [catalogTables, initialTable, profile, searchProfile]);
  const [catalogFailure, setCatalogFailure] = useState<{ catalog: typeof catalog; error: string }>();
  const catalogError = catalogFailure?.catalog === catalog ? catalogFailure?.error : undefined;
  const catalogLoading = !!catalog && catalogTables === undefined && !catalogError;
  const tableLoading = mode === "tables" && catalogLoading;
  const [hasMore, setHasMore] = useState(false);
  const [totalHint, setTotalHint] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null);
  const resultsId = useId();
  const searchSequence = useRef(0);
  const searchTimer = useRef<number>(undefined);
  const validationSequence = useRef(0);
  const catalogSequence = useRef(0);
  const scopeChosen = useRef(false);
  // Whether a row was moved to with the keys since the list last changed.
  const movedByKey = useRef(false);
  const openRef = useRef(open);
  openRef.current = open;

  const resultsRef = useRef<SearchResult[]>([]);
  resultsRef.current = results;

  const inputRef = useRef<HTMLInputElement>(null);
  const tableInputRef = useRef<HTMLInputElement>(null);
  const recordFormatting = useRecordFormatting(open && mode === "data" ? searchProfile : "");

  const scopedFilter = tableFilter === narrowTable ? activeFilter : null;
  const fields = scopedFilter?.fields ?? [];
  const nextSearch: SearchQuery = { profile: searchProfile, query: [scopedFilter?.query, q.trim()].filter(Boolean).join(" "), table: tableFilter, fields };
  // Without a workspace, the line under the input says so. Across all tables there is nothing to list
  // until something is typed; `:number` only opens on Enter.
  const searchable = !!nextSearch.profile && (!!nextSearch.query || fields.length > 0 || tableFilter !== "__all__")
    && (picking || !directRecordNumber(nextSearch.query));
  // The rows shown belong to an earlier search. They stay in place, greyed, and cannot be chosen.
  const waiting = searchable && JSON.stringify(submittedSearch) !== JSON.stringify(nextSearch);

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
    if (open && !pick?.touch) (mode === "tables" ? tableInputRef : inputRef).current?.select();
    return () => {
      searchSequence.current += 1;
      validationSequence.current += 1;
    };
  }, [open, mode]);

  useEffect(() => {
    cancelDataRequests();
    setTableError("");
  }, [open, mode]);

  useEffect(() => {
    if (!scopeChosen.current) {
      setTableFilter(initialTable || "__all__");
      clearDataResults();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTable]);

  // Like the TUI's picker, a non-empty list always has a row selected, and that row is the one Enter opens.
  const shown = results.length > 0 ? Math.min(highlightedIndex ?? 0, results.length - 1) : null;
  const current = waiting ? null : shown;

  const selectedResult = shown === null ? null : results[shown];
  useEffect(() => {
    if (!open || mode !== "data" || waiting || picking || !selectedResult || selectedResult.stale || selectedResult.assessment.kind === "stale") return;
    const { assessment, table_name: table } = selectedResult;
    const resultProfile = ownerProfile(table, selectedResult.raw);
    const timer = setTimeout(() => prefetchTableOpen(session, resultProfile,
      recordSearchProfile(resultProfile, catalogProfile), table,
      { id: assessment.id, version: assessment.kind === "saved_version" ? assessment.version : undefined }), 50);
    return () => clearTimeout(timer);
  }, [open, mode, waiting, selectedResult, session, catalogProfile, ownerProfile, picking]);
  const selectedContent = selectedResult ? hitContent(selectedResult.raw) : {};
  const resultContents = useMemo(() => new Map(results.map((result) => [result.key, hitContent(result.raw)])), [results]);
  // Columns in the table's order, like the form; before the schema arrives, the hit's own keys.
  const schemaColumns = selectedResult ? recordFormatting.columns(selectedResult.table_name) : [];
  const previewColumns = schemaColumns.length
    ? schemaColumns.filter((column) => column in selectedContent)
    : Object.keys(selectedContent).sort();

  const loadCatalog = useCallback(async (force = false) => {
    if (!catalog) return;
    const requestId = ++catalogSequence.current;
    setCatalogFailure(undefined);
    try {
      await catalog.fetch({ force });
    } catch (cause) {
      if (requestId === catalogSequence.current && openRef.current && (force || catalog.get() === undefined)) {
        setCatalogFailure({ catalog, error: translateError(cause) });
      }
    }
  }, [catalog]);

  useEffect(() => {
    if (open) void loadCatalog();
    return () => { catalogSequence.current += 1; };
  }, [open, mode, loadCatalog]);

  const tables = useMemo(() => mode === "data" ? [...new Set((catalogTables ?? []).map(workspaceTableName).filter(Boolean))].sort() : [], [mode, catalogTables]);
  const tableResults = useMemo(() => (mode === "tables" ? catalogTables ?? [] : []).map((table): TableResult => {
    const name = workspaceTableName(table);
    const resolution = tableProfile(table, catalogProfile);
    return {
      name,
      profile: resolution.profile,
      error: resolution.conflict || resolution.malformed ? profileMetadataError(name, resolution) : "",
      linksTo: [...new Set((table.depends_on ?? table.dependsOn ?? []).map((dependency) => typeof dependency === "string" ? dependency : dependency.table_name ?? dependency.tableName ?? "").filter(Boolean))],
    };
  }).filter((table) => table.name).sort((a, b) => a.name.localeCompare(b.name)), [mode, catalogTables, catalogProfile]);
  const tableMessage = tableError || catalogError || (!catalogProfile ? tr("msg-choose-a-workspace-first-home-workspace") : "");

  const typedTable = tableQuery.trim().toLocaleLowerCase();
  // The table named exactly as typed comes first, then names starting with it, then the rest that contain it.
  const tableRank = (name: string) => name === typedTable ? 0 : name.startsWith(typedTable) ? 1 : 2;
  const visibleTables = tableResults
    .filter((table) => table.name.toLocaleLowerCase().includes(typedTable))
    .sort((a, b) => tableRank(a.name.toLocaleLowerCase()) - tableRank(b.name.toLocaleLowerCase()));
  // Like the TUI's lists, a non-empty list always has a row selected, and that row is the one Enter opens.
  const tableCurrent = visibleTables.length > 0 ? Math.min(tableHighlight ?? 0, visibleTables.length - 1) : null;
  const selectedTable = tableCurrent === null ? null : visibleTables[tableCurrent];
  // Column names and types come with the profile's details, fetched once per profile.
  const selectedTableProfile = open && mode === "tables"
    ? recordSearchProfile(selectedTable?.profile ?? "", catalogProfile)
    : "";
  useEffect(() => {
    if (!open || mode !== "tables" || !selectedTable || selectedTable.error) return;
    const timer = setTimeout(() => prefetchTableOpen(session, selectedTable.profile, selectedTableProfile, selectedTable.name), 40);
    return () => clearTimeout(timer);
  }, [open, mode, selectedTable, selectedTableProfile, session]);
  const detailResource = useMemo(() => selectedTableProfile ? session?.profileDetails(selectedTableProfile) : undefined, [session, selectedTableProfile]);
  const details = useWorkspaceResource(detailResource);
  const [failedDetails, setFailedDetails] = useState<typeof detailResource>();
  const detailsLoading = !!detailResource && details === undefined && failedDetails !== detailResource;
  const selectedTableDetail = details?.tables?.find((table) => table.name === selectedTable?.name);
  useEffect(() => {
    if (!detailResource) return;
    let cancelled = false;
    void detailResource.fetch().catch(() => {
      // Without details the pane still shows what the catalog knows.
      if (!cancelled) setFailedDetails(detailResource);
    });
    return () => { cancelled = true; };
  }, [detailResource]);

  const selectedTableKey = selectedTableProfile && selectedTable ? JSON.stringify([selectedTableProfile, selectedTable.name]) : "";
  useEffect(() => {
    if (!selectedTableKey || selectedTableKey in tableSamples) return;
    const [sampleProfile, sampleTable] = JSON.parse(selectedTableKey) as [string, string];
    let cancelled = false;
    // A short wait, so moving quickly through the list does not fetch every table passed over.
    const id = setTimeout(() => {
      recordsApi.search(sampleProfile, sampleTable, "", [], TABLE_SAMPLE_ROWS, 0).then((res) => {
        if (!cancelled) setTableSamples((current) => ({ ...current, [selectedTableKey]: res.hits ?? [] }));
      }).catch(() => {
        if (!cancelled) setTableSamples((current) => ({ ...current, [selectedTableKey]: null }));
      });
    }, 75);
    return () => { cancelled = true; clearTimeout(id); };
  }, [selectedTableKey, tableSamples]);

  const sampleRows = selectedTableKey ? tableSamples[selectedTableKey] : undefined;
  const showPreviewLoading = useDeferredLoading(!!selectedTableKey && !selectedTableDetail && (sampleRows === undefined || detailsLoading));
  // Every column of the table; before its details arrive, the keys the rows carry.
  const sampleColumns = selectedTableDetail?.columns?.length
    ? selectedTableDetail.columns.filter((column) => !column.child_reference).map((column) => ({ name: column.name, fieldType: column.field_type ?? "text" }))
    : [...new Set((sampleRows ?? []).flatMap((hit) => Object.keys(hitContent(hit))))].map((name) => ({ name, fieldType: "text" }));
  // Rows come newest first and a row's position is its number in the table, so the newest one's position is the row count.
  const tableRowCount = sampleRows?.length ? Number(sampleRows[0].position) || null : sampleRows ? 0 : null;
  const linkedFrom = [...new Set((selectedTableDetail?.columns ?? []).flatMap((column) => column.child_reference ? [column.child_reference.table_name] : []))];

  // A linked table is one step away: picking it puts its name in the filter, which selects it.
  function showTable(name: string) {
    setTableQuery(name);
    setTableHighlight(null);
    tableInputRef.current?.focus();
  }

  function openRow(owner: string, table: string, id: string, destination: Destination, version?: RecordVersion) {
    if (destination === "current") return ws.openExactRecord(owner, table, id, version);
    const target = besideRecord(owner, table, id, version);
    if (!target || !canOpenBeside) return false;
    ws.openRecordBeside(target);
    return true;
  }

  function openSampleRow(table: TableResult, hit: SearchHit, destination: Destination = "current") {
    const assessment = assessSearchHit(hit);
    if (assessment.kind !== "current") return;
    if (openRow(table.profile, table.name, assessment.id, destination)) onRecordOpened("record");
    else setTableError(tr("msg-search-hit-has-no-openable-workspace-target"));
  }

  // Hover updates the preview without pulling a partially visible row under the pointer.
  const hoveredOption = useRef<string | null>(null);
  const activeIndex = mode === "tables" ? tableCurrent : current;
  const activeOption = open && activeIndex !== null ? `${resultsId}-${mode === "tables" ? "table" : "result"}-${activeIndex}` : null;
  useEffect(() => {
    if (activeOption && hoveredOption.current !== activeOption) {
      document.getElementById(activeOption)?.scrollIntoView({ block: "nearest" });
    }
    hoveredOption.current = null;
  }, [activeOption]);

  function changeMode(next: SearchMode) {
    if (next === mode) return;
    cancelDataRequests();
    setMode(next);
  }

  function openTable(table: TableResult, destination: Destination = "current") {
    if (!openRef.current || tableLoading) return;
    if (table.error) { setTableError(table.error); return; }
    if (destination === "beside" && canOpenBeside) {
      ws.openRecordBeside({ kind: "table", profile: table.profile, table: table.name });
      onRecordOpened("table");
    } else if (ws.openRecordBuffer(table.profile, table.name)) onRecordOpened("table");
    else setTableError(tr("msg-search-hit-has-no-openable-workspace-target"));
  }

  async function doSearch(action: SearchAction = "search") {
    if (!openRef.current || mode !== "data") return;
    const append = action === "more";
    const nextOffset = append ? resultsRef.current.length : 0;
    const submitted = action === "search" ? nextSearch : submittedSearch;
    cancelDataRequests();
    if (!submitted) return;
    const requestId = searchSequence.current;
    setLoading(true);
    setError("");
    try {
      const tableName = submitted.table === "__all__" ? null : submitted.table;
      const res = await recordsApi.search(submitted.profile, tableName, submitted.query, submitted.fields, PAGE_SIZE, nextOffset);
      if (requestId !== searchSequence.current || !openRef.current) return;
      const hits = res.hits ?? [];
      // Tantivy search is same engine as picker — row_display_values is the label
      const mapped: SearchResult[] = hits.map((h, index) => {
        const label = hitDisplayValues(h).join(" · ");
        return {
          key: `${requestId}:${nextOffset + index}`,
          table_name: hitText(h.table_name ?? h.tableName, tableName ?? ""),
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
        movedByKey.current = false;
      }
      setSubmittedSearch(submitted);
      const total = res.total_hits ?? res.totalHits;
      setHasMore(hits.length === PAGE_SIZE && (typeof total !== "number" || nextOffset + hits.length < total));
      setTotalHint(typeof total === "number" ? tr("search-total-hits", { count: total }) : "");
    } catch (cause) {
      if (requestId !== searchSequence.current || !openRef.current) return;
      // The rows of an earlier search must not become choosable again.
      if (action === "search") {
        clearDataResults();
        setSubmittedSearch(submitted);
      }
      setError(translateError(cause));
    } finally {
      if (requestId === searchSequence.current) setLoading(false);
    }
  }

  // The list follows the query as it is typed, like the TUI's picker.
  useEffect(() => {
    if (!open || mode !== "data") return;
    movedByKey.current = false;
    if (!searchable) { clearDataResults(); return; }
    cancelDataRequests();
    setError("");
    // A query handed over with the panel is searched at once; typing waits for a pause.
    const delay = (q.trim() && q === pick?.initialQuery) || !(q.trim() || fields.length > 0) ? 0 : 250;
    searchTimer.current = window.setTimeout(() => void doSearch(), delay);
    return () => window.clearTimeout(searchTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, q, tableFilter, profile, searchProfile, activeFilter, narrowTable]);

  async function openNavigationNumber(navigationNumber: string, destination: Destination = "current") {
    cancelDataRequests();
    if (!profile) { setError(tr("msg-choose-a-workspace-first-home-workspace")); return; }
    if (tableFilter === "__all__") { setError(tr("msg-choose-a-table-before-opening-number-positions-and-ids-")); return; }
    const requestId = searchSequence.current;
    setError("");
    try {
      const owner = ownerProfile(tableFilter);
      const response = await recordsApi.resolveRecordNavigationNumber(owner, tableFilter, navigationNumber);
      if (requestId !== searchSequence.current || !openRef.current) return;
      const id = recordIdFromResponse(response);
      if (!id) throw new Error(tr("dynamic-no-record-resolves-from-navigationnumber-with-the-confi", { navigationNumber }));
      if (!openRow(owner, tableFilter, id, destination)) throw new Error(tr("msg-the-resolved-record-could-not-be-opened"));
      onRecordOpened("record");
    } catch (cause) {
      if (requestId === searchSequence.current && openRef.current) setError(translateError(cause));
    }
  }

  function loadMoreNear(index: number) {
    if (hasMore && !loading && !waiting && index >= results.length - 10) void doSearch("more");
  }

  async function openResult(result: SearchResult, destination: Destination | "visit" = "current") {
    if (!openRef.current || validatingKey === result.key) return;
    const validationId = ++validationSequence.current;
    setValidatingKey(null);
    setError("");
    if (result.stale || result.assessment.kind === "stale") {
      void doSearch("retry");
      return;
    }
    if (pick && destination !== "visit" && result.assessment.kind === "saved_version") {
      setError(tr("msg-saved-versions-cannot-be-linked-as-current-records"));
      return;
    }
    setValidatingKey(result.key);
    try {
      const owner = ownerProfile(result.table_name, result.raw);
      if (!owner || !result.table_name) throw new Error(tr("msg-search-hit-has-no-openable-workspace-target"));
      if (result.assessment.kind === "current") {
        const response = await recordsApi.getRecord(owner, result.table_name, result.assessment.id);
        if (validationId !== validationSequence.current || !openRef.current) return;
        if (!responseMatchesSearchHit(response, result.assessment.id)) throw new Error(tr("msg-search-hit-no-longer-matches-the-current-row"));
      }
      if (!resultsRef.current.some((item) => item.key === result.key)) return;
      const version = result.assessment.kind === "saved_version" ? result.assessment.version : undefined;
      if (destination === "visit") return pick?.onVisit?.(result.assessment.id, version);
      if (pick) {
        pick.onChoose(result.assessment.id, hitDisplayValues(result.raw));
        return;
      }
      if (!openRow(owner, result.table_name, result.assessment.id, destination, version)) throw new Error(tr("msg-search-hit-has-no-openable-workspace-target"));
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

  // Choosing a link has no record to jump to, so `:number` is searched as typed there.
  const navigationNumber = mode === "data" && !picking ? directRecordNumber(q) : null;

  function openSelectionBeside() {
    if (!canOpenBeside) return;
    if (mode === "tables") {
      if (selectedTable) openTable(selectedTable, "beside");
    } else if (navigationNumber) void openNavigationNumber(navigationNumber, "beside");
    else if (!waiting && current !== null && selectedResult) void openResult(selectedResult, "beside");
  }

  function handleBesideKey(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!canOpenBeside || !isBesideKey(event)) return false;
    event.preventDefault();
    if (!event.repeat) openSelectionBeside();
    return true;
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    const action = listAction(event, "picker");
    if (event.nativeEvent.isComposing || event.keyCode === 229 || handleBesideKey(event)) return;
    // Like Helix's picker, Tab and S-Tab move through the results like C-n and C-p.
    if (action === "move_next" || action === "move_previous" || action === "command_autocomplete" || action === "command_autocomplete_previous") {
      if (results.length === 0) return;
      event.preventDefault();
      if (waiting) return;
      const next = nextPickerIndex(current, results.length, action === "move_next" || action === "command_autocomplete" ? 1 : -1);
      movedByKey.current = true;
      setHighlightedIndex(next);
      if (next !== null) loadMoreNear(next);
    } else if (action === "select") {
      event.preventDefault();
      // Holding Enter must not choose a row that has only just appeared.
      if (event.repeat) return;
      // The touch keyboard's Search key puts the keyboard away to show the list; it chooses only a row moved to.
      if (pick?.touch && !movedByKey.current) {
        event.currentTarget.blur();
        return;
      }
      if (navigationNumber) void openNavigationNumber(navigationNumber);
      // Skips the typing pause. A search already sent is left to finish.
      else if (waiting) {
        if (loading) return;
        window.clearTimeout(searchTimer.current);
        void doSearch();
      } else if (current !== null && results[current]) void openResult(results[current]);
    } else if (pick && action === "exit") {
      event.preventDefault();
      pick.onCancel();
    }
  }

  function handleTableKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    const action = listAction(event, "picker");
    if (event.nativeEvent.isComposing || event.keyCode === 229 || tableLoading || handleBesideKey(event)) return;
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

  // On phones the preview pane is hidden, so a result shows its first display value as a title and
  // the other display values, plus a few more filled columns, on a second line.
  function phoneResultCard(result: SearchResult, fallback: string) {
    const table = result.table_name;
    const parts = recordFormatting.labelParts(result.raw, table).filter(Boolean);
    const content = resultContents.get(result.key) ?? {};
    const shown = new Set(recordFormatting.displayColumns(result.raw, table));
    const schema = recordFormatting.columns(table);
    const extra = (schema.length ? schema.filter((column) => column in content) : Object.keys(content).sort())
      .filter((column) => column !== "id" && !shown.has(column) && content[column])
      .map((column) => recordFormatting.field(table, column, content[column]))
      .filter(Boolean)
      .slice(0, PHONE_SNIPPET_FIELDS);
    return { title: parts[0] ?? fallback, detail: [...parts.slice(1), ...extra].join(" · ") };
  }

  // A table's newest row on phones: its first filled column as a title, the next few under it.
  function phoneSampleRow(hit: SearchHit) {
    const content = hitContent(hit);
    const values = sampleColumns.map((column) => formatFieldValue(content[column.name] ?? "", column.fieldType)).filter(Boolean);
    return { title: values[0] ?? `#${String(hit.id)}`, detail: values.slice(1, 4).join(" · ") };
  }

  return (
    <div className="space-y-4 max-md:flex max-md:min-h-0 max-md:flex-1 max-md:flex-col" data-record-search>
      {pick ? (
        // Says what is being chosen, where Space P shows its Tables and Data toggle.
        <div className="flex min-w-0 items-center gap-2 rounded-md border bg-accent/40 px-2 py-1.5 text-sm">
          <Badge>{tr("record-pick-choose")}</Badge>
          <span className="min-w-0 truncate font-medium" title={`${pick.field} → ${pick.table}`}>{pick.field} → {pick.table}</span>
        </div>
      ) : (
        <div role="group" className="inline-flex rounded-md border bg-muted p-0.5 max-md:self-start" aria-label={tr("record-search-mode-label")}>
          <Button type="button" size="sm" variant={mode === "tables" ? "default" : "ghost"} aria-pressed={mode === "tables"} className="[@media(pointer:coarse)]:min-h-11" onClick={() => changeMode("tables")}>
            <Table2 />
            {tr("record-search-tables")}
          </Button>
          <Button type="button" size="sm" variant={mode === "data" ? "default" : "ghost"} aria-pressed={mode === "data"} className="[@media(pointer:coarse)]:min-h-11" onClick={() => changeMode("data")}>
            <Search />
            {tr("record-search-data")}
          </Button>
        </div>
      )}
      {canOpenBeside && (
        <Button
          type="button" size="sm" variant="outline" className="ml-3 max-md:hidden"
          aria-keyshortcuts="Alt+Enter"
          disabled={mode === "tables" ? tableLoading || !selectedTable || !!selectedTable.error
            : navigationNumber ? tableFilter === "__all__" : waiting || !selectedResult || !!validatingKey
              || selectedResult.stale || selectedResult.assessment.kind === "stale"}
          onClick={openSelectionBeside}
        >
          <Columns2 />{tr("record-pane-open-beside")} <kbd className="ml-1 text-xs text-muted-foreground">Alt+Enter</kbd>
        </Button>
      )}
      {mode === "tables" ? (
        <div className="space-y-2 max-md:flex max-md:min-h-0 max-md:flex-1 max-md:flex-col">
          {tableMap}
          <div className="relative min-w-0">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground max-md:top-1/2 max-md:-translate-y-1/2" />
            <Input
              ref={tableInputRef}
              value={tableQuery}
              onChange={(event) => { setTableQuery(event.target.value); setTableHighlight(null); }}
              onKeyDown={handleTableKeyDown}
              placeholder={tr("gui-filter-tables")}
              aria-label={tr("record-search-tables")}
              className="pl-9 max-md:h-11 max-md:text-[max(1rem,16px)]"
              autoComplete="off"
              enterKeyHint="go"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={!tableLoading && visibleTables.length > 0}
              aria-controls={`${resultsId}-tables`}
              aria-activedescendant={tableCurrent === null ? undefined : `${resultsId}-table-${tableCurrent}`}
            />
          </div>
          {tableMessage && (
            <p className="flex flex-wrap items-center gap-2 whitespace-pre-wrap text-xs text-destructive-text [overflow-wrap:anywhere]" role="alert">
              {tableMessage}
              <RefreshButton loading={tableLoading} disabled={tableLoading || !catalog}
                onRefresh={() => { setTableError(""); return loadCatalog(true); }} />
            </p>
          )}
          <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] max-md:flex max-md:min-h-0 max-md:flex-1 max-md:flex-col">
            <div
              id={`${resultsId}-tables`}
              role="listbox"
              aria-label={tr("record-search-tables")}
              aria-busy={tableLoading}
              className="max-h-[min(60dvh,560px)] overflow-y-auto overscroll-contain rounded-md border max-md:max-h-none max-md:min-h-0 max-md:flex-1"
            >
              {!tableLoading && visibleTables.map((table, index) => (
                <div key={JSON.stringify([table.profile, table.name])}
                  className={`grid grid-cols-[minmax(0,1fr)_auto] items-center pr-1 ${tableCurrent === index ? "bg-accent text-accent-foreground" : ""}`}
                  onMouseEnter={() => {
                    hoveredOption.current = `${resultsId}-table-${index}`;
                    setTableHighlight(index);
                  }}>
                  <div
                    id={`${resultsId}-table-${index}`}
                    role="option"
                    aria-selected={tableCurrent === index}
                    onClick={(event) => openTable(table, event.altKey && canOpenBeside ? "beside" : "current")}
                    className="flex min-w-0 cursor-pointer items-baseline gap-3 px-3 py-1.5 text-sm max-md:min-h-12 max-md:flex-col max-md:items-stretch max-md:justify-center max-md:gap-0.5 max-md:py-2.5 max-md:active:bg-accent"
                  >
                    <span className="min-w-0 flex-1 truncate max-md:flex-none max-md:whitespace-normal max-md:font-medium max-md:[overflow-wrap:anywhere]" title={table.name}>{table.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground max-md:hidden">{table.profile}</span>
                    <span className="line-clamp-2 text-xs text-muted-foreground [overflow-wrap:anywhere] md:hidden">
                      {[
                        table.profile,
                        table.linksTo.length ? `${tr("record-search-links-to")}: ${table.linksTo.join(", ")}` : "",
                      ].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                  {!table.error && <TableMapAction profile={table.profile} table={table.name} onOpen={openTableMap} />}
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
                {(selectedTableDetail || (sampleRows && !detailsLoading)) && (
                  // The table's columns as the header and its newest rows under them, so its shape and contents read at once.
                  <div className="record-search-results min-w-0 overflow-x-auto text-sm">
                    <table className="w-full">
                      <thead>
                        <tr>
                          {sampleColumns.map((column) => (
                            <th key={column.name} className="whitespace-nowrap pb-1 pr-4 text-left font-normal text-muted-foreground">{column.name}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {sampleRows?.map((hit, index) => {
                          const content = hitContent(hit);
                          return (
                            <tr key={`${String(hit.id)}:${index}`} className="cursor-pointer border-t hover:bg-accent hover:text-accent-foreground" onClick={(event) => openSampleRow(selectedTable, hit, event.altKey && canOpenBeside ? "beside" : "current")}>
                              {sampleColumns.map((column) => {
                                const value = formatFieldValue(content[column.name] ?? "", column.fieldType);
                                return <td key={column.name} className="max-w-[16rem] truncate whitespace-nowrap py-0.5 pr-4" title={value}>{value}</td>;
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {sampleRows?.length === 0 && <p className="pt-1 text-muted-foreground">{tr("gui-no-rows-in-this-table")}</p>}
                  </div>
                )}
                {showPreviewLoading && <p className="text-muted-foreground">{tr("common-loading")}</p>}
              </div>
            )}
            {/* Phones have no preview pane: the selected table's newest rows fold under the list instead. */}
            {!tableLoading && selectedTable && selectedTableKey && (sampleRows?.length ? (
              <details key={selectedTableKey} className="group shrink-0 rounded-md border text-sm md:hidden">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 active:bg-accent [&::-webkit-details-marker]:hidden">
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
                  <span className="min-w-0 flex-1 truncate">{tr("record-search-newest-rows")} · {selectedTable.name}</span>
                  {tableRowCount !== null && <span className="shrink-0 text-xs text-muted-foreground">{tr("record-search-rows")}: {tableRowCount}</span>}
                </summary>
                <div className="record-search-results max-h-[min(40dvh,18rem)] overflow-y-auto overscroll-contain border-t text-sm">
                  {sampleRows.map((hit, index) => {
                    const row = phoneSampleRow(hit);
                    return (
                      <button
                        key={`${String(hit.id)}:${index}`}
                        type="button"
                        className="flex min-h-12 w-full min-w-0 flex-col justify-center gap-0.5 border-b px-3 py-2.5 text-left last:border-b-0 active:bg-accent"
                        onClick={() => openSampleRow(selectedTable, hit)}
                      >
                        <span className="w-full truncate font-medium">{row.title}</span>
                        {row.detail && <span className="line-clamp-2 w-full text-xs text-muted-foreground [overflow-wrap:anywhere]">{row.detail}</span>}
                      </button>
                    );
                  })}
                </div>
              </details>
            ) : (
              <div className="shrink-0 rounded-md border text-sm md:hidden" aria-busy={sampleRows === undefined}>
                <div className="flex min-h-11 items-center gap-2 px-3">
                  <span className="min-w-0 flex-1 truncate pl-6">{tr("record-search-newest-rows")} · {selectedTable.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {sampleRows === null ? tr("ui-unavailable") : `${tr("record-search-rows")}: ${tableRowCount ?? "…"}`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-2 max-md:flex max-md:min-h-0 max-md:flex-1 max-md:flex-col">
          <div className="flex min-w-0 items-center gap-2 max-md:flex-wrap">
            <div className="relative min-w-0 flex-1 max-md:basis-full">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground max-md:top-1/2 max-md:-translate-y-1/2" />
              <Input
                ref={inputRef}
                aria-label={tr("nav-search")}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={pick ? tr("gui-search-related-records") : tr("gui-search-e-g-acme-status-active-or-6")}
                onKeyDown={handleSearchKeyDown}
                className={`pl-9 max-md:h-11 max-md:text-[max(1rem,16px)] ${q ? "max-md:pr-11" : ""}`}
                autoComplete="off"
                enterKeyHint="search"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={results.length > 0}
                aria-controls={`${resultsId}-results`}
                aria-activedescendant={current === null ? undefined : `${resultsId}-result-${current}`}
                aria-describedby={`${resultsId}-selection-status`}
              />
              {q && (
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-md text-muted-foreground active:bg-accent md:hidden"
                  aria-label={tr("record-columns-clear-search")}
                  title={tr("record-columns-clear-search")}
                  // Keeps the input focused, so the keyboard stays up.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => { setQ(""); inputRef.current?.focus(); }}
                >
                  <X className="size-4" />
                </button>
              )}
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
              {/* The strip above already names the locked table. */}
              <SelectTrigger className={`w-auto max-w-[40%] max-md:min-w-0 max-md:max-w-none max-md:flex-1 [@media(pointer:coarse)]:min-h-11 ${picking ? "hidden" : ""}`} aria-label={tr("record-search-scope")} disabled={catalogLoading}>
                <SelectValue placeholder={tr("grants-label-all-tables")} />
              </SelectTrigger>
              <SelectContent data-record-search>
                <SelectItem value="__all__">{tr("grants-label-all-tables")}</SelectItem>
                {[...new Set([...(tableFilter === "__all__" ? [] : [tableFilter]), ...tables])].map((t) => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!picking && results.length > 0 && submittedSearch && (submittedSearch.query || submittedSearch.fields.length > 0) && submittedSearch.table === narrowTable ? (
              <Button type="button" size="sm" variant="ghost" className="[@media(pointer:coarse)]:min-h-11" disabled={waiting} onClick={() => onNarrow({ query: submittedSearch.query, fields: submittedSearch.fields })}>
                {tr("record-search-show-only")}
              </Button>
            ) : !picking && tableFilter === narrowTable && (
              <span aria-hidden="true" className={buttonVariants({ size: "sm", variant: "ghost", className: "invisible [@media(pointer:coarse)]:min-h-11" })}>
                {tr("record-search-show-only")}
              </span>
            )}
          </div>
          {scopedFilter && (
            <div className="flex flex-wrap gap-1">
              {scopedFilter.query && <Badge variant="secondary">{scopedFilter.query}</Badge>}
              {fields.map((field, index) => (
                <Badge key={index} variant="secondary" className="max-w-full">
                  <span className="truncate">{field.kind === "child" ? field.table : field.column}: {field.display ?? field.value}</span>
                </Badge>
              ))}
            </div>
          )}
          {!profile && <p className="text-xs text-warning-text">{tr("gui-choose-a-workspace-on-home-first")}</p>}
          {error && <p className="whitespace-pre-wrap text-xs text-destructive-text [overflow-wrap:anywhere]" role="alert">{error}</p>}
          {catalogError && (
            <p className="flex flex-wrap items-center gap-2 text-xs text-destructive-text" role="alert">
              {catalogError}
              <RefreshButton loading={catalogLoading} onRefresh={() => loadCatalog(true)} />
            </p>
          )}
          {navigationNumber && (
            // Phones have no Enter key hint for `:number`, so opening it is a row of its own.
            <button
              type="button"
              className="flex min-h-12 w-full shrink-0 items-center gap-2 rounded-md border px-3 py-2.5 text-left text-sm font-medium active:bg-accent md:hidden"
              onClick={() => void openNavigationNumber(navigationNumber)}
            >
              <ArrowRight className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{tr("record-search-open-number", { number: navigationNumber })}</span>
              {tableFilter !== "__all__" && <span className="shrink-0 font-mono text-xs text-muted-foreground">{tableFilter}</span>}
            </button>
          )}
          <div className="record-search-results grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] max-md:flex max-md:min-h-0 max-md:flex-1 max-md:flex-col">
            <div
              id={`${resultsId}-results`}
              role="listbox"
              aria-label={tr("gui-search-results")}
              aria-busy={loading || waiting}
              className="max-h-[min(60dvh,560px)] overflow-y-auto overscroll-contain rounded-md border max-md:max-h-none max-md:min-h-0 max-md:flex-1"
              onScroll={(event) => {
                const list = event.currentTarget;
                if (list.scrollTop + list.clientHeight >= list.scrollHeight - 80) loadMoreNear(results.length);
              }}
            >
              {results.map((r, index) => {
                const label = recordFormatting.label(r.raw, r.label, r.table_name);
                const stale = r.stale || r.assessment.kind === "stale";
                const card = phoneResultCard(r, label);
                // A link points at the current row, so a saved version is shown but cannot be chosen.
                const savedVersion = picking && r.assessment.kind === "saved_version";
                const unavailable = waiting || savedVersion;
                const status = validatingKey === r.key
                  ? <span className="shrink-0 text-xs text-muted-foreground">{tr("msg-checking")}</span>
                  : (stale || r.assessment.kind === "saved_version") && (
                    <Badge variant={stale ? "destructive" : "secondary"} className="shrink-0 text-xs">
                      {r.stale ? tr("msg-stale-unavailable") : r.assessment.label}
                    </Badge>
                  );
                const option = (
                  <div
                    key={r.key}
                    id={`${resultsId}-result-${index}`}
                    role="option"
                    aria-selected={current === index}
                    aria-disabled={unavailable || undefined}
                    title={savedVersion ? tr("msg-saved-versions-cannot-be-linked-as-current-records") : undefined}
                    onMouseEnter={(event) => {
                      if (!waiting) hoveredOption.current = event.currentTarget.id;
                      setHighlightedIndex(index);
                    }}
                    onClick={(event) => { if (!unavailable) void openResult(r, event.altKey && canOpenBeside ? "beside" : "current"); }}
                    className={`flex min-w-0 ${unavailable ? "cursor-not-allowed opacity-60" : "cursor-pointer"} items-baseline gap-3 px-3 py-1.5 text-sm max-md:min-h-12 max-md:items-center max-md:border-b max-md:py-2.5 max-md:last:border-b-0 max-md:active:bg-accent ${current === index ? "bg-accent text-accent-foreground" : ""}`}
                  >
                    <div className="contents max-md:hidden">
                      <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
                      {tableFilter === "__all__" && <span className="shrink-0 font-mono text-xs text-muted-foreground">{r.table_name}</span>}
                      {status}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:hidden">
                      <div className="flex min-w-0 items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate font-medium">{card.title}</span>
                        {tableFilter === "__all__"
                          ? <span className="max-w-[40%] shrink-0 truncate rounded bg-muted px-1.5 font-mono text-xs text-muted-foreground">{r.table_name}</span>
                          : r.assessment.id && <span className="shrink-0 font-mono text-xs text-muted-foreground">#{r.assessment.id}</span>}
                        {status}
                      </div>
                      {card.detail && <span className="line-clamp-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">{card.detail}</span>}
                    </div>
                  </div>
                );
                if (!pick?.onVisit) return option;
                const visitLabel = tr("record-pick-open", { record: label });
                return <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center pr-1">
                  {option}
                  <Button type="button" size="icon-sm" variant="ghost" title={visitLabel} aria-label={visitLabel}
                    disabled={waiting || stale || validatingKey === r.key} onClick={() => void openResult(r, "visit")}>
                    <ExternalLink aria-hidden />
                  </Button>
                </div>;
              })}
              {/* A failed search shows its error above, not an empty answer. */}
              {results.length === 0 && !(error && submittedSearch) && (
                <p className="px-3 py-2 text-sm text-muted-foreground" role="status">
                  {loading || waiting ? tr("msg-searching") : !q.trim() && tableFilter === "__all__" ? tr("msg-enter-a-search-query") : navigationNumber ? tr("record-search-data-hint") : tr("msg-no-results")}
                </p>
              )}
            </div>
            {selectedResult && (
              <dl className={`hidden max-h-[min(60dvh,560px)] grid-cols-[auto_minmax(0,1fr)] content-start gap-x-3 gap-y-1 overflow-y-auto rounded-md border p-3 text-sm md:grid ${waiting ? "opacity-60" : ""}`}>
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
            {(loading || waiting) && results.length > 0 ? tr("msg-searching") : totalHint}
          </p>
        </div>
      )}
    </div>
  );
});
