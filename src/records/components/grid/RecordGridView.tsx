import { useProtection } from "../../protection/useProtection";
import { choosesOwner, lineOwner, type Subject } from "../../protection/model";
import { useRecordStatus } from "../RecordLifecycle";
import { deletionBlockers, DeletionReview } from "../DeletionReview";
import { requestConfirm } from "@/shared/utils/confirmService";
import { readRowRevision, type RowRevision } from "@/records/lib/rowRevision";
import { saveRecordWithReview } from "@/records/components/OwnerMoveReview";
import { canEditPosting, postingMenu, postingProtection, saveEnumPosting } from "@/records/enumPosting/save";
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
  type ValueGetterParams,
  type ColumnVisibleEvent,
  type RowClickedEvent,
  type SuppressKeyboardEventParams,
} from "ag-grid-community";
import { AlertCircle, ExternalLink, LayoutList, LockKeyhole, Plus, Search, SlidersHorizontal, SquareSplitHorizontal, Table2, X } from "lucide-react";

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
import { MessageDialog } from "@/shared/layout/MessageDialog";
import { useRecordNotices } from "@/records/lib/useRecordNotices";
import { buildRecordFieldDefinitions } from "@/records/lib/recordFields";
import { CurrencySourceNotice } from "@/modules/exchange_rates/components/CurrencySourceNotice";
import { currencySourcesOf, layOutMoneyFields, type CurrencySource } from "@/records/lib/moneyLayout";
import { useCurrencyCodes } from "@/modules/exchange_rates/useCurrencyCodes";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { allowedFieldValues } from "@/records/lib/fieldChoices";
import { catalogReferenceChoices } from "@/modules/pricing/lib/catalogReferences";
import { usePricingCatalog } from "@/modules/pricing/hooks/usePricingCatalog";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { fetchTableMetadata } from "@/records/lib/recordPrefetch";
import { clearDependentScriptFields, type FormTableScript } from "@/records/lib/scripts";
import { applyScriptUpdates, ComputedScriptRunner, acceptsOverride, isExchangeRateField, hasManualValue, initializeValueOverrides, markManualValue, overrideModeChanged, pendingValueModes, resetValueOverride, scriptPreviewInput, overrideWriteData, recordSaveInputs, type ValueOverrideState } from "@/records/lib/computedScripts";
import { ModeChanges } from "../LedgerChanges";
import { recordScriptPreviewBridge } from "@/records/lib/useComputedScripts";
import { diagnosticsFor, semanticKindFor } from "@/records/lib/semantics";
import { ensureRustChecks } from "@/records/lib/fieldChecks";
import { useConfirmRecordChanges, type DateToSave } from "@/records/components/confirmDatesOutsidePeriod";
import { resetFields } from "@/records/lib/overrideResets";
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
import { registerRecordBufferDiscardHandler } from "@/shared/utils/unsaved";
import { requestGridDiscard } from "./discard";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { reviewEnumPosting } from "@/records/enumPosting/confirm";
import { toast } from "sonner";
import { useAuth } from "@/auth/store";
import { useWorkspace } from "@/workspace/store";
import { recordSearchProfile } from "@/records/lib/searchProfile";
import { sameRow, type RowKey } from "@/records/lib/rowKey";
import { recordEditOwner } from "@/records/panes/editing";
import { EditingElsewhere } from "@/records/panes/EditingElsewhere";
import { besideRecord, isBesideKey } from "@/records/panes/openBeside";
import type { KeptEdits } from "@/records/buffers";
import { actionIn, claimsKey, registerActions } from "@/shared/keybindings/keybindings";
import { gridCanRefresh, pendingRecordRefresh, revisionAfterWrite } from "@/records/lib/recordRefresh";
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
import { useRecordScale } from "@/records/recordSize/recordSize";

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
  schemaRevision: number;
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
  onOpenForm: (recordId: string) => void;
  onSelectedRecordChange: (recordId: string) => void;
  /** The row being edited, which the form takes over. */
  onHeldRowChange: (row: RowKey | null) => void;
  /** Rows whose edits wait in their own tab; the grid leaves them alone. */
  kept: readonly KeptEdits[];
  canInsert: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  closedPeriod: boolean;
  ownerColumn?: string;
  lockedValues?: Record<string, string>;
  checkingAccess?: boolean;
  bufferKey: string;
  isActive: boolean;
  isVisible: boolean;
  initialMetadata?: RecordGridMetadata;
  /** Phones get the columns menu as a bottom sheet, and the rows as cards unless the table is chosen. */
  isPhone?: boolean;
  /** Opens a new record in the form; the card list's New button. */
  onNewRecord?: () => void;
};

const GRID_LIMIT = 2000;
/** Cards rendered per batch on phones; Load more adds the next batch. */
const CARD_BATCH = 50;
const GRID_STYLE = { position: "absolute", inset: 0 } as const;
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
  foregroundColor: "var(--foreground)",
  headerBackgroundColor: "var(--muted)",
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
  foregroundColor: "var(--foreground)",
  headerBackgroundColor: "var(--muted)",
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

function GridButtonLabel({ label, activeLabel, active }: { label: string; activeLabel: string; active: boolean }) {
  return (
    <span className="inline-grid justify-items-center">
      <span className="col-start-1 row-start-1">{active ? activeLabel : label}</span>
      <span aria-hidden="true" className="invisible col-start-1 row-start-1 select-none">{active ? label : activeLabel}</span>
    </span>
  );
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
  for (const field of fields) {
    row[field.dataKey] = data[field.dataKey] == null ? "" : String(data[field.dataKey]);
    const label = field.isLink ? linkDisplayValue(linkedRows[field.dataKey]?.row_display_values ?? []) : "";
    if (label) row[linkLabelKey(field.dataKey)] = label;
  }
  return row;
}

function gridValueOverrides(row: GridRow): ValueOverrideState {
  return row.__valueOverrides ? JSON.parse(row.__valueOverrides) : {};
}

function rowKeyOf(row: GridRow): RowKey {
  return row.__new === "true" ? { kind: "new" } : { kind: "record", id: row.__id };
}

function blankRow(key: string, fields: readonly FieldDefinition[]): GridRow {
  const row: GridRow = { __key: key, __id: "", __rowRevision: "0", __new: "true" };
  for (const field of fields) row[field.dataKey] = "";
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

export function RecordGridView({ profile, table, openedRecordId, onDirtyChange, onSaveStateChange, onOpenForm, onSelectedRecordChange, onHeldRowChange, kept, canInsert, canUpdate, canDelete, closedPeriod, ownerColumn, lockedValues, checkingAccess = false, bufferKey, isActive, isVisible, initialMetadata, isPhone = false, onNewRecord }: Props) {
  const dateOrder = useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const auth = useAuth();
  const gridRef = useRef<AgGridReact<GridRow>>(null);
  const baselineRef = useRef(new Map<string, GridRow>());
  const createOperations = useRef(new Map<string, SaveOperation>());
  const rowsRef = useRef<GridRow[]>([]);
  const fieldsRef = useRef<FieldDefinition[]>([]);
  const metadataRef = useRef<{
    profile: string;
    ownerProfile: string;
    ownerColumn?: string;
    table: string;
    complete: boolean;
    fields: FieldDefinition[];
    validations: Array<FieldValidation | null>;
    scripts: FormTableScript[];
    interactions: TableInteractionRule[];
    moneyCurrencies: Record<string, MoneyCurrency>;
    currencySources: CurrencySource[];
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
  const [postingId, setPostingId] = useState<string>();
  const postingReviewOpen = !!postingId;
  const [editingId, setEditingId] = useState<string>();
  const workspaceProfile = useWorkspace(state => recordSearchProfile(profile, state.selectedProfile));
  const updateRecordBuffer = useWorkspace(state => state.updateRecordBuffer);
  const openRecordBeside = useWorkspace(state => state.openRecordBeside);
  const ownedElsewhere = useCallback((id: string) =>
    !!recordEditOwner(useWorkspace.getState().recordBuffers, profile, table, id, bufferKey), [profile, table, bufferKey]);
  const isFocused = useCallback(() => useWorkspace.getState().activeRecordBufferKey === bufferKey, [bufferKey]);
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
  const [declaredOwner, setDeclaredOwner] = useState<string>();
  const [blockers, setBlockers] = useState<{ id: string; data: Awaited<ReturnType<typeof deletionBlockers>> }>();
  const lineColumn = declaredOwner ?? ownerColumn;
  const [focusedFieldKey, setFocusedFieldKey] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const { error, setError, setSaveError, noticesOpen, setNoticesOpen } = useRecordNotices();
  const selected = rows.find(row => row.__key === selectedKey);
  const selectedSubject = selected && subjectOf(selected);
  const inspected = useRecordStatus(workspaceProfile, selectedSubject?.record.table ?? "", selectedSubject?.record.id ?? "",
    selected?.__rowRevision ?? "0", recordDataRevision, 180);
  const protection = useProtection(workspaceProfile, table, JSON.stringify([auth.serverId, auth.userId, bufferKey, isActive]), inspected, setError);
  const focusedKey = useRef("");
  const pendingCell = useRef<{ row: string; column: string } | null>(null);
  function focusRow(key: string) {
    if (focusedKey.current !== key && !pendingCell.current && !dirtyKeysRef.current.size) protection.drop();
    focusedKey.current = key;
    setSelectedKey(key);
  }
  function subjectOf(row: GridRow): Subject | null {
    if (row.__id) return { kind: "update", record: { profile: workspaceProfile, table, id: row.__id } };
    const owner = lineOwner(workspaceProfile, lineColumn, fields, row);
    return owner && { kind: "insert", record: owner };
  }
  function guardCell(row: GridRow, key: string, resume: () => void, bulk = false) {
    const available = () => {
      if (!closedPeriod) return true;
      setError(tr("accounting-closed-for-posting"));
      return false;
    };
    const subject = subjectOf(row);
    return !choosesOwner(subject, [key], lineColumn) && protection.intercept(subject, [key],
      () => { if (isFocused() && !ownedElsewhere(row.__id) && !savingRef.current && available()) resume(); }, bulk || closedPeriod)
      || !available();
  }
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
  const confirmRecordChanges = useConfirmRecordChanges(profile, bufferKey, isActive);
  dirtyKeysRef.current = dirtyKeys;
  const loadingRef = useRef(loading);
  loadingRef.current = loading;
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
    valueOverrides: gridValueOverrides(row),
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
    // AG Grid's select editor and its list use the base font, independently of cell text.
    fontSize: "calc(1rem * var(--record-scale, 1))",
    dataFontSize: { ref: "fontSize" },
    headerFontSize: { ref: "fontSize" },
    rowHeight: `calc(${density === "compact" ? "2.125rem" : "2.75rem"} * var(--record-scale, 1))`,
    headerHeight: `calc(${density === "compact" ? "2.25rem" : "2.625rem"} * var(--record-scale, 1))`,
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
        const { structure, details, scripts, rawValidations, columnInfo, interactions, moneyCurrencies, complete } = !refreshMetadata && handed?.profile === profile && handed.table === table && handed.schemaRevision === schemaRevisionAtStart
          ? { ...handed, complete: true }
          : await fetchTableMetadata(session, schemaRevisionAtStart, profile, profile, table, { force: refreshMetadata });
        const columns: any[] = structure?.columns ?? structure?.table_structure?.columns ?? [];
        const tableDetail = (details?.tables ?? []).find((candidate: any) => candidate.name === table);
        const ownerProfile = tableDetail?.global ? tableDetail.profile_name ?? tableDetail.profileName ?? profile : profile;
        const behaviors: Record<string, any> = tableDetail?.column_behaviors ?? tableDetail?.columnBehaviors ?? {};
        const protectedFields = new Set<string>(
          (tableDetail?.columns ?? columns)
            .filter((column: any) => !!(column.quantity_ledger ?? column.quantityLedger) || !!behaviors[column.name]?.generated_from?.includes("."))
            .map((column: any) => column.name),
        );
        const nextFields = layOutMoneyFields(buildRecordFieldDefinitions(columns, details, table, scripts, columnInfo).filter((field) => !field.childReference).map((field) => protectedFields.has(field.dataKey) && !isExchangeRateField(field)
          ? { ...field, isComputed: true, displayName: `${field.originalDisplayName} ${tr("gui-auto")}` }
          : field), structure);
        const nextValidations = buildFormValidationSet(nextFields, rawValidations).perField;
        const displayColumns: string[] = tableDetail?.row_display_columns ?? tableDetail?.rowDisplayColumns ?? [];
        const accountingTable = accountingTables(details, profile).find((candidate) => candidate.name === table);
        const postingDateColumn = accountingTable?.kind === "posting" ? accountingTable.accountingDateColumn : undefined;
        return { profile, ownerProfile, ownerColumn: tableDetail?.owner_link_column, table, complete, fields: nextFields, validations: nextValidations, scripts, interactions, moneyCurrencies, currencySources: currencySourcesOf(structure), displayColumns, global: Boolean(tableDetail?.global), postingDateColumn };
      };
      const [metadata, searchResponse] = await Promise.all([
        loadMetadata(),
        recordsApi.searchTable(profile, table, textQuery.trim(), GRID_LIMIT),
      ]);
      if (loadGeneration !== loadGenerationRef.current) return;
      if (silent && !gridCanRefresh({ dirtyRows: dirtyKeysRef.current.size, editingCells: gridRef.current?.api?.getEditingCells()?.length ?? 0, saving: savingRef.current, loading: false })) return;
      const { fields: nextFields, validations: nextValidations } = metadata;
      const serverRows = (searchResponse?.hits ?? []).map((hit: any) => {
        const row = rowFromHit(hit, nextFields);
        const snapshot = { fields: nextFields, values: nextFields.map((field) => row[field.dataKey]), valueOverrides: {} };
        initializeValueOverrides(snapshot, metadata.scripts, hit);
        row.__valueOverrides = JSON.stringify(snapshot.valueOverrides);
        return row;
      });
      const nextRows: GridRow[] = [...serverRows];
      const nextBaselines = new Map(serverRows.map((row) => [row.__key, { ...row }]));
      metadataRef.current = metadata.complete ? metadata : null;
      updateRecordBuffer(bufferKey, { ownerProfile: metadata.ownerProfile });
      baselineRef.current = nextBaselines;
      setFields(nextFields);
      setDeclaredOwner(metadata.ownerColumn);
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
      if (!silent || !nextRows.some(row => row.__key === focusedKey.current)) focusRow("");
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
  }, [profile, table, query, onSaveStateChange, session, bufferKey, updateRecordBuffer]);

  // Only an applied load acknowledges a revision. Closing the review retries pending changes.
  useEffect(() => {
    const pending = pendingRecordRefresh(recordDataRevision, lastSeenDataRevisionRef.current, schemaRevision, lastSeenSchemaRevisionRef.current);
    if (!isVisible || !pending || savingRef.current) return;
    if (!gridCanRefresh({ dirtyRows: dirtyKeys.size, editingCells: gridRef.current?.api?.getEditingCells()?.length ?? 0, saving, loading, confirmOpen: postingReviewOpen })) return;
    void loadRows(loadedQueryRef.current, pending === "schema", { silent: true });
    // loadRows changes with the search text, which must not reload by itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible, recordDataRevision, schemaRevision, dirtyKeys.size, saving, loading, postingReviewOpen, editingId]);

  useEffect(() => {
    void loadRows("", false);
    // Query is deliberately not a dependency: changing the text box does not fetch until submitted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, table]);

  const discardChanges = useCallback(() => {
    currencyGeneration.current += 1;
    setCurrencyNotice(null);
    protection.drop();
    gridRef.current?.api?.stopEditing(true);
    setRows([...baselineRef.current.values()].map((row) => ({ ...row })));
    setDirtyKeys(new Set());
    setCellErrors(new Map());
    setRowErrors(new Map());
    setError("");
    onSaveStateChange(false, "");
  }, [onSaveStateChange, protection.session]);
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
  const heldId = heldRow?.__id;
  useLayoutEffect(() => {
    const dirty = heldId !== undefined;
    // An empty ID belongs to an unsaved grid row and must not lock the last form row.
    updateRecordBuffer(bufferKey, { editingId: postingId ?? editingId, gridEditId: heldId ?? postingId, dirty });
    onHeldRowChange(!dirty ? null : heldId ? { kind: "record", id: heldId } : { kind: "new" });
    onDirtyChange(dirty);
  }, [bufferKey, editingId, heldId, postingId, onHeldRowChange, onDirtyChange, updateRecordBuffer]);
  useEffect(() => () => {
    onDirtyChange(false);
    onSelectedRecordChange("");
  }, [onDirtyChange, onSelectedRecordChange]);
  const centeredOpenedRow = useRef(false);
  useEffect(() => {
    centeredOpenedRow.current = false;
  }, [openedRecordId, cardsMode]);
  useEffect(() => {
    if (!isActive || cardsMode || !openedRecordId || centeredOpenedRow.current || rows.length === 0) return;
    const frame = requestAnimationFrame(() => {
      const api = gridRef.current?.api;
      if (!api || !isFocused()) return;
      let openedRowIndex: number | null = null;
      api.forEachNode((node) => {
        if (node.data?.__id === openedRecordId) openedRowIndex = node.rowIndex;
      });
      if (openedRowIndex === null) return;
      api.ensureIndexVisible(openedRowIndex, "middle");
      centeredOpenedRow.current = true;
      // The cursor starts on the record the form was showing.
      const firstColumn = api.getAllDisplayedColumns()[1];
      if (firstColumn && !api.getFocusedCell() && !document.activeElement?.matches("input,textarea,[contenteditable]")) api.setFocusedCell(openedRowIndex, firstColumn);
    });
    return () => cancelAnimationFrame(frame);
  }, [openedRecordId, rows, isActive, cardsMode, isFocused]);

  const fieldIndexByKey = useMemo(() => new Map(fields.map((field, index) => [field.dataKey, index])), [fields]);

  const saveOption = useCallback(async (row: GridRow, field: FieldDefinition, option: string | null, beforeWrite: () => void) => {
    const key = field.dataKey;
    if (!row.__id || !field.enumPosting || option === row[key] || ownedElsewhere(row.__id)) return;
    setSaving(true);
    setError("");
    onSaveStateChange(true, "");
    let message = "";
    try {
      const saved = await saveEnumPosting(recordsApi, saveRecordWithReview, workspaceProfile, table, row.__id, row.__rowRevision,
        { column: key, state: row[key] ?? "", beforeWrite }, field.enumPosting, option, auth.timezone);
      if (!saved) return;
      session?.invalidateCounts();
      bumpRecordDataRevision();
      const baseline = baselineRef.current.get(row.__key);
      if (!baseline || fieldsRef.current !== fields) return;
      const change = { [key]: saved.record.data[key], __rowRevision: saved.revision };
      baselineRef.current.set(row.__key, { ...baseline, ...change });
      setRows(before => before.map(item => item.__key === row.__key ? { ...item, ...change } : item));
      lastSeenDataRevisionRef.current = revisionAfterWrite(lastSeenDataRevisionRef.current, useWorkspace.getState().recordDataRevision);
    } catch (error) {
      message = translateError(error);
      setSaveError(message);
    } finally {
      setCellErrors(before => {
        const next = new Map(before);
        const cell = `${row.__key}:${key}`;
        if (message) next.set(cell, message);
        else next.delete(cell);
        return next;
      });
      setSaving(false);
      onSaveStateChange(false, message);
    }
  }, [profile, workspaceProfile, table, fields, auth.timezone, session, bumpRecordDataRevision, onSaveStateChange, ownedElsewhere, setSaveError]);

  const guardGridAction = useActionGuard(session, auth.timezone, auth.permissions, bufferKey, isActive, profile, table, fields);
  const postOption = useCallback((row: GridRow, field: FieldDefinition, option: string | null) => {
    if (!isActive || savingRef.current || loadingRef.current || option === row[field.dataKey] || ownedElsewhere(row.__id)) return;
    return guardGridAction(async isCurrent => {
      const { __key: rowKey, __id: id, __rowRevision: revision } = row;
      const value = row[field.dataKey] ?? "";
      let target = row;
      let generation = loadGenerationRef.current;
      const sameCell = () => {
        const current = rowsRef.current.find(candidate => candidate.__key === rowKey);
        if (!current) return false;
        target = current;
        return isCurrent() && session?.isCurrent() === true && generation === loadGenerationRef.current && !loadingRef.current
          && fieldsRef.current.includes(field) && current.__id === id && current.__rowRevision === revision
          && (current[field.dataKey] ?? "") === value && !isKept(current) && !ownedElsewhere(id)
          && (!dirtyKeysRef.current.size || dirtyKeysRef.current.has(current.__key));
      };
      // stopEditing() can commit this cell during a grid save. Block the competing save.
      try {
        await reviewEnumPosting({
          profile, table, id, posting: field.enumPosting, value, option, permissions: auth.permissions, timezone: auth.timezone,
          schemaRevision: lastSeenSchemaRevisionRef.current, currentSchemaRevision: () => useWorkspace.getState().schemaRevision,
        }, sameCell, open => {
          if (open) generation = ++loadGenerationRef.current;
          savingRef.current = open;
          setPostingId(open ? id : undefined);
        }, beforeWrite => saveOption(target, field, option, beforeWrite));
      } catch (error) {
        if (isCurrent()) setSaveError(translateError(error));
        else toast.error(translateError(error));
      }
    });
  }, [guardGridAction, isActive, profile, table, auth.permissions, auth.timezone, saveOption, session, ownedElsewhere, setSaveError]);

  // AG Grid reapplies column sizes and order when definitions change. The setter
  // needs the latest active buffer without rebuilding columns on every tab switch.
  const postOptionRef = useRef(postOption);
  useLayoutEffect(() => { postOptionRef.current = postOption; }, [postOption]);

  const recordScale = useRecordScale((state) => state.scale);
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
      width: Math.round(52 * recordScale),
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
      width: Math.round((isPhone ? 68 : 92) * recordScale),
      minWidth: Math.round((isPhone ? 56 : 76) * recordScale),
      cellClass: "record-grid-id",
    };
    const dataColumns = fields.map((field): ColDef<GridRow> => {
      const type = field.dataType.toLowerCase();
      const validationIndex = fieldIndexByKey.get(field.dataKey) ?? -1;
      const posting = field.enumPosting;
      const menu = posting && canEditPosting(auth.permissions, profile, posting)
        ? postingMenu(posting, tr("record-post-reset")) : undefined;
      const choices = menu ? [...menu.keys()] : allowedFieldValues(validations[validationIndex])?.filter(v => !field.reservedOptions?.includes(v)) ?? (field.companySource ? ["", ...field.companySource.options.map((option) => option.value)] : field.currencyChoice ? ["", ...currencyCodes] : null);
      const references = field.catalogReference ? catalogReferenceChoices(pricingCatalog.tables, field.catalogReference) : null;
      const tag = fieldTagInfo(field);
      return {
        field: field.dataKey,
        headerName: field.originalDisplayName,
        ...(tag ? { headerTooltip: tag.title, headerComponentParams: { innerHeaderComponent: RecordGridHeaderLabel, innerHeaderComponentParams: { tag } } } : {}),
        ...(field.fixedCurrency ? { valueGetter: () => field.fixedCurrency } : {}),
        ...(posting || field.enumLabels ? { valueGetter: (params: ValueGetterParams<GridRow>) => {
          const state = params.data?.[field.dataKey] ?? "";
          return field.enumLabels?.[state] ?? posting?.choices?.find(c => c.state === state)?.value ?? state;
        } } : {}),
        hide: hiddenColumns.has(field.dataKey),
        minWidth: Math.round((type.includes("text") ? 180 : 130) * recordScale),
        flex: type.includes("text") ? 1.3 : 1,
        editable: (params) => !loadingRef.current && !savingRef.current && (posting ? !!menu && !!params.data?.__id && postingProtection(posting, params.data[field.dataKey] ?? "") !== "closed"
          : !field.isComputed && !field.dataKey.startsWith("__") && !validations[validationIndex]?.locked
            && (params.data?.__new === "true" ? canInsert && !lockedValues?.[field.dataKey] : canUpdate))
          && !!params.data && !isKept(params.data) && !ownedElsewhere(params.data.__id)
          && (dirtyKeysRef.current.size === 0 || dirtyKeysRef.current.has(params.data.__key)),
        valueSetter: posting ? params => {
          const option = menu?.get(params.newValue);
          if (option !== undefined) void postOptionRef.current(params.data, field, option);
          return false;
        } : undefined,
        filter: true,
        sortable: true,
        cellEditor: references || choices || type.includes("bool") ? "agSelectCellEditor" : field.isAccountNumber || temporalInputType(type) ? "agTextCellEditor" : undefined,
        cellDataType: field.isAccountNumber || temporalInputType(type) ? false : undefined,
        filterValueGetter: temporalInputType(type) ? (params) => formatFieldValue(String(params.data?.[field.dataKey] ?? ""), type) : undefined,
        cellEditorParams: menu ? ({ data }: { data?: GridRow }) => ({
          values: [...menu].filter(([, option]) => option !== null || !postingProtection(posting, data?.[field.dataKey] ?? "")).map(([label]) => label),
        }) : references ? { values: ["", ...references.map((choice) => choice.value)] } : choices ? { values: choices } : type.includes("bool") ? { values: ["", "true", "false"] } : temporalInputType(type) ? { useFormatter: true } : undefined,
        valueFormatter: references ? (params) => params.value ? references.find((choice) => choice.value === String(params.value))?.label ?? tr("pricing-selection-unavailable") : ""
          : field.isLink ? (params) => {
            // The label belongs to the id the row was loaded with; an edited link shows its id until saved.
            const baseline = params.data ? baselineRef.current.get(params.data.__key) : undefined;
            return (baseline?.[field.dataKey] === params.value && baseline?.[linkLabelKey(field.dataKey)]) || String(params.value ?? "");
          }
          : (params) => formatFieldValue(String(params.value ?? ""), type),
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
          return cellErrors.get(`${params.data.__key}:${field.dataKey}`)
            ?? (hasManualValue(override) ? tr("record-script-override-detail", { expected: formatFieldValue(override!.expected ?? "", type), actual: formatFieldValue(override!.actual ?? params.data[field.dataKey], type) }) : undefined)
            ?? (ownedElsewhere(params.data.__id) ? tr("record-pane-editing-elsewhere") : undefined)
            ?? (isKept(params.data) ? tr("msg-unsaved-changes-save-or-discard-first") : undefined)
            ?? (validationIndex >= 0 && validations[validationIndex]?.locked ? tr("record-grid-locked") : "");
        },
      };
    });
    return [rowNumber, idColumn, ...dataColumns];
  }, [auth.permissions, profile, canInsert, canUpdate, lockedValues, cellErrors, fieldIndexByKey, fields, hiddenColumns, validations, dateOrder, pricingCatalog.tables, currencyCodes, isPhone, recordScale, ownedElsewhere]);

  function handleCellChange(event: CellValueChangedEvent<GridRow>) {
    const row = event.data;
    const fieldKey = event.colDef.field;
    if (!row || !fieldKey) return;
    const fieldIndex = fieldIndexByKey.get(fieldKey);
    if (fieldIndex === undefined) return;
    const previous = String(event.oldValue ?? "");
    const value = row[fieldKey];
    // The editor already asked on entry. Its value can arrive after focus moved to another row.
    const pending = pendingCell.current;
    const fromEditor = pending?.row === row.__key && pending.column === fieldKey;
    if (fromEditor) pendingCell.current = null;
    if (!fromEditor && guardCell(row, fieldKey, () => {
      if (row[fieldKey] !== previous || !rowsRef.current.some(item => item.__key === row.__key)) return;
      row[fieldKey] = value;
      applyGridEdit(row, fieldIndex, previous);
      event.api.refreshCells({ rowNodes: [event.node], force: true });
    }, event.source === "fillHandle")) {
      row[fieldKey] = previous;
      event.api.refreshCells({ rowNodes: [event.node], force: true });
      return;
    }
    applyGridEdit(row, fieldIndex, previous);
    event.api.refreshCells({ rowNodes: [event.node], force: true });
  }

  function applyGridEdit(row: GridRow, fieldIndex: number, before: string, reset = false) {
    const fieldKey = fields[fieldIndex].dataKey;
    if (ownedElsewhere(row.__id) || isKept(row) || (dirtyKeysRef.current.size && !dirtyKeysRef.current.has(row.__key))) {
      row[fieldKey] = before;
      return;
    }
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
    const snapshot = scriptForm(row);
    if (reset) resetValueOverride(snapshot, fieldIndex);
    else markManualValue(snapshot, fieldIndex);
    row[fieldKey] = snapshot.values[fieldIndex];
    if (row[fieldKey] !== before) clearDependentScriptFields(snapshot, fieldIndex, tableScripts);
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
    // Undo and paste may dispatch another cell change before React commits the first one.
    dirtyKeysRef.current = changed ? new Set([row.__key]) : new Set();
    setDirtyKeys(dirtyKeysRef.current);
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
    const row: GridRow = { ...blankRow(key, fields), ...lockedValues };
    if (guardCell(row, "", addRow)) return;
    focusedKey.current = key;
    setRows((previous) => [row, ...previous]);
    setDirtyKeys((previous) => new Set(previous).add(key));
    setSelectedKey(key);
    requestAnimationFrame(() => {
      const api = gridRef.current?.api;
      if (!api || !isFocused()) return;
      api.ensureIndexVisible(0, "top");
      const firstEditable = editableFields(fields).find((field) => !hiddenColumns.has(field.dataKey) && !lockedValues?.[field.dataKey]);
      if (!firstEditable) return;
      // The cursor moves along, so Tab continues from the new row instead of from the row selected before.
      api.setFocusedCell(0, firstEditable.dataKey);
      api.startEditingCell({ rowIndex: 0, colKey: firstEditable.dataKey });
    });
  }

  async function saveChanges(): Promise<boolean> {
    if (!isActive || !isFocused() || savingRef.current) return false;
    for (const entry of scriptRunners.current.values()) entry.runner.cancel();
    scriptRunners.current.clear();
    gridRef.current?.api?.stopEditing();
    if (savingRef.current) return false;
    const pending = rowsRef.current.filter((row) => dirtyKeys.has(row.__key));
    if (pending.length === 0) return true;
    if (closedPeriod) { setError(tr("accounting-closed-for-posting")); return false; }
    if (pending.some(row => ownedElsewhere(row.__id))) return false;
    // Saving from here on, so a second save cannot start while the rows are checked or the dialog is open.
    savingRef.current = true;
    setSaving(true);
    setError("");
    onSaveStateChange(true, "");
    const failed = new Map<string, string>();
    let message = "";
    try {
      return await savePendingRows(pending, failed);
    } catch (error) {
      message = translateError(error);
      return false;
    } finally {
      savingRef.current = false;
      if (!message && failed.size) message = tr("record-grid-save-errors", { count: failed.size });
      setRowErrors(failed);
      setSaveError(message);
      setSaving(false);
      onSaveStateChange(false, message);
    }
  }

  async function savePendingRows(pending: GridRow[], failed: Map<string, string>): Promise<boolean> {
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
      const derived = fields.map((field) => field.isComputed || (acceptsOverride(field) && !hasManualValue(overrides[field.dataKey])));
      const validationError = validateFormBeforeSave(fields, values, validations.map((validation, index) => derived[index] ? null : validation))
        ?? fields.map((field, index) => derived[index] ? null : fieldError(field, values[index], validations[index])).find(Boolean)
        ?? null;
      if (validationError) {
        failed.set(row.__key, validationError);
        continue;
      }
      const baselineRow = baselineRef.current.get(row.__key);
      const payload = recordSaveInputs(scriptForm(row), fields.map((field) => baselineRow?.[field.dataKey] ?? ""),
        (index) => !!validations[index]?.locked);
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
          if (!isFocused()) return;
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
        const interactionResult = await runRecordInteractions({
          rules: interactionsRef.current,
          tableName: table,
          isNewRow: entry.row.__new === "true",
          fields,
          moneyCurrencies: moneyCurrenciesRef.current,
          valueOf,
          baselineOf: entry.row.__new === "true" ? undefined : baselineOf,
          rowLabel: rowName(entry.row),
        });
        if (interactionResult.status === "cancel") {
          focusGridCell(entry.row.__key, interactionResult.focusColumn);
          return false;
        }
      }
    }

    // A changed date outside the accounting period is allowed once the user confirms it, once for all rows
    // that passed their checks. Only submitted dates count; global tables have no period, and a posting
    // date outside it is a hard server error rather than a question.
    const { global, postingDateColumn } = periodCheckRef.current;
    const resets = ready.flatMap(({ row }) => row.__new === "true" ? [] : resetFields(table, row.__id, pendingValueModes(fields, gridValueOverrides(row))));
    const checkDates = !global && profile !== "global";
    if (checkDates || resets.length > 1) {
      const dates: Array<DateToSave & { rowKey: string; dataKey: string }> = !checkDates ? [] : ready.flatMap(({ row, payload }) => fields.flatMap((field) => {
        const value = acceptsOverride(field) && gridValueOverrides(row)[field.dataKey]?.intent === "manual"
          ? row[field.dataKey] : payload[field.dataKey];
        return value !== undefined && field.dataKey !== postingDateColumn && semanticKindFor(field.dataType) === "jiff-date"
          && isCanonicalDate(value) && value !== baselineRef.current.get(row.__key)?.[field.dataKey]
          ? [{ label: `${rowName(row)} · ${field.displayName}`, value, rowKey: row.__key, dataKey: field.dataKey }]
          : [];
      }));
      const declined = await confirmRecordChanges(dates, resets);
      if (declined !== null) {
        // Nothing is saved; the rows that failed their checks still show why.
        if (declined !== "cancel") focusGridCell(dates[declined].rowKey, dates[declined].dataKey);
        return false;
      }
    }

    for (const { row, payload } of ready) {
      if (ownedElsewhere(row.__id)) {
        failed.set(row.__key, tr("record-pane-editing-elsewhere"));
        continue;
      }
      try {
        const createOperation = row.__new === "true" ? saveOperation(createOperations.current.get(row.__key)) : null;
        if (createOperation) createOperations.current.set(row.__key, createOperation);
        const data = overrideWriteData(payload, scriptForm(row));
        const response = await protection.write(createOperation
          ? { kind: "insert", data, operation: createOperation }
          : { kind: "update", id: row.__id, data, revision: row.__rowRevision },
          fields, lineOwner(workspaceProfile, lineColumn, fields, row), null, pending.length > 1);
        if (!response) break;
        const id = response.inserted_id ?? row.__id;
        let committed: GridRow = { ...row, __id: id, __key: id, __new: "false" };
        const initOverrides = (source: any) => {
          const snapshot = { fields, values: fields.map((field) => committed[field.dataKey] ?? ""), valueOverrides: {} };
          initializeValueOverrides(snapshot, tableScripts, source);
          committed.__valueOverrides = JSON.stringify(snapshot.valueOverrides);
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
          committed.__rowRevision = readRowRevision(data.row_revision ?? data.rowRevision ?? response.row_revision ?? committed.__rowRevision);
        } catch {
          committed.__rowRevision = readRowRevision(response.row_revision ?? committed.__rowRevision);
        }
        createOperations.current.delete(row.__key);
        saved.set(row.__key, committed);
      } catch (saveError: any) {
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
      lastSeenDataRevisionRef.current = revisionAfterWrite(lastSeenDataRevisionRef.current, useWorkspace.getState().recordDataRevision);
    }
    setDirtyKeys(new Set(pending.filter((row) => !saved.has(row.__key)).map((row) => row.__key)));
    return saved.size === pending.length;
  }

  const selectedRow = selected;
  async function deleteLine(row: GridRow) {
    if (!canDelete || !row.__id || !isFocused() || savingRef.current || ownedElsewhere(row.__id) || dirtyKeysRef.current.size) return;
    const record = { profile: workspaceProfile, table, id: row.__id };
    if (protection.intercept({ kind: "delete", record }, [], () => void deleteLine(row))) return;
    if (closedPeriod) { protection.drop(); setError(tr("accounting-closed-for-posting")); return; }
    savingRef.current = true;
    setSaving(true);
    onSaveStateChange(true, "");
    try {
      const current = () => isFocused() && focusedKey.current === row.__key && !ownedElsewhere(row.__id);
      const data = await deletionBlockers(workspaceProfile, table, row.__id);
      if (!current()) return;
      if (data.restricted || data.groups.length) { setBlockers({ id: row.__id, data }); return; }
      if (!await requestConfirm({ title: tr("td-tab-delete"), description: table + " #" + row.__id + " · " + tr("gui-this-cannot-be-undone"),
        destructive: true, confirmLabel: tr("td-tab-delete") }) || !current()) return;
      if (!await protection.write({ kind: "delete", id: row.__id, revision: row.__rowRevision }, fields)) return;
      session?.invalidateCounts();
      bumpRecordDataRevision();
      await loadRows();
    } catch (cause) { setError(translateError(cause)); }
    finally { protection.drop(); savingRef.current = false; setSaving(false); onSaveStateChange(false, ""); }
  }
  const selectedOwner = useWorkspace(state => recordEditOwner(state.recordBuffers, profile, table, selectedRow?.__id ?? "", bufferKey));
  const focusedFieldIndex = focusedFieldKey === null ? -1 : fieldIndexByKey.get(focusedFieldKey) ?? -1;
  const focusedField = focusedFieldIndex < 0 ? null : fields[focusedFieldIndex] ?? null;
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
      if (!isFocused()) return;
      api.ensureColumnVisible(dataKey);
      api.setFocusedCell(rowIndex, dataKey);
    });
  };
  const openableId = loading ? "" : selectedRow?.__id ?? "";
  function openBeside(id: string) {
    const target = besideRecord(profile, table, id);
    if (target && isActive && isFocused() && !saving && !loading) openRecordBeside(target);
  }
  useEffect(() => onSelectedRecordChange(selectedRow?.__id ?? ""), [onSelectedRecordChange, selectedRow?.__id]);
  const insertAtEndRef = useRef<boolean | null>(null);
  // Save and discard keys do what the footer's buttons do.
  const keySaveRef = useRef(() => {});
  keySaveRef.current = () => { if (dirtyKeys.size > 0 && !saving) void saveChanges(); };
  const keyDiscardRef = useRef(() => {});
  keyDiscardRef.current = () => {
    if (!isActive || !dirtyKeys.size || savingRef.current || loadingRef.current) return;
    void guardGridAction(isCurrent => requestGridDiscard(profile, table, dirtyKeys.size,
      () => isCurrent() && dirtyKeysRef.current === dirtyKeys && !savingRef.current && !loadingRef.current,
      discardChanges));
  };
  // The grid's editor selects its whole value once attached; an insert key places the caret instead.
  const placeInsertCaret = () => {
    const atEnd = insertAtEndRef.current;
    insertAtEndRef.current = null;
    if (atEnd === null) return;
    window.setTimeout(() => {
      const input = document.activeElement;
      if (!isFocused() || !(input instanceof HTMLInputElement) || !input.closest(".ag-cell") || input.type !== "text") return;
      const at = atEnd ? input.value.length : 0;
      input.setSelectionRange(at, at);
    });
  };

  // Keymap motions over the cells; keys the keymap leaves alone stay with the grid.
  useEffect(() => {
    if (!isActive) return;
    const grid = () => loadingRef.current ? undefined : gridRef.current?.api;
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
      if (!isFocused()) return;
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
      const raw = field.fixedCurrency ?? row[field.dataKey] ?? "";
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
        ? "record-grid-view flex flex-col overflow-hidden bg-card"
        : "record-grid-view flex flex-col overflow-hidden rounded-lg border bg-card shadow-sm max-md:rounded-none max-md:border-x-0 max-md:shadow-none"}
      data-dirty={dirtyKeys.size > 0 ? "true" : undefined}
      onPasteCapture={event => {
        if (!(event.target instanceof Element) || !event.target.closest(".ag-root") ||
          event.target.closest("input, textarea, [contenteditable=true]")) return;
        const text = event.clipboardData.getData("text/plain").trimEnd();
        if (!/[\r\n]/.test(text)) return;
        event.preventDefault();
        event.stopPropagation();
        if (selectedRow && focusedField && guardCell(selectedRow, focusedField.dataKey, () => setError(tr("protection-bulk")), true)) return;
        setError(tr("protection-bulk"));
      }}
    >
      {isActive && blockers && <DeletionReview profile={workspaceProfile} table={table} id={blockers.id} initial={blockers.data}
        onClose={() => setBlockers(undefined)} onOpen={(child, id) => { useWorkspace.getState().openExactRecord(workspaceProfile, child, id); }} />}
      <CurrencySourceNotice notice={isActive ? currencyNotice : null} onClose={() => setCurrencyNotice(null)} />
      <MessageDialog
        open={isActive && noticesOpen}
        onOpenChange={setNoticesOpen}
        title={tr("record-buffer-save-failed")}
        titleClassName="text-destructive-text"
        description={error}
        descriptionClassName="whitespace-pre-wrap break-words text-foreground"
      >
        {noticesOpen && rows.map(row => {
          const message = rowErrors.get(row.__key);
          return message && <p key={row.__key} className="whitespace-pre-wrap break-words text-sm">
            {tr("record-grid-row-error", { row: row.__id || tr("record-state-new"), message })}
          </p>;
        })}
      </MessageDialog>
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
            <RefreshButton className="ml-auto" loading={loading || saving}
              disabled={loading || saving || dirtyKeys.size > 0} onRefresh={() => loadRows(query, true)} />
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
          <GridButtonLabel label={tr("record-grid-comfortable")} activeLabel={tr("record-grid-compact")} active={density === "compact"} />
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
      {protection.banner && <p role="status" className="border-b px-3 py-1 text-sm text-muted-foreground">{tr(protection.banner)}</p>}
      {!cardsMode && selectedOwner && selectedRow && <EditingElsewhere owner={selectedOwner} id={selectedRow.__id} />}
      {!cardsMode && !checkingAccess && (!canInsert || !canUpdate) && (
        <div className="border-b bg-warning-surface px-3 py-2 text-xs text-warning-surface-foreground">
          {[!canInsert ? tr("record-permission-insert-required") : "", !canUpdate ? tr("record-permission-update-required") : ""].filter(Boolean).join(
            " "
          )}
        </div>
      )}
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
      <div
        className="record-grid-rows record-scaled"
        aria-busy={loading}
        inert={loading && rows.length > 0}
      >
        <AgGridReact<GridRow>
          ref={gridRef}
          containerStyle={GRID_STYLE}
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
              if (!params.editing && event.type === "keydown" && !event.repeat && isBesideKey(event) && params.data?.__id) {
                event.preventDefault();
                openBeside(params.data.__id);
                return true;
              }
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
          loading={loading && rows.length === 0}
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
          onRowClicked={(event: RowClickedEvent<GridRow>) => event.data && focusRow(event.data.__key)}
          onCellEditingStarted={({ data, api, column, node }) => {
            if (!data || !isFocused() || ownedElsewhere(data.__id)) {
              api.stopEditing(true);
              return;
            }
            focusRow(data.__key);
            if (!fieldByKey.get(column.getColId())?.enumPosting && guardCell(data, column.getColId(), () => {
              if (api.isDestroyed() || node.rowIndex === null || focusedKey.current !== data.__key) return;
              api.setFocusedCell(node.rowIndex, column);
              api.startEditingCell({ rowIndex: node.rowIndex, colKey: column });
            })) {
              api.stopEditing(true);
              return;
            }
            pendingCell.current = { row: data.__key, column: column.getColId() };
            setEditingId(data.__id);
            placeInsertCaret();
          }}
          onCellEditingStopped={({ data, column, valueChanged }) => {
            setEditingId(undefined);
            const pending = pendingCell.current;
            if (valueChanged || !pending || pending.row !== data?.__key || pending.column !== column.getColId()) return;
            pendingCell.current = null;
            if (focusedKey.current !== pending.row && !dirtyKeysRef.current.size) protection.drop();
          }}
          onCellFocused={(event: CellFocusedEvent<GridRow>) => {
            const key = event.rowIndex === null ? undefined : event.api.getDisplayedRowAtIndex(event.rowIndex)?.data?.__key;
            if (key) focusRow(key);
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
            {selectedSubject && !focusedField.enumPosting && protection.locked(selectedSubject, [focusedField.dataKey]) &&
              <LockKeyhole className="size-4 shrink-0 text-muted-foreground" aria-label={tr("protection-title")} />}
            {/* Phones keep the footer one height as cells are tapped; the details button holds the summary. */}
            {!isPhone && <FieldSummary className="flex-1 border-l pl-2 text-muted-foreground" name={focusedField.originalDisplayName} summary={focusedSummary} script={focusedField.columnInfo?.script?.script} />}
            {selectedRow && !selectedOwner && acceptsOverride(focusedField)
              && !focusedField.isComputed && !validations[focusedFieldIndex]?.locked && !isKept(selectedRow)
              && (selectedRow.__new === "true" ? canInsert : canUpdate)
              && (dirtyKeys.size === 0 || dirtyKeys.has(selectedRow.__key)) && (
              <Button type="button" variant="outline" size="sm" disabled={saving || loading}
                onClick={() => {
                  const reset = () => applyGridEdit({ ...selectedRow }, focusedFieldIndex, selectedRow[focusedField.dataKey], hasManualValue(focusedOverride));
                  if (!guardCell(selectedRow, focusedField.dataKey, reset)) reset();
                }}>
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
              loading={loading || saving}
              disabled={dirtyKeys.size > 0}
              onRefresh={() => loadRows(query, true)}
            />
          )}
          <Button
            variant="outline"
            size="sm"
            className={isPhone ? "h-11" : "h-7 max-md:h-9"}
            disabled={!openableId || dirtyKeys.size > 0}
            onClick={() => openableId && onOpenForm(openableId)}
          >
            <ExternalLink />
            {" "}
            {tr("record-grid-open-form")}
          </Button>
          {!isPhone && (
            <Button type="button" size="sm" variant="outline" className="h-7" disabled={!openableId || saving}
              onClick={() => openBeside(openableId)}>
              <SquareSplitHorizontal />
              {tr("record-pane-open-beside")}
            </Button>
          )}
          {canDelete && selectedRow?.__id && (lineColumn || inspected?.row?.ownerLinkColumn || inspected?.row?.inherited) &&
            <Button variant="ghost" size="sm" disabled={saving || loading || !!selectedOwner || dirtyKeys.size > 0 || !!editingId || isKept(selectedRow)}
              onClick={() => void deleteLine(selectedRow)}>{tr("td-tab-delete")}</Button>}
          {dirtyKeys.size > 0 && (
            <Button variant="ghost" size="sm" className={isPhone ? "h-11" : "h-7 max-md:h-9"} disabled={saving} onClick={() => keyDiscardRef.current()}>
              {tr("common-discard")}
            </Button>
          )}
          <Button
            size="sm"
            className={isPhone ? "h-11" : "h-7 max-md:h-9"}
            disabled={dirtyKeys.size === 0 || saving || !!(heldRow && ownedElsewhere(heldRow.__id))}
            onClick={() => void saveChanges()}
          >
            <GridButtonLabel label={tr("record-grid-save-changes")} activeLabel={tr("record-grid-saving")} active={saving} />
          </Button>
        </div>
      </footer>
      )}
    </section>
  );
}
