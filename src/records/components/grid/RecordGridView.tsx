import { readFieldStates, stateLabel, visibleIssue, type FieldStates } from "@/records/lib/calculationStates";
import { readRowRevision, type RowRevision } from "@/records/lib/rowRevision";
import { reviewRecordChanges, saveReviewedUpdate, type ReviewedWrite } from "@/records/components/RecordChangeReview";
import { AccountNumber } from "@/modules/accounting/components/AccountNumber";
import { getDateOrder, subscribeDateOrder, formatFieldValue, parseTemporal, temporalInputType } from "@/shared/temporal/temporal";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AgGridReact, type CustomInnerHeaderProps } from "ag-grid-react";
import {
  AllCommunityModule,
  ModuleRegistry,
  themeQuartz,
  type CellValueChangedEvent,
  type CellFocusedEvent,
  type ColDef,
  type ColumnVisibleEvent,
  type RowClickedEvent,
  type SuppressKeyboardEventParams,
} from "ag-grid-community";
import { AlertCircle, ExternalLink, LayoutList, Plus, Search, SlidersHorizontal, Table2, X } from "lucide-react";

import { linkDisplayValue } from "@/records/lib/linkSuggestions";
import { recordResolvedLinks } from "@/records/lib/linkVersions";
import { saveOperation, type SaveOperation } from "@/records/lib/saveOperation";
import { recordsApi } from "@/records/api";
import type { ColumnInfo } from "@/tables/api";
import { translate as tr, translateError } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { buildRecordFieldDefinitions } from "@/records/lib/recordFields";
import { CurrencySourceNotice } from "@/modules/exchange_rates/components/CurrencySourceNotice";
import { currencySourcesOf, layOutMoneyFields, type CurrencySource } from "@/records/lib/moneyLayout";
import { parseRecordCommandError } from "@/records/lib/recordCommandError";
import { useCurrencyCodes } from "@/modules/exchange_rates/useCurrencyCodes";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import type { SavedRecords } from "@/modules/exchange_rates/waiting";
import { exchangeRatesApi } from "@/modules/exchange_rates/api";
import { rateDates, manualDateBasis, laterRateDate, CompanionRole, hasMoneyConversion, conversionInputLocked, clearRateModeInputs, isRateSelector, rateModeValues, rateModeLabelKey } from "@/modules/exchange_rates/currencyConversion";
import { RecordConversionDialog } from "@/modules/exchange_rates/components/RecordConversionDialog";
import { allowedFieldValues } from "@/records/lib/fieldChoices";
import { catalogReferenceChoices } from "@/modules/pricing/lib/catalogReferences";
import { usePricingCatalog } from "@/modules/pricing/hooks/usePricingCatalog";
import { RefreshButton, RefreshIcon } from "@/shared/layout/RefreshButton";
import { fetchTableMetadata } from "@/records/lib/recordPrefetch";
import { clearDependentScriptFields, type FormTableScript } from "@/records/lib/scripts";
import { scriptApplies, applyScriptUpdates, ComputedScriptRunner, acceptsOverride, effectiveLinkValues, hasManualValue, initializeValueOverrides, markManualValue, overrideModeChanged, pendingValueModes, resetValueOverride, scriptPreviewInput, overrideWriteData, type ValueOverrideState } from "@/records/lib/computedScripts";
import { ModeChanges } from "../LedgerChanges";
import { recordScriptPreviewBridge } from "@/records/lib/useComputedScripts";
import { diagnosticsFor, semanticKindFor } from "@/records/lib/semantics";
import { ensureRustChecks } from "@/records/lib/fieldChecks";
import { confirmDatesOutsidePeriod, type DateToSave } from "@/records/components/confirmDatesOutsidePeriod";
import { runRecordInteractions } from "@/records/components/runRecordInteractions";
import { hasInteractionRules, type TableInteractionRule } from "@/interactions/types";
import type { MoneyCurrency } from "@/records/lib/interactionColumns";
import { accountingTables } from "@/modules/accounting/lib/accountingWorkspace";
import { isCanonicalDate } from "@/shared/temporal/temporalCalendar";
import type { FieldDefinition } from "@/records/lib/state";
import { fieldSummaryInfo, fieldTagInfo, type FieldTagInfo } from "@/records/lib/fieldInfo";
import { FieldSummary } from "@/records/components/FieldSummary";
import { FieldOriginIcon } from "@/records/components/FieldOriginIcon";
import { FieldDetailsPopover } from "@/records/components/FieldInspectorCard";
import { RecordColumnsMenu } from "@/records/components/RecordColumnsMenu";
import { RecordCardList, RecordSortSheet, type RecordCardItem, type RecordCardSort } from "@/records/components/grid/RecordCardList";
import {
  buildFormValidationSet,
  validateFieldValue,
  validateFormBeforeSave,
  type FieldValidation,
} from "@/records/lib/validation";
import { confirmUnsavedChanges, registerRecordBufferDiscardHandler } from "@/shared/utils/unsaved";
import { useAuth } from "@/auth/store";
import { useWorkspace } from "@/workspace/store";
import { sameRow, type RowKey } from "@/records/lib/rowKey";
import type { KeptEdits } from "@/records/buffers";
import { actionIn, claimsKey, registerActions } from "@/shared/keybindings/keybindings";
import { gridCanRefresh } from "@/records/lib/recordRefresh";
import {
  gridColumnsStorageKey,
  readGridColumnsPreference,
  resolveHiddenColumns,
  setGridColumnsEnabled,
  setGridColumnsOnly,
  setGridColumnsVisible,
  subscribeGridColumnsPreference,
  summarizeSavedGridColumns,
  toggleGridColumn,
  writeGridColumnsPreference,
} from "@/records/lib/gridColumns";

ModuleRegistry.registerModules([AllCommunityModule]);

const USER_COLUMN_VISIBLE_SOURCES = new Set<string>([
  "uiColumnDragged",
  "columnMenu",
  "contextMenu",
  "toolPanelUi",
  "toolPanelDragAndDrop",
]);

type GridRow = Record<string, string> & {
  __key: string;
  __id: string;
  __rowRevision: RowRevision;
  __new: string;
};

/** What the form already loaded for this table, so opening the grid fetches only rows. */
export type RecordGridMetadata = {
  profile: string;
  table: string;
  structure: any;
  details: any;
  scripts: FormTableScript[];
  rawValidations: FieldValidation[];
  columnInfo: ColumnInfo[];
  interactions: TableInteractionRule[];
  moneyCurrencies: Record<string, MoneyCurrency>;
};

type Props = {
  profile: string;
  table: string;
  openedRecordId: string;
  onDirtyChange: (dirty: boolean) => void;
  onSaveStateChange: (saving: boolean, error: string) => void;
  onSaved: (responses: readonly SavedRecords[]) => void;
  onOpenForm: (recordId: string) => void;
  onSelectedRecordChange: (recordId: string) => void;
  /** The row being edited, which the form takes over. */
  onHeldRowChange: (row: RowKey | null) => void;
  /** Rows whose edits wait in their own tab; the grid leaves them alone. */
  kept: readonly KeptEdits[];
  canInsert: boolean;
  canUpdate: boolean;
  checkingAccess?: boolean;
  bufferKey: string;
  isActive: boolean;
  initialMetadata?: RecordGridMetadata;
  /** Phones get the columns menu as a bottom sheet, and the rows as cards unless the table is chosen. */
  isPhone?: boolean;
  /** Opens a new record in the form; the card list's New button. */
  onNewRecord?: () => void;
};

const GRID_LIMIT = 2000;
/** Cards rendered per batch on phones; Load more adds the next batch. */
const CARD_BATCH = 50;
const PHONE_GRID_STYLE = { position: "absolute", inset: 0 } as const;
/** Values shown on a card under its title. */
const CARD_FIELDS = 4;
const cardCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const PLAIN_NUMBER = /^[-+]?\d+(?:\.\d+)?$/;

/** Orders two stored values: numbers by size, canonical dates as written, text by collation; empty last. */
function compareCanonical(a: string, b: string, dataType: string): number {
  if (a === b) return 0;
  if (a === "") return 1;
  if (b === "") return -1;
  if (temporalInputType(dataType)) return a < b ? -1 : 1;
  if (PLAIN_NUMBER.test(a.trim()) && PLAIN_NUMBER.test(b.trim())) return Number(a) - Number(b) || cardCollator.compare(a, b);
  return cardCollator.compare(a, b);
}

const lightGridTheme = themeQuartz.withParams({
  accentColor: "var(--ring)",
  backgroundColor: "var(--background)",
  borderColor: "var(--border)",
  browserColorScheme: "light",
  cellHorizontalPadding: 12,
  fontFamily: "var(--app-font-family, Inter, system-ui, sans-serif)",
  fontSize: "1rem",
  foregroundColor: "var(--foreground)",
  headerBackgroundColor: "var(--muted)",
  headerFontSize: "1rem",
  headerCellHoverBackgroundColor: "var(--muted)",
  headerTextColor: "var(--foreground)",
  oddRowBackgroundColor: "var(--background)",
  rowBorder: { color: "var(--border)" },
  rangeSelectionBorderColor: "var(--ring)",
  rowHoverColor: "transparent",
  selectedRowBackgroundColor: "var(--selection)",
  wrapperBorderRadius: 0,
});

const darkGridTheme = themeQuartz.withParams({
  accentColor: "var(--ring)",
  backgroundColor: "var(--background)",
  borderColor: "var(--border)",
  browserColorScheme: "dark",
  cellHorizontalPadding: 12,
  fontFamily: "var(--app-font-family, Inter, system-ui, sans-serif)",
  fontSize: "1rem",
  foregroundColor: "var(--foreground)",
  headerBackgroundColor: "var(--muted)",
  headerFontSize: "1rem",
  headerCellHoverBackgroundColor: "var(--muted)",
  headerTextColor: "var(--foreground)",
  oddRowBackgroundColor: "var(--background)",
  rowBorder: { color: "var(--border)" },
  rangeSelectionBorderColor: "var(--ring)",
  rowHoverColor: "transparent",
  selectedRowBackgroundColor: "var(--selection)",
  wrapperBorderRadius: 0,
});

function recordDataFromHit(hit: any): Record<string, unknown> {
  const raw = hit?.content_json ?? hit?.contentJson ?? hit?.data ?? {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed?.data && typeof parsed.data === "object" ? parsed.data : parsed;
    } catch {
      return {};
    }
  }
  return raw?.data && typeof raw.data === "object" ? raw.data : raw;
}

/** Column name with its origin icon; the grid keeps its own sort and menu around it. */
function RecordGridHeaderLabel({ displayName, tag }: CustomInnerHeaderProps & { tag?: FieldTagInfo | null }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="min-w-0 truncate">{displayName}</span>
      {tag && <FieldOriginIcon tag={tag} />}
    </span>
  );
}

/** Where a row keeps what its link column's row is called, beside the id it stores. */
function linkLabelKey(dataKey: string) {
  return `__link_label_${dataKey}`;
}

function rowFromHit(hit: any, fields: readonly FieldDefinition[]): GridRow {
  const data = recordDataFromHit(hit);
  const linkedRows: Record<string, { row_display_values?: string[] }> = hit?.linked_rows ?? {};
  const id = String(hit?.id ?? data.id ?? "");
  const row: GridRow = {
    __key: id || `new-${Date.now()}`,
    __id: id,
    __rowRevision: readRowRevision(data.row_revision ?? data.rowRevision ?? hit?.row_revision ?? hit?.rowRevision ?? "0"),
    __new: "false",
  };
  const states = readFieldStates(hit);
  row.__fieldStates = JSON.stringify(states);
  for (const field of fields) {
    row[field.dataKey] = visibleIssue(states, field.dataKey, false) || data[field.dataKey] == null ? "" : String(data[field.dataKey]);
    const label = field.isLink ? linkDisplayValue(linkedRows[field.dataKey]?.row_display_values ?? []) : "";
    if (label) row[linkLabelKey(field.dataKey)] = label;
  }
  return row;
}

function gridStates(row: GridRow): FieldStates {
  return row.__fieldStates ? JSON.parse(row.__fieldStates) : {};
}

function gridIssue(row: GridRow | undefined, column: string) {
  if (!row?.__fieldStates || row.__fieldStates === "{}") return undefined;
  const issue = visibleIssue(gridStates(row), column, hasManualValue(gridValueOverrides(row)[column]));
  return issue && stateLabel(issue, tr);
}

function gridValueOverrides(row: GridRow): ValueOverrideState {
  return row.__valueOverrides ? JSON.parse(row.__valueOverrides) : {};
}

function rowKeyOf(row: GridRow): RowKey {
  return row.__new === "true" ? { kind: "new" } : { kind: "record", id: row.__id };
}

function blankRow(key: string, fields: readonly FieldDefinition[]): GridRow {
  const row: GridRow = { __key: key, __id: "", __rowRevision: "0", __new: "true" };
  for (const field of fields) row[field.dataKey] = field.dataType === "exchange_rate_mode" ? "automatic" : "";
  return row;
}

function editableFields(fields: readonly FieldDefinition[]) {
  return fields.filter((field) => !field.isComputed && !field.dataKey.startsWith("__"));
}

function gridUserChangedFields(row: GridRow, baseline: GridRow, fields: readonly FieldDefinition[]): FieldDefinition[] {
  const overrides = gridValueOverrides(row);
  return editableFields(fields).filter((field) => {
    if (overrideModeChanged(overrides[field.dataKey])) return true;
    if (acceptsOverride(field) && !hasManualValue(overrides[field.dataKey])) return false;
    return (row[field.dataKey] ?? "") !== (baseline[field.dataKey] ?? "");
  });
}

function rowChanged(row: GridRow, baseline: GridRow | undefined, fields: readonly FieldDefinition[]): boolean {
  if (row.__new === "true" || !baseline) return true;
  return gridUserChangedFields(row, baseline, fields).length > 0;
}

function fieldError(field: FieldDefinition, value: string, validation?: FieldValidation | null): string | null {
  if (field.linkedValue && (!field.linkedValue.overridable || value === "")) return null;
  const configuredError = validation ? validateFieldValue(field, value, validation) : null;
  if (configuredError) return configuredError;
  return diagnosticsFor(semanticKindFor(field.dataType), value).find((diagnostic) => diagnostic.level === "error")?.message ?? null;
}

export function RecordGridView({ profile, table, openedRecordId, onDirtyChange, onSaveStateChange, onSaved, onOpenForm, onSelectedRecordChange, onHeldRowChange, kept, canInsert, canUpdate, checkingAccess = false, bufferKey, isActive, initialMetadata, isPhone = false, onNewRecord }: Props) {
  const dateOrder = useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const auth = useAuth();
  const gridRef = useRef<AgGridReact<GridRow>>(null);
  const baselineRef = useRef(new Map<string, GridRow>());
  const createOperations = useRef(new Map<string, SaveOperation>());
  const rowsRef = useRef<GridRow[]>([]);
  const fieldsRef = useRef<FieldDefinition[]>([]);
  const metadataRef = useRef<{
    profile: string;
    table: string;
    complete: boolean;
    fields: FieldDefinition[];
    validations: Array<FieldValidation | null>;
    scripts: FormTableScript[];
    interactions: TableInteractionRule[];
    moneyCurrencies: Record<string, MoneyCurrency>;
    currencySources: CurrencySource[];
    hasConversion: boolean;
    displayColumns: string[];
    global: boolean;
    postingDateColumn: string | undefined;
  } | null>(null);
  const initialMetadataRef = useRef(initialMetadata);
  // What the save's accounting-period date check skips: global tables and the posting date.
  const periodCheckRef = useRef<{ global: boolean; postingDateColumn: string | undefined }>({ global: false, postingDateColumn: undefined });
  const interactionsRef = useRef<TableInteractionRule[]>([]);
  const moneyCurrenciesRef = useRef<Record<string, MoneyCurrency>>({});
  const savingRef = useRef(false);
  const recordDataRevision = useWorkspace((state) => state.recordDataRevision);
  const bumpRecordDataRevision = useWorkspace((state) => state.bumpRecordDataRevision);
  const lastSeenDataRevisionRef = useRef(recordDataRevision);
  const schemaRevision = useWorkspace((state) => state.schemaRevision);
  const lastSeenSchemaRevisionRef = useRef(schemaRevision);
  const session = useWorkspaceSession();
  const loadGenerationRef = useRef(0);
  // The search the rows were loaded with; the text box may hold an unsubmitted one.
  const loadedQueryRef = useRef("");
  const currencyCodes = useCurrencyCodes();
  const [currencyNotice, setCurrencyNotice] = useState<{ source: string; currency: string; selected: string } | null>(null);
  const currencyGeneration = useRef(0);
  const currencyRequests = useRef(new Map<string, number>());
  const pairedCurrencies = useRef(new Map<string, string>());
  const [rateChoiceRequest, setRateChoiceRequest] = useState(0);
  const discardRef = useRef<() => void>(() => {});
  const [rows, setRows] = useState<GridRow[]>([]);
  const [fields, setFields] = useState<FieldDefinition[]>([]);
  // The table's row display columns, which title each card.
  const [displayColumns, setDisplayColumns] = useState<string[]>([]);
  const [tableScripts, setTableScripts] = useState<FormTableScript[]>([]);
  const scriptRunners = useRef(new Map<string, { runner: ComputedScriptRunner; key: string }>());
  const [scriptErrors, setScriptErrors] = useState<Map<string, string>>(new Map());
  const pricingCatalog = usePricingCatalog(profile, fields.some((field) => field.catalogReference));
  const [validations, setValidations] = useState<Array<FieldValidation | null>>([]);
  const [dirtyKeys, setDirtyKeys] = useState<Set<string>>(new Set());
  const [cellErrors, setCellErrors] = useState<Map<string, string>>(new Map());
  const [rowErrors, setRowErrors] = useState<Map<string, string>>(new Map());
  const [selectedKey, setSelectedKey] = useState("");
  const [focusedFieldKey, setFocusedFieldKey] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [totalCount, setTotalCount] = useState(0);
  const columnsStorageKey = useMemo(
    () => gridColumnsStorageKey({ serverId: auth.serverId, userId: auth.userId || auth.username, profile, table }),
    [auth.serverId, auth.userId, auth.username, profile, table],
  );
  const subscribeColumns = useCallback(
    (listener: () => void) => subscribeGridColumnsPreference(columnsStorageKey, listener),
    [columnsStorageKey],
  );
  const getColumnsSnapshot = useCallback(
    () => readGridColumnsPreference(columnsStorageKey),
    [columnsStorageKey],
  );
  const columnPreference = useSyncExternalStore(subscribeColumns, getColumnsSnapshot);
  const fieldKeys = useMemo(() => fields.map((field) => field.dataKey), [fields]);
  const hiddenColumns = useMemo(() => resolveHiddenColumns(columnPreference, fieldKeys), [columnPreference, fieldKeys]);
  const savedColumnsSummary = useMemo(() => summarizeSavedGridColumns(columnPreference, fieldKeys), [columnPreference, fieldKeys]);
  const handleToggleColumn = useCallback((dataKey: string, visible: boolean) => {
    const next = toggleGridColumn(readGridColumnsPreference(columnsStorageKey), fieldKeys, dataKey, visible);
    writeGridColumnsPreference(columnsStorageKey, next);
  }, [columnsStorageKey, fieldKeys]);
  const handleSetColumnsVisible = useCallback((dataKeys: readonly string[], visible: boolean) => {
    const next = setGridColumnsVisible(readGridColumnsPreference(columnsStorageKey), fieldKeys, dataKeys, visible);
    writeGridColumnsPreference(columnsStorageKey, next);
  }, [columnsStorageKey, fieldKeys]);
  const handleShowOnlyColumns = useCallback((dataKeys: readonly string[]) => {
    const next = setGridColumnsOnly(fieldKeys, dataKeys);
    writeGridColumnsPreference(columnsStorageKey, next);
  }, [columnsStorageKey, fieldKeys]);
  const handleSavedFilterEnabled = useCallback((enabled: boolean) => {
    const next = setGridColumnsEnabled(readGridColumnsPreference(columnsStorageKey), fieldKeys, enabled);
    writeGridColumnsPreference(columnsStorageKey, next);
  }, [columnsStorageKey, fieldKeys]);
  const handleResetSavedColumns = useCallback(() => {
    writeGridColumnsPreference(columnsStorageKey, null);
  }, [columnsStorageKey]);
  // Touch rows on phones start tall enough to tap; the desktop keeps its compact start.
  const [density, setDensity] = useState<"compact" | "comfortable">(() => isPhone ? "comfortable" : "compact");
  // Phones show the rows as cards; the table stays one tap away.
  const [mobileMode, setMobileMode] = useState<"cards" | "table">("cards");
  const cardsMode = isPhone && mobileMode === "cards";
  const [cardSort, setCardSort] = useState<RecordCardSort | null>(null);
  const [cardLimit, setCardLimit] = useState(CARD_BATCH);
  const [isDark, setIsDark] = useState(() => document.documentElement.classList.contains("dark"));

  rowsRef.current = rows;
  fieldsRef.current = fields;
  const dirtyKeysRef = useRef(dirtyKeys);
  dirtyKeysRef.current = dirtyKeys;
  const keptRef = useRef(kept);
  keptRef.current = kept;
  const isKept = (row: GridRow) => keptRef.current.some((edits) => sameRow(edits.row, rowKeyOf(row)));
  // As in the TUI, one row is edited at a time.
  const heldRow = rows.find((row) => {
    if (!dirtyKeys.has(row.__key)) return false;
    const baseline = baselineRef.current.get(row.__key) ?? blankRow(row.__key, fields);
    return gridUserChangedFields(row, baseline, fields).length > 0;
  });

  const scriptScope = JSON.stringify([auth.serverId, auth.userId, profile, table, bufferKey, recordDataRevision]);
  const scriptForm = (row: GridRow) => ({
    profileName: profile, tableName: table, id: row.__new === "true" ? "" : row.__id,
    rowRevision: row.__rowRevision, fields,
    values: fields.map((field) => row[field.dataKey] ?? ""),
    valueOverrides: gridValueOverrides(row), fieldStates: gridStates(row),
  });

  useEffect(() => {
    const activeKeys = new Set<string>();
    if (!loading && !saving) for (const row of rows) {
      if (!dirtyKeys.has(row.__key)) continue;
      const input = scriptPreviewInput(scriptForm(row), tableScripts, scriptScope);
      if (!input) continue;
      activeKeys.add(row.__key);
      const existing = scriptRunners.current.get(row.__key);
      if (existing?.key === input.key) continue;
      const runner = existing?.runner ?? new ComputedScriptRunner(recordScriptPreviewBridge);
      scriptRunners.current.set(row.__key, { runner, key: input.key });
      setScriptErrors((before) => {
        if (!before.has(row.__key)) return before;
        const next = new Map(before); next.delete(row.__key); return next;
      });
      runner.schedule(input, (updates) => {
        const current = rowsRef.current.find((candidate) => candidate.__key === row.__key);
        if (fieldsRef.current !== fields || !current || scriptPreviewInput(scriptForm(current), tableScripts, scriptScope)?.key !== input.key) return;
        setRows((before) => before.map((candidate) => {
          if (candidate.__key !== row.__key || scriptPreviewInput(scriptForm(candidate), tableScripts, scriptScope)?.key !== input.key) return candidate;
          const snapshot = scriptForm(candidate);
          applyScriptUpdates(snapshot, updates);
          return { ...candidate, ...Object.fromEntries(fields.map((field, index) => [field.dataKey, snapshot.values[index]])),
            __valueOverrides: JSON.stringify(snapshot.valueOverrides) };

        }));
        const snapshot = scriptForm(current);
        applyScriptUpdates(snapshot, updates);
        const calculated = Object.fromEntries(fields.map((field, index) => [field.dataKey, snapshot.values[index]]));
        if (!rowChanged({ ...current, ...calculated, __valueOverrides: JSON.stringify(snapshot.valueOverrides) }, baselineRef.current.get(row.__key), fields)) {
          setDirtyKeys((before) => { const next = new Set(before); next.delete(row.__key); return next; });
        }
      }, (cause) => setScriptErrors((before) => new Map(before).set(row.__key, translateError(cause))));
    }
    for (const [key, entry] of scriptRunners.current) if (!activeKeys.has(key)) {
      entry.runner.cancel();
      scriptRunners.current.delete(key);
    }
    setScriptErrors((before) => {
      const next = new Map([...before].filter(([key]) => activeKeys.has(key)));
      return next.size === before.size ? before : next;
    });
    // Computed values keep the same input key, so applying them does not reschedule.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, dirtyKeys, tableScripts, fields, scriptScope, loading, saving]);

  useEffect(() => () => {
    for (const entry of scriptRunners.current.values()) entry.runner.cancel();
    scriptRunners.current.clear();
  }, []);

  /** The edited row's changes, by column, for the row's tab and the form. */
  function heldEdits(): KeptEdits | null {
    // The grid writes a committed cell into its row before the dirty state catches up, so the row itself decides.
    const row = rowsRef.current.find((candidate) => dirtyKeysRef.current.has(candidate.__key) || rowChanged(candidate, baselineRef.current.get(candidate.__key), fieldsRef.current));
    if (!row) return null;
    const baseline = baselineRef.current.get(row.__key) ?? blankRow(row.__key, fieldsRef.current);
    const changed = gridUserChangedFields(row, baseline, fieldsRef.current);
    if (changed.length === 0) return null;
    return {
      row: rowKeyOf(row),
      position: 0,
      draft: {
        values: Object.fromEntries(changed.map((field) => [field.dataKey, row[field.dataKey] ?? ""])),
        baselineValues: Object.fromEntries(changed.map((field) => [field.dataKey, baseline[field.dataKey] ?? ""])),
        rowRevision: row.__rowRevision,
        stickyValues: {}, lastRowValues: {}, companyQueries: {},
        createOperation: createOperations.current.get(row.__key),
        valueOverrides: gridValueOverrides(row),
      },
    };
  }

  useEffect(() => {
    const observer = new MutationObserver(() => setIsDark(document.documentElement.classList.contains("dark")));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  const gridTheme = useMemo(() => (isDark ? darkGridTheme : lightGridTheme).withParams({
    rowHeight: density === "compact" ? "2.125rem" : "2.75rem",
    headerHeight: density === "compact" ? "2.25rem" : "2.625rem",
  }), [isDark, density]);

  // A silent reload keeps the rows on screen until the new ones arrive, and gives way to any edit begun meanwhile.
  const loadRows = useCallback(async (textQuery = query, refreshMetadata = false, { silent = false }: { silent?: boolean } = {}) => {
    const loadGeneration = ++loadGenerationRef.current;
    const revisionAtStart = useWorkspace.getState().recordDataRevision;
    const schemaRevisionAtStart = useWorkspace.getState().schemaRevision;
    let metadataFetched = false;
    if (!silent) {
      currencyGeneration.current += 1;
      setCurrencyNotice(null);
      for (const entry of scriptRunners.current.values()) entry.runner.cancel();
      scriptRunners.current.clear();
      setLoading(true);
      setError("");
    }
    try {
      if (refreshMetadata) metadataRef.current = null;
      const loadMetadata = async () => {
        const cached = metadataRef.current;
        if (cached?.profile === profile && cached.table === table) return cached;
        metadataFetched = true;
        const handed = initialMetadataRef.current;
        initialMetadataRef.current = undefined;
        const { structure, details, scripts, rawValidations, columnInfo, interactions, moneyCurrencies, complete } = !refreshMetadata && handed?.profile === profile && handed.table === table
          ? { ...handed, complete: true }
          : await fetchTableMetadata(session, schemaRevisionAtStart, profile, profile, table, { force: refreshMetadata });
        const columns: any[] = structure?.columns ?? structure?.table_structure?.columns ?? [];
        const tableDetail = (details?.tables ?? []).find((candidate: any) => candidate.name === table);
        const behaviors: Record<string, any> = tableDetail?.column_behaviors ?? tableDetail?.columnBehaviors ?? {};
        const protectedFields = new Set<string>(
          (tableDetail?.columns ?? columns)
            .filter((column: any) => !!(column.quantity_ledger ?? column.quantityLedger))
            .map((column: any) => column.name),
        );
        const nextFields = layOutMoneyFields(buildRecordFieldDefinitions(columns, details, table, scripts, columnInfo).filter((field) => !field.childReference).map((field) => protectedFields.has(field.dataKey)
          || (!isRateSelector(field) && behaviors[field.dataKey]?.generated_from?.includes("."))
          ? { ...field, isComputed: true, displayName: `${field.originalDisplayName} ${tr("gui-auto")}` }
          : field), structure);
        const nextValidations = buildFormValidationSet(nextFields, rawValidations).perField;
        const displayColumns: string[] = tableDetail?.row_display_columns ?? tableDetail?.rowDisplayColumns ?? [];
        const accountingTable = accountingTables(details, profile).find((candidate) => candidate.name === table);
        const postingDateColumn = accountingTable?.kind === "posting" ? accountingTable.accountingDateColumn : undefined;
        return { profile, table, complete, fields: nextFields, validations: nextValidations, scripts, interactions, moneyCurrencies, hasConversion: hasMoneyConversion(columns), currencySources: currencySourcesOf(structure), displayColumns, global: Boolean(tableDetail?.global), postingDateColumn };
      };
      const [metadata, searchResponse] = await Promise.all([
        loadMetadata(),
        recordsApi.searchTable(profile, table, textQuery.trim(), GRID_LIMIT),
      ]);
      if (loadGeneration !== loadGenerationRef.current) return;
      if (silent && !gridCanRefresh({ dirtyRows: dirtyKeysRef.current.size, editingCells: gridRef.current?.api?.getEditingCells()?.length ?? 0, saving: false, loading: false })) return;
      const { fields: nextFields, validations: nextValidations } = metadata;
      const serverRows = (searchResponse?.hits ?? []).map((hit: any) => {
        const row = rowFromHit(hit, nextFields);
        const snapshot = { id: row.__id, fields: nextFields, values: nextFields.map((field) => row[field.dataKey]), valueOverrides: {} };
        initializeValueOverrides(snapshot, metadata.scripts, hit);
        row.__valueOverrides = JSON.stringify(snapshot.valueOverrides);
        return row;
      });
      const nextRows = [...serverRows];
      const nextBaselines = new Map(serverRows.map((row) => [row.__key, { ...row }]));
      metadataRef.current = metadata.complete ? metadata : null;
      baselineRef.current = nextBaselines;
      setFields(nextFields);
      setDisplayColumns(metadata.displayColumns);
      periodCheckRef.current = { global: metadata.global, postingDateColumn: metadata.postingDateColumn };
      interactionsRef.current = metadata.interactions;
      moneyCurrenciesRef.current = metadata.moneyCurrencies;
      // A new search starts the cards from the top; a silent reload keeps how many are shown.
      if (!silent) setCardLimit(CARD_BATCH);
      setTableScripts(metadata.scripts);
      setScriptErrors(new Map());
      setValidations(nextValidations);
      setRows(nextRows);
      setTotalCount(Number(searchResponse?.total_count ?? (searchResponse as any)?.totalCount ?? nextRows.length));
      setDirtyKeys(new Set());
      setCellErrors(new Map());
      setRowErrors(new Map());
      // A silent reload keeps the selected row.
      setSelectedKey((key) => silent && nextRows.some((row) => row.__key === key) ? key : "");
      loadedQueryRef.current = textQuery;
      lastSeenDataRevisionRef.current = Math.max(lastSeenDataRevisionRef.current, revisionAtStart);
      if (metadataFetched && metadata.complete) lastSeenSchemaRevisionRef.current = Math.max(lastSeenSchemaRevisionRef.current, schemaRevisionAtStart);
      if (!silent) onSaveStateChange(false, "");
    } catch (loadError: any) {
      // A failed silent reload leaves the rows as they were.
      if (loadGeneration === loadGenerationRef.current && !silent) setError(translateError(loadError));
    } finally {
      if (loadGeneration === loadGenerationRef.current && !silent) setLoading(false);
    }
  }, [profile, table, query, onSaveStateChange, session]);

  // Rows saved in any buffer show here without Refresh, unless a row is being edited.
  useEffect(() => {
    if (!isActive || recordDataRevision === lastSeenDataRevisionRef.current) return;
    if (!gridCanRefresh({ dirtyRows: dirtyKeys.size, editingCells: gridRef.current?.api?.getEditingCells()?.length ?? 0, saving, loading })) return;
    void loadRows(loadedQueryRef.current, false, { silent: true });
    // loadRows changes with the search text, which must not reload by itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, recordDataRevision, dirtyKeys, saving, loading]);

  // New columns, scripts and validations show here without Refresh, once no row has edits.
  useEffect(() => {
    if (!isActive || schemaRevision === lastSeenSchemaRevisionRef.current) return;
    if (!gridCanRefresh({ dirtyRows: dirtyKeys.size, editingCells: gridRef.current?.api?.getEditingCells()?.length ?? 0, saving, loading })) return;
    lastSeenSchemaRevisionRef.current = schemaRevision;
    void loadRows(loadedQueryRef.current, true, { silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, schemaRevision, dirtyKeys, saving, loading]);

  useEffect(() => {
    void loadRows("", false);
    // Query is deliberately not a dependency: changing the text box does not fetch until submitted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, table]);

  const discardChanges = useCallback(() => {
    currencyGeneration.current += 1;
    setCurrencyNotice(null);
    gridRef.current?.api?.stopEditing(true);
    setRows([...baselineRef.current.values()].map((row) => ({ ...row })));
    setDirtyKeys(new Set());
    setCellErrors(new Map());
    setRowErrors(new Map());
    setError("");
    onSaveStateChange(false, "");
  }, [onSaveStateChange]);
  discardRef.current = discardChanges;

  useEffect(() => registerRecordBufferDiscardHandler(bufferKey, () => discardRef.current()), [bufferKey]);
  // Closing the grid hands the edited row to its tab, from where the form brings it back.
  const keepRecordRow = useWorkspace((state) => state.keepRecordRow);
  useLayoutEffect(() => () => {
    gridRef.current?.api?.stopEditing();
    const edits = heldEdits();
    if (edits) keepRecordRow(bufferKey, edits);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const heldId = heldRow ? `${heldRow.__new}:${heldRow.__id}` : "";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => onHeldRowChange(heldRow ? rowKeyOf(heldRow) : null), [onHeldRowChange, heldId]);
  useEffect(() => onDirtyChange(Boolean(heldRow)), [heldRow, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  useEffect(() => {
    if (!openedRecordId || rows.length === 0) return;
    const frame = requestAnimationFrame(() => {
      const api = gridRef.current?.api;
      if (!api) return;
      let openedRowIndex: number | null = null;
      api.forEachNode((node) => {
        if (node.data?.__id === openedRecordId) openedRowIndex = node.rowIndex;
      });
      if (openedRowIndex === null) return;
      api.ensureIndexVisible(openedRowIndex, "middle");
      // The cursor starts on the record the form was showing.
      const firstColumn = api.getAllDisplayedColumns()[1];
      if (isActive && firstColumn && !api.getFocusedCell()) api.setFocusedCell(openedRowIndex, firstColumn);
    });
    return () => cancelAnimationFrame(frame);
  }, [openedRecordId, rows, isActive]);

  const fieldIndexByKey = useMemo(() => new Map(fields.map((field, index) => [field.dataKey, index])), [fields]);

  const columnDefs = useMemo<ColDef<GridRow>[]>(() => {
    const rowNumber: ColDef<GridRow> = {
      colId: "__rowNumber",
      headerName: "",
      pinned: "left",
      lockPinned: true,
      sortable: false,
      filter: false,
      editable: false,
      resizable: false,
      width: 52,
      suppressMovable: true,
      // Phones give its width to the data columns.
      hide: isPhone,
      valueGetter: (params) => params.node?.rowIndex == null ? "" : String(params.node.rowIndex + 1),
      cellClass: "record-grid-row-number",
    };
    const idColumn: ColDef<GridRow> = {
      field: "__id",
      headerName: "ID",
      pinned: "left",
      editable: false,
      width: isPhone ? 68 : 92,
      minWidth: isPhone ? 56 : 76,
      cellClass: "record-grid-id",
    };
    const dataColumns = fields.map((field): ColDef<GridRow> => {
      const type = field.dataType.toLowerCase();
      const validationIndex = fieldIndexByKey.get(field.dataKey) ?? -1;
      const choices = field.dataType === "exchange_rate_mode" ? [...rateModeValues] : allowedFieldValues(validations[validationIndex]) ?? (field.companySource ? ["", ...field.companySource.options.map((option) => option.value)] : field.currencyChoice ? ["", ...currencyCodes] : null);
      const references = field.catalogReference ? catalogReferenceChoices(pricingCatalog.tables, field.catalogReference) : null;
      const tag = fieldTagInfo(field);
      return {
        field: field.dataKey,
        headerName: field.originalDisplayName,
        ...(tag ? { headerTooltip: tag.title, headerComponentParams: { innerHeaderComponent: RecordGridHeaderLabel, innerHeaderComponentParams: { tag } } } : {}),
        ...(field.fixedCurrency ? { valueGetter: () => field.fixedCurrency } : {}),
        hide: hiddenColumns.has(field.dataKey),
        minWidth: type.includes("text") ? 180 : 130,
        flex: type.includes("text") ? 1.3 : 1,
        editable: (params) => !savingRef.current && !field.isComputed && !field.dataKey.startsWith("__") && !validations[validationIndex]?.locked
          && !conversionInputLocked(fields, field, (key) => params.data?.[key] ?? "")
          && (params.data?.__new === "true" ? canInsert : canUpdate && scriptApplies(field.columnInfo?.script?.applies_after_id, params.data?.__id))
          && !!params.data && !isKept(params.data)
          && (dirtyKeysRef.current.size === 0 || dirtyKeysRef.current.has(params.data.__key)),
        filter: true,
        sortable: true,
        cellEditor: references || choices || type.includes("bool") ? "agSelectCellEditor" : field.isAccountNumber || temporalInputType(type) ? "agTextCellEditor" : undefined,
        cellDataType: field.isAccountNumber || temporalInputType(type) ? false : undefined,
        filterValueGetter: temporalInputType(type) ? (params) => formatFieldValue(String(params.data?.[field.dataKey] ?? ""), type) : undefined,
        cellEditorParams: references ? { values: ["", ...references.map((choice) => choice.value)] } : choices ? { values: choices } : type.includes("bool") ? { values: ["", "true", "false"] } : temporalInputType(type) ? { useFormatter: true } : undefined,
        valueFormatter: (params) => {
          const issue = gridIssue(params.data, field.dataKey);
          if (issue) return issue;
          if (laterRateDate(fields, field, key => params.data?.[key] ?? "", periodCheckRef.current.postingDateColumn)) return formatFieldValue(String(params.value), type) + " · " + tr("fx-later-date");
          if (type === "exchange_rate_mode") return params.value ? tr(rateModeLabelKey(String(params.value))) : "";
          if (references) return params.value ? references.find(choice => choice.value === String(params.value))?.label ?? tr("pricing-selection-unavailable") : "";
          if (field.isLink) {
            // The label belongs to the id the row was loaded with; an edited link shows its id until saved.
            const baseline = params.data ? baselineRef.current.get(params.data.__key) : undefined;
            return (baseline?.[field.dataKey] === params.value && baseline?.[linkLabelKey(field.dataKey)]) || String(params.value ?? "");
          }
          return formatFieldValue(String(params.value ?? ""), type);
        },
        ...(field.isAccountNumber ? { cellRenderer: (params: { value: unknown }) => <AccountNumber value={String(params.value ?? "")} /> } : {}),
        valueParser: temporalInputType(type) ? (params) => parseTemporal(String(params.newValue ?? "")) : undefined,
        cellClassRules: {
          "record-grid-cell-computed": () => field.isComputed,
          "record-grid-cell-dirty": (params) => {
            const baseline = params.data ? baselineRef.current.get(params.data.__key) : undefined;
            return !!params.data && (params.data.__new === "true" || params.data[field.dataKey] !== baseline?.[field.dataKey]
              || (acceptsOverride(field) && !!baseline
                && overrideModeChanged(gridValueOverrides(params.data)[field.dataKey])));
          },
          "record-grid-cell-invalid": (params) => !!params.data && cellErrors.has(`${params.data.__key}:${field.dataKey}`),
        },
        tooltipValueGetter: (params) => {
          if (!params.data) return "";
          const override = gridValueOverrides(params.data)[field.dataKey];
          return gridIssue(params.data, field.dataKey) ?? cellErrors.get(`${params.data.__key}:${field.dataKey}`)
            ?? (hasManualValue(override) ? tr("record-script-override-detail", { expected: override!.expected!, actual: override!.actual ?? params.data[field.dataKey] }) : undefined)
            ?? (isKept(params.data) ? tr("msg-unsaved-changes-save-or-discard-first") : undefined)
            ?? (validationIndex >= 0 && validations[validationIndex]?.locked ? tr("record-grid-locked") : "");
        },
      };
    });
    return [rowNumber, idColumn, ...dataColumns];
  }, [canInsert, canUpdate, cellErrors, fieldIndexByKey, fields, hiddenColumns, validations, dateOrder, pricingCatalog.tables, currencyCodes, isPhone]);

  function handleCellChange(event: CellValueChangedEvent<GridRow>) {
    const row = event.data;
    const fieldKey = event.colDef.field;
    if (!row || !fieldKey) return;
    const fieldIndex = fieldIndexByKey.get(fieldKey);
    if (fieldIndex === undefined) return;
    applyGridEdit(row, fieldIndex, String(event.oldValue ?? ""));
    event.api.refreshCells({ rowNodes: [event.node], force: true });
  }

  function applyGridEdit(row: GridRow, fieldIndex: number, before: string, reset = false) {
    const fieldKey = fields[fieldIndex].dataKey;
    const pending = scriptRunners.current.get(row.__key);
    if (pending) { pending.runner.cancel(); pending.key = ""; }
    row[fieldKey] = row[fieldKey] == null ? "" : String(row[fieldKey]);
    const companyLink = fields[fieldIndex].companySource?.linkColumn;
    if (companyLink) {
      row[companyLink] = "";
      const overrides = gridValueOverrides(row);
      for (const field of fields) {
        const override = field.linkedValue?.overridable && overrides[field.dataKey];
        if (override && hasManualValue(override)) continue;
        if (field.linkedValue?.linkColumn === companyLink || field.dataKey.startsWith(`__link_display_${companyLink}_`)) row[field.dataKey] = "";
      }
    }
    if (fields[fieldIndex].dataType === "exchange_rate_mode" && row[fieldKey] !== before) {
      clearRateModeInputs(fields, fields[fieldIndex], row[fieldKey], (key) => { row[key] = ""; });
      const dates = rateDates(fields, fields[fieldIndex], periodCheckRef.current.postingDateColumn);
      const basis = dates && manualDateBasis(row[dates.basis]);
      if (row[fieldKey] === "manual" && dates && basis) {
        const initial = row[dates.date];
        void exchangeRatesApi.automaticDate(profile, basis).then(({ rate_date }) => {
          const current = rowsRef.current.find(candidate => candidate.__key === row.__key);
          const index = fieldIndexByKey.get(dates.date);
          if (current && index !== undefined && current[fieldKey] === "manual" && current[dates.basis] === basis && current[dates.date] === initial) {
            current[dates.date] = rate_date;
            applyGridEdit(current, index, initial);
          }
        }).catch(error => {
          if (rowsRef.current.some(candidate => candidate.__key === row.__key)) setError(translateError(error));
        });
      }
    }
    const snapshot = scriptForm(row);
    if (reset) resetValueOverride(snapshot, fieldIndex);
    else markManualValue(snapshot, fieldIndex);
    row[fieldKey] = snapshot.values[fieldIndex];
    if (row[fieldKey] !== before) {
      const baseline = baselineRef.current.get(row.__key);
      const baselineValues = baseline && fields.map(field => baseline[field.dataKey] ?? "");
      const draft = { ...snapshot, baselineValues };
      clearDependentScriptFields(draft, fieldIndex, tableScripts);
      snapshot.valueOverrides = draft.valueOverrides;
      fields.forEach((field, index) => {
        if (field.generatedRole === CompanionRole.Converted) row[field.dataKey] = draft.values[index];
      });
    }
    row.__valueOverrides = JSON.stringify(snapshot.valueOverrides);
    for (const script of tableScripts) {
      const index = fields.findIndex((field) => field.dataKey === script.targetColumn);
      if (index >= 0) row[script.targetColumn] = snapshot.values[index];
    }
    setRows((before) => before.map((candidate) => candidate.__key === row.__key ? { ...row } : candidate));
    void followCurrencySource(row, fieldKey);
    const validation = validations[fieldIndex];
    const showCellError = () => {
      const validationError = fieldError(fields[fieldIndex], row[fieldKey], validation);
      setCellErrors((previous) => {
        const next = new Map(previous);
        const key = `${row.__key}:${fieldKey}`;
        if (validationError) next.set(key, validationError);
        else next.delete(key);
        return next;
      });
    };
    showCellError();
    const checkedValue = row[fieldKey];
    void ensureRustChecks([{ dataType: fields[fieldIndex].dataType, value: checkedValue }], auth.phoneCountry)
      .then(() => { if (row[fieldKey] === checkedValue) showCellError(); }, () => {});
    setRowErrors((previous) => {
      const next = new Map(previous);
      next.delete(row.__key);
      return next;
    });
    const changed = rowChanged(row, baselineRef.current.get(row.__key), fields);
    setDirtyKeys((previous) => {
      const next = new Set(previous);
      if (changed) next.add(row.__key);
      else next.delete(row.__key);
      return next;
    });
  }

  /** What the currency notice calls a source: its own name, or the link column's when that is unavailable. */
  async function currencySourceName(field: (typeof fields)[number] | undefined, fieldKey: string, link: string) {
    const fallback = field?.displayName ?? fieldKey;
    if (field?.isAccountNumber) return link || fallback;
    if (!field?.linkTargetTable) return fallback;
    const record: any = await recordsApi.getRecord(profile, field.linkTargetTable, link).catch(() => null);
    const data: Record<string, string> = record?.row?.data ?? record?.data ?? {};
    const parts: string[] = record?.row_display_values ?? record?.rowDisplayValues ?? (field.linkDisplayColumns ?? []).map((column) => String(data[column] ?? ""));
    return linkDisplayValue(parts) || fallback;
  }

  /** A row's currency follows the source its link field points at. */
  async function followCurrencySource(row: GridRow, fieldKey: string) {
    const field = fields[fieldIndexByKey.get(fieldKey) ?? -1];
    const metadata = metadataRef.current;
    const generation = currencyGeneration.current;
    const link = row[fieldKey] ?? "";
    const requests = (metadata?.currencySources ?? []).filter((source) => source.link === fieldKey).map((source) => {
      const pairedKey = `${row.__key}:${source.currency}`;
      const request = (currencyRequests.current.get(pairedKey) ?? 0) + 1;
      currencyRequests.current.set(pairedKey, request);
      return { source, pairedKey, request };
    });
    for (const { source, pairedKey, request } of requests) {
      for (;;) {
        if (currencyGeneration.current !== generation || metadataRef.current !== metadata || currencyRequests.current.get(pairedKey) !== request) return;
        const before = rowsRef.current.find((candidate) => candidate.__key === row.__key);
        if (!before || before[fieldKey] !== link || before.__rowRevision !== row.__rowRevision) return;
        const shown = before[source.currency] ?? "";
        const amounts = source.amounts.map((amount) => before[amount] ?? "");
        const paired = shown || pairedCurrencies.current.get(pairedKey) || "";
        const baseline = baselineRef.current.get(row.__key);
        const followed = await recordsApi.followCurrencySource(profile, table, source.currency, link, !!field?.isAccountNumber,
          baseline?.[fieldKey] ?? "", baseline?.[source.currency] ?? "", paired, source.fill, shown, amounts.some((amount) => amount.trim() !== "")).catch(() => null);
        const current = rowsRef.current.find((candidate) => candidate.__key === row.__key);
        if (currencyGeneration.current !== generation || metadataRef.current !== metadata || currencyRequests.current.get(pairedKey) !== request || !current || current[fieldKey] !== link || current.__rowRevision !== before.__rowRevision) return;
        if (!followed) break;
        // Retry only after an external edit; no result is applied before the snapshot matches.
        if ((current[source.currency] ?? "") !== shown || source.amounts.some((amount, index) => (current[amount] ?? "") !== amounts[index])) continue;
        if (followed.notice) {
          const currency = followed.notice;
          void currencySourceName(field, fieldKey, link).then((name) => {
            if (currencyGeneration.current === generation && currencyRequests.current.get(pairedKey) === request) setCurrencyNotice({ source: name, currency, selected: shown });
          });
        }
        pairedCurrencies.current.set(pairedKey, followed.paired);
        setRows((before) => before.map((candidate) => candidate.__key !== row.__key || candidate[fieldKey] !== link || (candidate[source.currency] ?? "") !== shown ? candidate : {
          ...candidate,
          [source.currency]: followed.currency,
          ...(followed.clear_amounts ? Object.fromEntries(source.amounts.map((amount) => [amount, ""])) : {}),
        }));
        break;
      }
    }
  }

  function addRow() {
    if (!canInsert) { setError(tr("record-permission-insert-required")); return; }
    // One edited row at a time, and one kept new entry per table.
    if (dirtyKeys.size > 0 || kept.some((edits) => edits.row.kind === "new")) { setError(tr("msg-unsaved-changes-save-or-discard-first")); return; }
    const key = `new-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const row = blankRow(key, fields);
    setRows((previous) => [row, ...previous]);
    setDirtyKeys((previous) => new Set(previous).add(key));
    setSelectedKey(key);
    requestAnimationFrame(() => {
      const api = gridRef.current?.api;
      if (!api) return;
      api.ensureIndexVisible(0, "top");
      const firstEditable = editableFields(fields).find((field) => !hiddenColumns.has(field.dataKey));
      if (!firstEditable) return;
      // The cursor moves along, so Tab continues from the new row instead of from the row selected before.
      api.setFocusedCell(0, firstEditable.dataKey);
      api.startEditingCell({ rowIndex: 0, colKey: firstEditable.dataKey });
    });
  }

  async function saveChanges(): Promise<boolean> {
    if (savingRef.current) return false;
    for (const entry of scriptRunners.current.values()) entry.runner.cancel();
    scriptRunners.current.clear();
    gridRef.current?.api?.stopEditing();
    const pending = rowsRef.current.filter((row) => dirtyKeys.has(row.__key));
    if (pending.length === 0) return true;
    // Saving from here on, so a second save cannot start while the rows are checked or the dialog is open.
    savingRef.current = true;
    try {
      return await savePendingRows(pending);
    } finally {
      savingRef.current = false;
    }
  }

  async function savePendingRows(pending: GridRow[]): Promise<boolean> {
    let rateChoiceNeeded = false;
    setSaving(true);
    setError("");
    onSaveStateChange(true, "");
    const failed = new Map<string, string>();
    const saved = new Map<string, GridRow>();
    const ready: Array<{ row: GridRow; payload: Record<string, string> }> = [];

    for (const row of pending) {
      if (row.__new === "true" ? !canInsert : !canUpdate) {
        failed.set(row.__key, row.__new === "true" ? tr("record-permission-insert-required") : tr("record-permission-update-required"));
        continue;
      }
      const values = fields.map((field) => row[field.dataKey] ?? "");
      try {
        await ensureRustChecks(fields.map((field, index) => ({ dataType: field.dataType, value: values[index] })), auth.phoneCountry);
      } catch (error) {
        failed.set(row.__key, translateError(error));
        continue;
      }
      const overrides = gridValueOverrides(row);
      const automatic = (field: FieldDefinition) => field.isComputed || (acceptsOverride(field) && !hasManualValue(overrides[field.dataKey]));
      const validationError = validateFormBeforeSave(fields, values, validations.map((validation, index) => automatic(fields[index]) ? null : validation))
        ?? fields.map((field, index) => automatic(field) ? null : fieldError(field, values[index], validations[index])).find(Boolean)
        ?? null;
      if (validationError) {
        failed.set(row.__key, validationError);
        continue;
      }
      const baselineRow = baselineRef.current.get(row.__key);
      const payload = Object.fromEntries(fields.flatMap((field, index) => {
        if (field.generatedRole === CompanionRole.Rate || acceptsOverride(field)) return [];
        return (!field.isComputed || field.sourcedCurrency || field.sourceCurrency) && !field.dataKey.startsWith("__") && (!validations[index]?.locked || field.sourcedCurrency || field.sourceCurrency)
          && !tableScripts.some((script) => script.targetColumn === field.dataKey)
          && (field.sourceCurrency || !conversionInputLocked(fields, field, (key) => row[key] ?? "") || row[field.dataKey] !== baselineRow?.[field.dataKey])
          ? [[field.dataKey, row[field.dataKey] ?? ""]]
          : [];
      }));
      ready.push({ row, payload });
    }

    const titleFields = displayColumns.flatMap((column) => fieldByKey.get(column) ?? []);
    const rowName = (row: GridRow) => {
      const titled = titleFields.map((field) => {
        const raw = row[field.dataKey] ?? "";
        return field.isLink ? row[linkLabelKey(field.dataKey)] || raw : formatFieldValue(raw, field.dataType);
      }).filter((value) => value.trim() !== "");
      if (titled.length > 0) return titled.join(" · ");
      return row.__new === "true" ? tr("record-grid-new-row") : `#${row.__id}`;
    };
    const focusGridCell = (rowKey: string, dataKey: string | null) => {
      if (!dataKey) return;
      const api = gridRef.current?.api;
      const rowIndex = api?.getRowNode(rowKey)?.rowIndex;
      if (api && rowIndex != null) {
        if (hiddenColumns.has(dataKey)) handleToggleColumn(dataKey, true);
        window.setTimeout(() => {
          api.ensureIndexVisible(rowIndex);
          api.ensureColumnVisible(dataKey);
          api.setFocusedCell(rowIndex, dataKey);
        });
      }
    };

    // Save-warning rules run per row before writes.
    if (hasInteractionRules(interactionsRef.current)) {
      for (const entry of ready) {
        const baselineRow = baselineRef.current.get(entry.row.__key);
        const valueOf = (key: string) => entry.row[key] ?? "";
        const baselineOf = (key: string) => baselineRow?.[key] ?? "";
        let interactionResult;
        try {
          interactionResult = await runRecordInteractions({
            rules: interactionsRef.current,
            tableName: table,
            isNewRow: entry.row.__new === "true",
            fields,
            moneyCurrencies: moneyCurrenciesRef.current,
            valueOf,
            baselineOf: entry.row.__new === "true" ? undefined : baselineOf,
            rowLabel: rowName(entry.row),
          });
        } catch (error) {
          setRowErrors(failed);
          const message = translateError(error);
          setError(message);
          setSaving(false);
          onSaveStateChange(false, message);
          return false;
        }
        if (interactionResult.status === "cancel") {
          setRowErrors(failed);
          const saveError = failed.size > 0 ? tr("record-grid-save-errors", { count: failed.size }) : "";
          setError(saveError);
          setSaving(false);
          onSaveStateChange(false, saveError);
          focusGridCell(entry.row.__key, interactionResult.focusColumn);
          return false;
        }
      }
    }

    // A changed date outside the accounting period is allowed once the user confirms it, once for all rows
    // that passed their checks. Only submitted dates count; global tables have no period, and a posting
    // date outside it is a hard server error rather than a question.
    const { global, postingDateColumn } = periodCheckRef.current;
    if (!global && profile !== "global") {
      const dates: Array<DateToSave & { rowKey: string; dataKey: string }> = ready.flatMap(({ row, payload }) => fields.flatMap((field) => {
        const value = acceptsOverride(field) && gridValueOverrides(row)[field.dataKey]?.intent === "manual"
          ? row[field.dataKey] : payload[field.dataKey];
        return value !== undefined && field.dataKey !== postingDateColumn && semanticKindFor(field.dataType) === "jiff-date"
          && isCanonicalDate(value) && value !== baselineRef.current.get(row.__key)?.[field.dataKey]
          ? [{ label: `${rowName(row)} · ${field.displayName}`, value, rowKey: row.__key, dataKey: field.dataKey }]
          : [];
      }));
      let declined: number | null;
      try {
        declined = await confirmDatesOutsidePeriod(profile, dates);
      } catch (error) {
        setRowErrors(failed);
        const message = translateError(error);
        setError(message);
        setSaving(false);
        onSaveStateChange(false, message);
        return false;
      }
      if (declined !== null) {
        // Nothing is saved; the rows that failed their checks still show why.
        setRowErrors(failed);
        const saveError = failed.size > 0 ? tr("record-grid-save-errors", { count: failed.size }) : "";
        setError(saveError);
        setSaving(false);
        onSaveStateChange(false, saveError);
        const { rowKey, dataKey } = dates[declined];
        focusGridCell(rowKey, dataKey);
        return false;
      }
    }

    let reviewed: Map<string, ReviewedWrite> | null;
    const writes = (row: GridRow, payload: Record<string, string>) => overrideWriteData(payload, scriptForm(row));
    const inputs = new Map(ready.flatMap(({ row, payload }) => row.__new === "true" ? [] : [[row.__id, {
      id: row.__id, revision: row.__rowRevision, data: writes(row, payload), effectiveLinks: effectiveLinkValues(scriptForm(row)),
      baseline: baselineRef.current.get(row.__key) ?? {},
      revertDate: (column: string, value: string) => {
        const index = fieldIndexByKey.get(column);
        if (index !== undefined) applyGridEdit({ ...row, [column]: value }, index, row[column]);
      },
    }] as const]));
    try {
      reviewed = await reviewRecordChanges(profile, table, fields, [...inputs.values()]);
    } catch (error) {
      const message = translateError(error);
      setRowErrors(failed);
      setError(message);
      setSaving(false);
      onSaveStateChange(false, message);
      return false;
    }
    if (!reviewed) {
      const message = failed.size ? tr("record-grid-save-errors", { count: failed.size }) : "";
      setRowErrors(failed);
      setError(message);
      setSaving(false);
      onSaveStateChange(false, message);
      return false;
    }

    const reloadWarnings: string[] = [];
    const responses: SavedRecords[] = [];
    let cancelled = false;
    for (const { row, payload } of ready) {
      try {
        const createOperation = row.__new === "true" ? saveOperation(createOperations.current.get(row.__key)) : null;
        if (createOperation) createOperations.current.set(row.__key, createOperation);
        const write = reviewed.get(row.__id);
        const data = createOperation ? writes(row, payload) : write!.data;
        const response = createOperation
          ? await recordsApi.createRecord(profile, table, data, null, createOperation)
          : await saveReviewedUpdate(profile, table, inputs.get(row.__id)!, write!);
        if (response === null) { cancelled = true; break; }
        responses.push(response);
        const id = String(response?.inserted_id ?? response?.insertedId ?? response?.id ?? row.__id);
        let committed: GridRow = { ...row, __id: id, __key: id, __new: "false" };
        const initOverrides = (source: any) => {
          const snapshot = { id, fields, values: fields.map((field) => committed[field.dataKey] ?? ""), valueOverrides: {} };
          initializeValueOverrides(snapshot, tableScripts, source);
          committed.__valueOverrides = JSON.stringify(snapshot.valueOverrides);
          const states = readFieldStates(source, table, id);
          committed.__fieldStates = JSON.stringify(states);
          for (const key of Object.keys(states)) {
            if (visibleIssue(states, key, false)) committed[key] = "";
          }
        };
        initOverrides(response);
        try {
          const refreshed: any = await recordsApi.getRecord(profile, table, id);
          const data: Record<string, unknown> = refreshed?.row?.data ?? refreshed?.data ?? refreshed?.row ?? refreshed ?? {};
          committed = { ...committed, ...Object.fromEntries(fields.map((field) => [field.dataKey, data[field.dataKey] == null ? "" : String(data[field.dataKey])])) };
          initOverrides(refreshed);
          const links = recordResolvedLinks(refreshed);
          for (const field of fields.filter((candidate) => candidate.isLink)) {
            const link = links[field.dataKey];
            committed[linkLabelKey(field.dataKey)] = link && String(link.id) === committed[field.dataKey] ? linkDisplayValue(link.saved?.row_display_values ?? []) : "";
          }
          committed.__rowRevision = readRowRevision(data.row_revision ?? data.rowRevision ?? response?.row_revision ?? response?.rowRevision ?? committed.__rowRevision);
        } catch (error) {
          // The write already succeeded. Never offer to repeat it or display stale calculations.
          for (const field of fields) {
            if (field.isComputed || (acceptsOverride(field) && !hasManualValue(gridValueOverrides(committed)[field.dataKey]))) {
              committed[field.dataKey] = "";
            }
          }
          reloadWarnings.push(`#${id} · ${tr("record-saved-reload", { message: translateError(error) })}`);
          committed.__rowRevision = readRowRevision(response?.row_revision ?? response?.rowRevision ?? committed.__rowRevision);
        }
        createOperations.current.delete(row.__key);
        saved.set(row.__key, committed);
      } catch (saveError: any) {
        if (parseRecordCommandError(saveError)?.kind === "rate-selection-required") rateChoiceNeeded = true;
        failed.set(row.__key, translateError(saveError));
      }
    }

    if (saved.size > 0) {
      setRows((previous) => previous.map((row) => saved.get(row.__key) ?? row));
      for (const [oldKey, committed] of saved) {
        baselineRef.current.delete(oldKey);
        baselineRef.current.set(committed.__key, { ...committed });
      }
      const created = pending.filter((row) => row.__new === "true" && saved.has(row.__key)).length;
      if (created > 0) setTotalCount((count) => count + created);
      // Other buffers reload what the grid saved; the grid already shows it.
      session?.invalidateCounts();
      bumpRecordDataRevision();
      lastSeenDataRevisionRef.current = useWorkspace.getState().recordDataRevision;
    }
    setDirtyKeys(new Set(pending.filter((row) => !saved.has(row.__key)).map((row) => row.__key)));
    setRowErrors(failed);
    const saveError = failed.size > 0 ? tr("record-grid-save-errors", { count: failed.size }) : "";
    setError([saveError, ...reloadWarnings].filter(Boolean).join(" "));
    setSaving(false);
    onSaveStateChange(false, saveError);
    onSaved(responses);
    if (rateChoiceNeeded) setRateChoiceRequest((request) => request + 1);
    return !cancelled && failed.size === 0;
  }

  const selectedRow = rows.find((row) => row.__key === selectedKey);
  const focusedFieldIndex = focusedFieldKey === null ? -1 : fieldIndexByKey.get(focusedFieldKey) ?? -1;
  const focusedField = focusedFieldIndex < 0 ? null : fields[focusedFieldIndex] ?? null;
  const focusedIssue = focusedField && gridIssue(selectedRow, focusedField.dataKey);
  const focusedOverride = focusedField && selectedRow ? gridValueOverrides(selectedRow)[focusedField.dataKey] : undefined;
  const focusedSummary = focusedField && fieldSummaryInfo(focusedField, {
    override: hasManualValue(focusedOverride) ? focusedOverride : null,
  });
  const selectedValuesByKey = selectedRow ? Object.fromEntries(fields.map((field) => [field.dataKey, selectedRow[field.dataKey] ?? ""])) : undefined;
  const selectedLinkLabels = selectedRow ? Object.fromEntries(fields.flatMap((field) => selectedRow[linkLabelKey(field.dataKey)] ? [[field.dataKey, selectedRow[linkLabelKey(field.dataKey)]!]] : [])) : undefined;
  const selectedModifiedKeys = selectedRow && dirtyKeys.has(selectedRow.__key)
    ? new Set(gridUserChangedFields(selectedRow, baselineRef.current.get(selectedRow.__key) ?? blankRow(selectedRow.__key, fields), fields).map((field) => field.dataKey))
    : undefined;
  // Moves the grid's cursor to a column on the focused row, showing the column first when it is hidden.
  const focusGridColumn = (dataKey: string) => {
    const api = gridRef.current?.api;
    if (!api) return;
    if (hiddenColumns.has(dataKey)) handleToggleColumn(dataKey, true);
    const rowIndex = api.getFocusedCell()?.rowIndex ?? 0;
    window.setTimeout(() => {
      api.ensureColumnVisible(dataKey);
      api.setFocusedCell(rowIndex, dataKey);
    });
  };
  useEffect(() => onSelectedRecordChange(selectedRow?.__id ?? ""), [onSelectedRecordChange, selectedRow?.__id]);
  const insertAtEndRef = useRef<boolean | null>(null);
  // Save and discard keys do what the footer's buttons do.
  const keySaveRef = useRef(() => {});
  keySaveRef.current = () => { if (dirtyKeys.size > 0 && !saving) void saveChanges(); };
  const keyDiscardRef = useRef(() => {});
  keyDiscardRef.current = () => {
    if (dirtyKeys.size === 0 || saving) return;
    void confirmUnsavedChanges(true).then((confirmed) => { if (confirmed) discardChanges(); });
  };
  // The grid's editor selects its whole value once attached; an insert key places the caret instead.
  const placeInsertCaret = () => {
    const atEnd = insertAtEndRef.current;
    insertAtEndRef.current = null;
    if (atEnd === null) return;
    window.setTimeout(() => {
      const input = document.activeElement;
      if (!(input instanceof HTMLInputElement) || !input.closest(".ag-cell") || input.type !== "text") return;
      const at = atEnd ? input.value.length : 0;
      input.setSelectionRange(at, at);
    });
  };

  // Keymap motions over the cells; keys the keymap leaves alone stay with the grid.
  useEffect(() => {
    if (!isActive) return;
    const grid = () => gridRef.current?.api;
    const moveTo = (rowDelta: number, columnDelta: number) => () => {
      const api = grid();
      const columns = api?.getAllDisplayedColumns() ?? [];
      const rowCount = api?.getDisplayedRowCount() ?? 0;
      if (!api || rowCount === 0 || columns.length === 0) return;
      const focused = api.getFocusedCell();
      const fromRow = focused?.rowIndex ?? 0;
      const fromColumn = focused ? Math.max(0, columns.indexOf(focused.column)) : Math.min(1, columns.length - 1);
      const row = focused ? Math.max(0, Math.min(fromRow + rowDelta, rowCount - 1)) : 0;
      // An edited row holds the cursor until it is saved or discarded, as in the TUI.
      const fromKey = focused ? api.getDisplayedRowAtIndex(fromRow)?.data?.__key : undefined;
      if (row !== fromRow && fromKey && dirtyKeysRef.current.has(fromKey)) return;
      const column = columns[Math.max(0, Math.min(fromColumn + columnDelta, columns.length - 1))];
      api.ensureIndexVisible(row);
      api.ensureColumnVisible(column);
      api.setFocusedCell(row, column);
    };
    // Like the insert keys on a selection: i and I type before the value, a and A after it.
    const edit = (atEnd: boolean) => () => {
      const api = grid();
      const focused = api?.getFocusedCell();
      if (!api || !focused) return;
      insertAtEndRef.current = atEnd;
      api.startEditingCell({ rowIndex: focused.rowIndex, colKey: focused.column });
    };
    return registerActions({
      move_down: moveTo(1, 0), move_up: moveTo(-1, 0), move_left: moveTo(0, -1), move_right: moveTo(0, 1),
      move_first_line: moveTo(-Infinity, 0), move_last_line: moveTo(Infinity, 0),
      enter_edit_mode_before: edit(false), enter_edit_mode_after: edit(true), enter_edit_mode_line_start: edit(false), enter_edit_mode_line_end: edit(true),
      save: () => keySaveRef.current(), revert: () => keyDiscardRef.current(),
    });
  }, [isActive]);
  const selectedError = selectedRow ? rowErrors.get(selectedRow.__key) ?? scriptErrors.get(selectedRow.__key) : undefined;
  const loadedLabel = totalCount > rows.length
    ? tr("record-grid-loaded-of", { loaded: rows.length, total: totalCount })
    : tr("record-grid-records", { count: rows.length });

  // A touch screen has no hover for a cell's tooltip, so the selected row's cell errors are listed above the grid.
  const coarse = useMemo(() => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches, []);
  const selectedCellErrors = selectedRow && (isPhone || coarse)
    ? [...cellErrors].flatMap(([key, message]) => key.startsWith(`${selectedRow.__key}:`)
      ? [{ dataKey: key.slice(selectedRow.__key.length + 1), message }]
      : [])
    : [];
  const focusCellError = (dataKey: string) => {
    const api = gridRef.current?.api;
    const rowIndex = selectedRow ? api?.getRowNode(selectedRow.__key)?.rowIndex : null;
    if (!api || rowIndex == null) return;
    if (hiddenColumns.has(dataKey)) handleToggleColumn(dataKey, true);
    window.setTimeout(() => {
      api.ensureIndexVisible(rowIndex);
      api.ensureColumnVisible(dataKey);
      api.setFocusedCell(rowIndex, dataKey);
    });
  };

  // Cards: the same rows, sorted on their stored values and formatted only for display.
  const fieldByKey = useMemo(() => new Map(fields.map((field) => [field.dataKey, field])), [fields]);
  const sortedCardRows = useMemo(() => {
    if (!cardsMode || !cardSort) return rows;
    const field = fieldByKey.get(cardSort.key);
    const dataType = cardSort.key === "__id" ? "integer" : field?.dataType ?? "text";
    // A link sorts by what its row is called, as the cards show it.
    const valueOf = (row: GridRow) => cardSort.key === "__id" ? row.__id
      : field?.isLink ? row[linkLabelKey(field.dataKey)] || row[field.dataKey] || ""
      : field?.fixedCurrency ?? row[cardSort.key] ?? "";
    return [...rows].sort((a, b) => {
      if ((a.__new === "true") !== (b.__new === "true")) return a.__new === "true" ? -1 : 1;
      const left = valueOf(a);
      const right = valueOf(b);
      const order = compareCanonical(left, right, dataType);
      // Empty values stay last in either direction.
      return left === "" || right === "" || cardSort.direction === "asc" ? order : -order;
    });
  }, [cardsMode, cardSort, rows, fieldByKey]);
  const keptNew = kept.find((edits) => edits.row.kind === "new");
  const cardItems = useMemo<RecordCardItem[]>(() => {
    if (!cardsMode) return [];
    const references = (field: FieldDefinition) => field.catalogReference ? catalogReferenceChoices(pricingCatalog.tables, field.catalogReference) : null;
    // What the grid's cell shows for the value.
    const cardValue = (row: GridRow, field: FieldDefinition): string => {
      const issue = gridIssue(row, field.dataKey);
      if (issue) return issue;
      const raw = field.fixedCurrency ?? row[field.dataKey] ?? "";
      if (field.dataType === "exchange_rate_mode") return raw ? tr(rateModeLabelKey(raw)) : "";
      const choices = references(field);
      if (choices) return raw ? choices.find((choice) => choice.value === raw)?.label ?? tr("pricing-selection-unavailable") : "";
      if (field.isLink) {
        const baseline = baselineRef.current.get(row.__key);
        return (baseline?.[field.dataKey] === raw && baseline?.[linkLabelKey(field.dataKey)]) || raw;
      }
      return formatFieldValue(raw, field.dataType);
    };
    const shownFields = fields.filter((field) => !hiddenColumns.has(field.dataKey) && !field.dataKey.startsWith("__"));
    const titleFields = displayColumns.flatMap((column) => fieldByKey.get(column) ?? []);
    const cellErrorByRow = new Map<string, string>();
    for (const [key, message] of cellErrors) {
      const rowKey = key.slice(0, key.indexOf(":"));
      if (!cellErrorByRow.has(rowKey)) cellErrorByRow.set(rowKey, message);
    }
    const describe = (row: GridRow, unsaved: boolean, error: string | undefined): RecordCardItem => {
      const titled = titleFields.map((field) => ({ field, value: cardValue(row, field) })).filter((entry) => entry.value.trim() !== "");
      const fallback = titled.length > 0 ? undefined
        : shownFields.map((field) => ({ field, value: cardValue(row, field) })).find((entry) => entry.value.trim() !== "");
      const inTitle = new Set((fallback ? [fallback] : titled).map((entry) => entry.field.dataKey));
      const body: RecordCardItem["fields"] = [];
      for (const field of shownFields) {
        if (body.length >= CARD_FIELDS) break;
        if (inTitle.has(field.dataKey)) continue;
        const value = cardValue(row, field);
        if (value.trim() !== "") body.push({ key: field.dataKey, label: field.originalDisplayName, value });
      }
      const id = row.__new === "true" ? "" : row.__id;
      const title = titled.length > 0 ? titled.map((entry) => entry.value).join(" · ")
        : fallback?.value ?? (id ? `#${id}` : tr("record-state-new"));
      return { key: row.__key, id, title, fields: body, unsaved, error };
    };
    const items = sortedCardRows.slice(0, cardLimit).map((row) => describe(row,
      dirtyKeys.has(row.__key) || kept.some((edits) => sameRow(edits.row, rowKeyOf(row))),
      rowErrors.get(row.__key) ?? scriptErrors.get(row.__key) ?? cellErrorByRow.get(row.__key)));
    // The table's one kept new entry waits in the form; its card leads the list.
    if (keptNew && !rows.some((row) => row.__new === "true")) {
      const draft = { ...blankRow("__kept-new", fields), ...keptNew.draft.values };
      items.unshift(describe(draft, true, undefined));
    }
    return items;
  }, [cardsMode, sortedCardRows, cardLimit, rows, fields, fieldByKey, hiddenColumns, displayColumns, dirtyKeys, kept, keptNew, rowErrors, scriptErrors, cellErrors, pricingCatalog.tables, dateOrder]);
  const cardShown = Math.min(cardLimit, sortedCardRows.length);
  const cardTotal = Math.max(totalCount, rows.length);
  const cardCountLabel = (cardTotal > cardShown
    ? tr("record-grid-loaded-of", { loaded: cardShown, total: cardTotal })
    : tr("record-grid-records", { count: cardShown }))
    + (totalCount > GRID_LIMIT ? ` · ${tr("record-grid-first-limit", { limit: GRID_LIMIT.toLocaleString() })}` : "");
  const cardSortOptions = useMemo(() => [
    { key: "__id", label: "ID" },
    ...fields.filter((field) => !field.dataKey.startsWith("__") && !field.fixedCurrency).map((field) => ({ key: field.dataKey, label: field.originalDisplayName })),
  ], [fields]);
  const openCard = (item: RecordCardItem) => {
    if (item.id) onOpenForm(item.id);
    else onNewRecord?.();
  };
  // The cards cannot show a row's edits, so an edited row keeps the table until it is saved or discarded.
  const switchMobileMode = (next: "cards" | "table") => {
    if (next === mobileMode) return;
    const blocked = tr("msg-unsaved-changes-save-or-discard-first");
    if (next === "cards") {
      gridRef.current?.api?.stopEditing();
      if (dirtyKeysRef.current.size > 0 || heldEdits()) { setError(blocked); return; }
    }
    setError((current) => current === blocked ? "" : current);
    setMobileMode(next);
  };
  const submitSearch = () => {
    if (loading || dirtyKeys.size > 0) return;
    // The keyboard goes away so the results have the screen.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    void loadRows(query);
  };
  const clearSearch = () => {
    setQuery("");
    if (loadedQueryRef.current !== "" && !loading && dirtyKeys.size === 0) void loadRows("");
  };

  return (
    <section
      className={isPhone
        // Phones: the pane's whole height, with the cards or the grid as its one scrolling area.
        ? "record-grid-view flex min-h-0 flex-1 flex-col overflow-hidden bg-card"
        : "record-grid-view flex min-h-[640px] flex-col overflow-hidden rounded-lg border bg-card shadow-sm max-md:min-h-0 max-md:rounded-none max-md:border-x-0 max-md:shadow-none"}
      data-dirty={dirtyKeys.size > 0 ? "true" : undefined}
    >
      <CurrencySourceNotice notice={currencyNotice} onClose={() => setCurrencyNotice(null)} />
      {isPhone ? (
        <div className="flex shrink-0 flex-col gap-2 border-b bg-card px-3 py-2">
          <form
            role="search"
            className="relative"
            onSubmit={(event) => {
              event.preventDefault();
              submitSearch();
            }}
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              enterKeyHint="search"
              className="h-11 pl-9 pr-11 text-[max(1rem,16px)]"
              placeholder={tr("record-grid-search-placeholder")}
              aria-label={tr("record-grid-search")}
            />
            {query && (
              <Button type="button" variant="ghost" size="icon" className="absolute right-0 top-0 size-11 text-muted-foreground"
                aria-label={tr("record-columns-clear-search")} title={tr("record-columns-clear-search")}
                disabled={loading || dirtyKeys.size > 0} onClick={clearSearch}>
                <X />
              </Button>
            )}
          </form>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {cardsMode ? (
              <RecordSortSheet className="h-11 shrink-0" options={cardSortOptions} sort={cardSort}
                onSortChange={(next) => { setCardSort(next); setCardLimit(CARD_BATCH); }} />
            ) : (
              <Button
                variant="outline"
                size="icon"
                className="size-11 shrink-0"
                aria-label={density === "compact" ? tr("record-grid-compact") : tr("record-grid-comfortable")}
                title={density === "compact" ? tr("record-grid-compact") : tr("record-grid-comfortable")}
                onClick={() => setDensity((value) => value === "compact" ? "comfortable" : "compact")}
              >
                <SlidersHorizontal />
              </Button>
            )}
            <RecordColumnsMenu fields={fields} triggerClassName="h-11" isPhone
              hiddenColumns={hiddenColumns}
              onToggleColumn={handleToggleColumn}
              onSetColumnsVisible={handleSetColumnsVisible}
              onShowOnlyColumns={handleShowOnlyColumns}
              savedFilter={savedColumnsSummary ? {
                enabled: savedColumnsSummary.enabled,
                visibleCount: savedColumnsSummary.visibleCount,
                onEnabledChange: handleSavedFilterEnabled,
                onReset: handleResetSavedColumns,
              } : null}
              activeDataKey={cardsMode ? undefined : focusedField?.dataKey}
              onSelectField={cardsMode ? undefined : (index) => { const field = fields[index]; if (field) focusGridColumn(field.dataKey); }} />
            <div role="group" className="inline-flex shrink-0 overflow-hidden rounded-md border">
              {(["cards", "table"] as const).map((mode) => (
                <Button key={mode} type="button" variant={mobileMode === mode ? "secondary" : "ghost"} size="icon" className="size-11 rounded-none"
                  aria-pressed={mobileMode === mode}
                  aria-label={mode === "cards" ? tr("record-grid-mode-cards") : tr("record-grid-mode-table")}
                  title={mode === "cards" ? tr("record-grid-mode-cards") : tr("record-grid-mode-table")}
                  onClick={() => switchMobileMode(mode)}>
                  {mode === "cards" ? <LayoutList /> : <Table2 />}
                </Button>
              ))}
            </div>
            <Button type="button" variant="outline" size="icon" className="ml-auto size-11 shrink-0"
              aria-label={tr("record-grid-refresh")} title={tr("record-grid-refresh")} aria-busy={loading || saving}
              disabled={loading || saving || dirtyKeys.size > 0}
              onClick={() => void loadRows(query, true)}>
              <RefreshIcon busy={loading || saving} />
            </Button>
            <Button
              size="sm"
              className="h-11 shrink-0"
              onClick={cardsMode ? onNewRecord : addRow}
              disabled={loading || saving || !canInsert || dirtyKeys.size > 0 || (cardsMode && !onNewRecord)}
              title={!checkingAccess && !canInsert ? tr("record-permission-insert-required") : undefined}
            >
              <Plus />
              <span className="max-[22rem]:sr-only">{tr("record-grid-new-row")}</span>
            </Button>
          </div>
        </div>
      ) : (
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2 max-md:px-2">
        <form
          className="flex min-w-[220px] flex-1 items-center gap-1.5 max-md:min-w-0 max-md:basis-full"
          onSubmit={(event) => {
            event.preventDefault();
            void loadRows(query);
          }}
        >
          <div className="relative min-w-[180px] flex-1 sm:max-w-sm max-md:min-w-0 max-md:max-w-none">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-8 pl-8 max-md:h-10"
              placeholder={tr("record-grid-search-placeholder")}
              aria-label={tr("record-grid-search")}
            />
          </div>
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="h-8 max-md:h-10"
            disabled={loading || dirtyKeys.size > 0}
          >
            {tr("record-grid-search")}
          </Button>
        </form>

        <RecordColumnsMenu fields={fields} triggerClassName="h-8 max-md:h-10" isPhone={isPhone}
          hiddenColumns={hiddenColumns}
          onToggleColumn={handleToggleColumn}
          onSetColumnsVisible={handleSetColumnsVisible}
          onShowOnlyColumns={handleShowOnlyColumns}
          savedFilter={savedColumnsSummary ? {
            enabled: savedColumnsSummary.enabled,
            visibleCount: savedColumnsSummary.visibleCount,
            onEnabledChange: handleSavedFilterEnabled,
            onReset: handleResetSavedColumns,
          } : null}
          activeDataKey={focusedField?.dataKey}
          onSelectField={(index) => { const field = fields[index]; if (field) focusGridColumn(field.dataKey); }} />

        <Button
          variant="outline"
          size="sm"
          className="h-8 max-md:h-10"
          onClick={() => setDensity((value) => value === "compact" ? "comfortable" : "compact")}
        >
          <SlidersHorizontal />
          {" "}
          {density === "compact" ? tr("record-grid-compact") : tr("record-grid-comfortable")}
        </Button>
        <Button
          size="sm"
          className="h-8 max-md:ml-auto max-md:h-10"
          onClick={addRow}
          disabled={loading || saving || !canInsert || dirtyKeys.size > 0}
          title={!checkingAccess && !canInsert ? tr("record-permission-insert-required") : undefined}
        >
          <Plus />
          {" "}
          {tr("record-grid-new-row")}
        </Button>
      </div>
      )}

      {error && (<ErrorAlert>{error}</ErrorAlert>
      )}
      {!cardsMode && !checkingAccess && (!canInsert || !canUpdate) && (
        <div className="border-b bg-warning-surface px-3 py-2 text-xs text-warning-surface-foreground">
          {[!canInsert ? tr("record-permission-insert-required") : "", !canUpdate ? tr("record-permission-update-required") : ""].filter(Boolean).join(
            " "
          )}
        </div>
      )}
      {!cardsMode && focusedIssue && <p role="status" className="border-b bg-warning-surface px-3 py-2 text-sm text-warning-surface-foreground">
        {focusedIssue}
      </p>}
      {!cardsMode && (selectedError || selectedCellErrors.length > 0) && (
        <div className="border-b bg-warning-surface px-3 py-2 text-xs text-warning-surface-foreground">
          {selectedError && tr("record-grid-row-error", { row: selectedRow?.__id || tr("record-state-new"), message: selectedError })}
          {selectedCellErrors.length > 0 && (
            <ul className="max-h-[7.5rem] overflow-y-auto overscroll-contain">
              {selectedCellErrors.map((cellError) => (
                <li key={cellError.dataKey}>
                  <button type="button" className="flex min-h-11 w-full min-w-0 items-center gap-1.5 text-left active:underline"
                    onClick={() => focusCellError(cellError.dataKey)}>
                    <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="shrink-0 font-medium">{fieldByKey.get(cellError.dataKey)?.originalDisplayName ?? cellError.dataKey}</span>
                    <span className="min-w-0 truncate">{cellError.message}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {dirtyKeys.size > 0 && <ModeChanges changes={rows.flatMap(row => {
        if (!row.__id || !dirtyKeys.has(row.__key)) return [];
        const baseline = baselineRef.current.get(row.__key);
        if (!baseline) return [];
        return pendingValueModes(fields, gridValueOverrides(row))
          .map(change => ({ ...change, id: row.__id }));
      })} />}
      {cardsMode ? (
        <RecordCardList
          key={`${loadedQueryRef.current}|${cardSort?.key ?? ""}:${cardSort?.direction ?? ""}`}
          items={cardItems}
          openedId={openedRecordId}
          loading={loading}
          emptyLabel={loadedQueryRef.current ? tr("msg-no-results") : tr("record-no-rows")}
          countLabel={cardCountLabel}
          hasMore={sortedCardRows.length > cardLimit}
          onLoadMore={() => setCardLimit((limit) => limit + CARD_BATCH)}
          onOpen={openCard}
        />
      ) : (
      <div className={isPhone ? "relative min-h-0 flex-1" : "h-[calc(100dvh-15rem)] min-h-[360px] flex-1 max-md:h-[calc(100dvh-17rem)] max-md:min-h-[16rem]"}>
        <AgGridReact<GridRow>
          ref={gridRef}
          // On phones the grid fills its flexed box exactly, so the page itself never scrolls.
          containerStyle={isPhone ? PHONE_GRID_STYLE : undefined}
          // Column names such as "C.Skladu" are plain keys, not paths into nested objects.
          suppressFieldDotNotation
          theme={gridTheme}
          rowData={rows}
          columnDefs={columnDefs}
          // Touch drags scroll the grid instead of moving or resizing columns.
          defaultColDef={{ resizable: !isPhone, suppressHeaderMenuButton: false, ...(isPhone ? { suppressMovable: true } : {}),
            suppressKeyboardEvent: (params: SuppressKeyboardEventParams<GridRow>) => {
              // Like the form, a letter never starts typing into a value: editing begins with the edit keys.
              const event = params.event;
              if (!params.editing) return claimsKey(event) || (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey);
              // Leaving insert keeps what was typed, like the form; the grid's own Escape would throw it away.
              if (event.type !== "keydown" || actionIn(event, "ins", "general", "global") !== "exit") return false;
              event.preventDefault();
              params.api.stopEditing(false);
              return true;
            } }}
          // A long press on a phone scrolls rather than starting a text selection.
          enableCellTextSelection={!isPhone}
          ensureDomOrder
          getRowId={(params) => params.data.__key}
          animateRows={false}
          undoRedoCellEditing
          // Phones have no Helix keys to start an edit, so a tap edits the cell directly;
          // on desktop a click only selects, leaving editing to the keybindings.
          singleClickEdit={isPhone}
          stopEditingWhenCellsLoseFocus
          rowSelection={{ mode: "singleRow", checkboxes: false, enableClickSelection: true }}
          loading={loading}
          onCellValueChanged={handleCellChange}
          onColumnVisible={(event: ColumnVisibleEvent<GridRow>) => {
            if (!USER_COLUMN_VISIBLE_SOURCES.has(event.source)) return;
            const changed = event.columns ?? (event.column ? [event.column] : []);
            const shownKeys: string[] = [];
            const hiddenKeys: string[] = [];
            for (const column of changed) {
              const colId = column.getColId();
              if (colId === "__rowNumber" || colId === "__id") continue;
              if (column.isVisible()) shownKeys.push(colId);
              else hiddenKeys.push(colId);
            }
            if (shownKeys.length === 0 && hiddenKeys.length === 0) return;
            let next = readGridColumnsPreference(columnsStorageKey);
            if (shownKeys.length > 0) next = setGridColumnsVisible(next, fieldKeys, shownKeys, true);
            if (hiddenKeys.length > 0) next = setGridColumnsVisible(next, fieldKeys, hiddenKeys, false);
            writeGridColumnsPreference(columnsStorageKey, next);
          }}
          onRowClicked={(event: RowClickedEvent<GridRow>) => event.data && setSelectedKey(event.data.__key)}
          onCellEditingStarted={placeInsertCaret}
          onCellFocused={(event: CellFocusedEvent<GridRow>) => {
            const key = event.rowIndex === null ? undefined : event.api.getDisplayedRowAtIndex(event.rowIndex)?.data?.__key;
            if (key) setSelectedKey(key);
            const colId = typeof event.column === "string" ? event.column : event.column?.getColId() ?? null;
            setFocusedFieldKey(colId === "__rowNumber" || colId === "__id" ? null : colId);
          }}
          getRowClass={(params) => {
            if (!params.data) return undefined;
            return [
              rowErrors.has(params.data.__key) ? "record-grid-row-error" : "",
              dirtyKeys.has(params.data.__key) ? "record-grid-row-dirty" : "",
              openedRecordId && params.data.__id === openedRecordId ? "record-grid-row-opened" : "",
            ].filter(
              Boolean
            ).join(
              " "
            ) || undefined;
          }}
        />
      </div>
      )}

      {!cardsMode && (
      <footer className="flex min-h-11 flex-wrap items-center gap-2 border-t bg-muted px-3 py-2 text-xs max-md:px-2">
        <span className="text-muted-foreground">
          {loadedLabel}
          {totalCount > GRID_LIMIT ? ` · ${tr("record-grid-first-limit", { limit: GRID_LIMIT.toLocaleString() })}` : ""}
        </span>
        {dirtyKeys.size > 0 && (
          <span className="font-medium text-warning-text">
            {tr("record-grid-modified", { count: dirtyKeys.size })}
          </span>
        )}
        {focusedField && focusedSummary && (
          <>
            {/* Phones keep the footer one height as cells are tapped; the details button holds the summary. */}
            {!isPhone && <FieldSummary className="flex-1 border-l pl-2 text-muted-foreground" name={focusedField.originalDisplayName} summary={focusedSummary} script={focusedField.columnInfo?.script?.script} />}
            {selectedRow && acceptsOverride(focusedField)
              && !focusedField.isComputed && !validations[focusedFieldIndex]?.locked && !isKept(selectedRow)
              && !conversionInputLocked(fields, focusedField, key => selectedRow[key] ?? "")
              && (selectedRow.__new === "true" ? canInsert : canUpdate && scriptApplies(focusedField.columnInfo?.script?.applies_after_id, selectedRow.__id))
              && (dirtyKeys.size === 0 || dirtyKeys.has(selectedRow.__key)) && (
              <Button type="button" variant="outline" size="sm" disabled={saving || loading}
                onClick={() => applyGridEdit({ ...selectedRow }, focusedFieldIndex, selectedRow[focusedField.dataKey], hasManualValue(focusedOverride))}>
                {hasManualValue(focusedOverride)
                  ? focusedField.linkedValue?.overridable ? tr("record-copied-reset") : tr("record-script-reset")
                  : tr("record-keep-manual")}
              </Button>
            )}
            <FieldDetailsPopover field={focusedField} fields={fields}
              valuesByKey={selectedValuesByKey} linkDisplayByKey={selectedLinkLabels} modifiedKeys={selectedModifiedKeys}
              override={hasManualValue(focusedOverride) ? focusedOverride : null}
              onJumpToField={focusGridColumn} />
          </>
        )}
        <div className="ml-auto flex items-center gap-1.5 max-md:flex-wrap max-md:justify-end">
          {!isPhone && (
            <RefreshButton
              label={tr("record-grid-refresh")}
              loading={loading || saving}
              disabled={dirtyKeys.size > 0}
              onRefresh={() => loadRows(query, true)}
            />
          )}
          <Button
            variant="outline"
            size="sm"
            className={isPhone ? "h-11" : "h-7 max-md:h-9"}
            disabled={!selectedRow?.__id || dirtyKeys.size > 0}
            onClick={() => selectedRow?.__id && onOpenForm(selectedRow.__id)}
          >
            <ExternalLink />
            {" "}
            {tr("record-grid-open-form")}
          </Button>
          {dirtyKeys.size > 0 && (
            <Button variant="ghost" size="sm" className={isPhone ? "h-11" : "h-7 max-md:h-9"} disabled={saving} onClick={discardChanges}>
              {tr("common-discard")}
            </Button>
          )}
          {(metadataRef.current?.hasConversion || (metadataRef.current?.currencySources ?? []).length > 0) && (
            <RecordConversionDialog profile={profile} table={table} recordId="" disabled={dirtyKeys.size === 0 || saving}
              saveError={error} openRequest={rateChoiceRequest} onSave={() => saveChanges()} />
          )}
          <Button
            size="sm"
            className={isPhone ? "h-11" : "h-7 max-md:h-9"}
            disabled={dirtyKeys.size === 0 || saving}
            onClick={() => void saveChanges()}
          >
            {saving ? tr("record-grid-saving") : tr("record-grid-save-changes")}
          </Button>
        </div>
      </footer>
      )}
    </section>
  );
}
