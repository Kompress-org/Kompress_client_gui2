import { hasVisibleScriptOverride, initializeScriptOverrides, markScriptOverride, resetScriptOverride } from "@/records/lib/computedScripts";
import { AccountNumber } from "@/modules/accounting/components/AccountNumber";
import { useKeybindingSettings } from "@/shared/keybindings/keybindingSettings";
import { actionIn, useKeymapModes, keysFor, registerActions, notifyGuideSurface, registerCanvasLayer, registerKeymapBlocker, subscribeUnhandledPlainKeys, type Step } from "@/shared/keybindings/keybindings";
import { useFieldModes, type FieldModesScreen } from "@/records/lib/fieldModes";
import { companyFieldDirectory } from "@/records/lib/companies";
import { CompanyInput } from "@/records/components/CompanyInput";
import { allowedFieldValues } from "@/records/lib/fieldChoices";
import { catalogReferenceChoices } from "@/modules/pricing/lib/catalogReferences";
import { CatalogReferenceInput } from "@/modules/pricing/components/CatalogReferenceInput";
import { usePricingCatalog } from "@/modules/pricing/hooks/usePricingCatalog";
import { useRecordPricing } from "@/modules/pricing/hooks/useRecordPricing";
import { PriceFieldTools, SavedPricingHistory, PriceDecisionDetails } from "@/modules/pricing/components/PriceFieldTools";
import { priceColumn } from "@/modules/pricing/lib/pricingState";
import { isCompanyTable, COMPANY_DIRECTORY_TABLE, hasCompanyDraft } from "@/records/lib/companies";
import { PageLayout } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { getDateOrder, subscribeDateOrder, formatFieldValue, temporalInputType, formatTemporal } from "@/shared/temporal/temporal";
import { translate as tr, translateError, translateAccountingDescription } from "@/i18n";
import { lazy, Suspense, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { recordsApi, type SearchField } from "@/records/api";
import { tablesApi } from "@/tables/api";
import { eshopApi } from "@/modules/eshop/api";
import { accountingApi } from "@/modules/accounting/api";
import { exchangeRatesApi } from "@/modules/exchange_rates/api";
import { recordFormApi, type RecordFormResponse, type RecordFormSync } from "@/records/recordForm";
import { sameRow, type RowKey } from "@/records/lib/rowKey";
import type { KeptEdits, RowDraft } from "@/records/buffers";
import { useCustomEshopAvailability } from "@/modules/eshop/useCustomEshopAvailability";
import { recordBuffersSettled, useCarryRulesUpdate, useWorkspace, type InitialCarry, type RecordBuffer, type RecordBufferRequest } from "@/workspace/store";
import { useAuth } from "@/auth/store";
import { LinkPicker } from "@/records/components/LinkPicker";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { DatePicker } from "@/shared/ui/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Badge } from "@/shared/ui/badge";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, FileText, Filter, LayoutList, Search, TriangleAlert, CircleAlert, ExternalLink, Info, Maximize2, Minimize2, Plus, X } from "lucide-react";
import "@/records/styles/mobile-record.css";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import { toast } from "sonner";

import { diagnosticsFor, semanticKindFor, dataFactsFor, rustChecksVersion, storeDateHint, subscribeRustChecks } from "@/records/lib/semantics";
import { ensureRustChecks } from "@/records/lib/fieldChecks";
import { hiddenPhoneExtension } from "@/records/lib/phoneExtension";
import {
  type FieldDefinition,
  type FormStateShape,
  createEmptyFormState,
  syncBaseline,
  recomputeUnsavedChanges,
  setFieldValue,
  beginNewRow,
  applyCarryMappings,
  hasUserEdits,
  isDerivedFieldValue,
  markAutofilled,
  pendingLinkHydrations,
  applyLinkHydration,
  resolveGoToDefinition,
  isFilterLockedField,
  hasUnsavedChangesBeyondFilterLock,
} from "@/records/lib/state";
import { type FormTableScript, clearDependentScriptFields, isStrictScript } from "@/records/lib/scripts";
import { fieldSummaryInfo, fieldTagInfo, linkedFieldSource } from "@/records/lib/fieldInfo";
import { FieldSummary } from "@/records/components/FieldSummary";
import { FieldDetailsPopover, FieldInspectorCard } from "@/records/components/FieldInspectorCard";
import { RecordColumnsMenu } from "@/records/components/RecordColumnsMenu";
import { useComputedScripts } from "@/records/lib/useComputedScripts";
import { SCRIPT_RECOMPUTE_DELAY } from "@/records/lib/computedScripts";
import { carryFieldsFor, carrySourceValues } from "@/tables/lib/carryMappings";
import { rememberCarryForm } from "@/tables/lib/carryForm";
import { buildFormValidationSet, validateFieldValue, validateFormBeforeSave, getValidationWarning, type FieldValidation } from "@/records/lib/validation";
import { adjacentRecordNavigation, exactRecordNavigation, exactRecordTarget, navigationBoundsFromResponse, normalizeRecordId, normalizeRecordVersion, type ExactRecordTarget } from "@/records/lib/openExactRecord";
import { applyStaleSaveReview, reviewStaleSave, type ConflictChoice, type StaleSaveReview } from "@/records/lib/conflict";
import { adjacentEditableField, firstEditableField } from "@/records/lib/keyboard";
import { isMultilineField, mobileInputProps } from "@/records/lib/mobileInput";
import { activeRecordFilterFromCarry, normalizeRecordFilterQuery } from "@/records/lib/recordFilter";
import { confirmDiscardUnsavedChanges, confirmUnsavedChanges, discardRecordBuffer, registerRecordBufferDiscardHandler } from "@/shared/utils/unsaved";
import { recordTabCanClose } from "@/records/lib/recordTabStatus";
import { requestConfirm } from "@/shared/utils/confirmService";
import { journalIdFromRecordResponse, normalizeJournalResponse, recordLedgerKey, type JournalPreview, type RecordLedgerIdentity } from "@/modules/accounting/lib/journalPreview";
import { RecordConversionDialog } from "@/modules/exchange_rates/components/RecordConversionDialog";
import { conversionInputLocked, clearRateModeInputs, rateModeValues, rateModeLabel } from "@/modules/exchange_rates/currencyConversion";
import { saveVersionGuard, recordMutationGuard } from "@/records/lib/recordArchivePolicy";
import { buildRecordFieldDefinitions } from "@/records/lib/recordFields";
import { acceptLinkVersionData, applyHydratedLinkResponse, applyLinkedSourceValues, hydrateSavedLinks, mergeHydratedLinks, newerLinkedValues, recordResolvedLinks, type HydratedLinkResult } from "@/records/lib/linkVersions";
import { linkSelectedValue } from "@/records/lib/linkSuggestions";
import { RecordCommandBar, type RecordBarConfirm, type RecordCommand, type RecordPhoneNav } from "@/records/components/RecordCommandBar";
import type { CommandLineAction } from "@/shared/keybindings/commandLine";
import { RecordTabs, type RecordTabSwitcher } from "@/records/components/RecordTabs";
import { RecordSearch, type SearchMode, type SearchOpenKind } from "@/records/components/RecordSearch";
import { AccountNumberInput } from "@/records/components/AccountNumberInput";
import { fxHelpKey, revaluationChoices } from "@/modules/exchange_rates/revaluation";
import { RecordLinkInput } from "@/records/components/RecordLinkInput";
import { SalesRecordTools } from "@/modules/sales/SalesRecordTools";
import { AccountingRecordTools } from "@/modules/accounting/components/AccountingRecordTools";
import { LedgerLineTable, LedgerTotals, type LedgerLine } from "@/modules/accounting/components/LedgerLines";
import { RefreshIcon } from "@/shared/layout/RefreshButton";
import { saveOperation } from "@/records/lib/saveOperation";
import { recordRefreshDecision } from "@/records/lib/recordRefresh";
import { ADJACENT_PREFETCH_DELAY, AdjacentPrefetch, type AdjacentAnchor } from "@/records/lib/adjacentPrefetch";
import { LinkHydrationCache } from "@/records/lib/linkHydrationCache";
import { PostingTemplateDialog } from "@/modules/accounting/components/PostingTemplateDialog";
import { CurrencySourceNotice } from "@/modules/exchange_rates/components/CurrencySourceNotice";
import { layOutMoneyFields, type CurrencySource } from "@/records/lib/moneyLayout";
import { useCurrencyCodes } from "@/modules/exchange_rates/useCurrencyCodes";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { parseRecordCommandError } from "@/records/lib/recordCommandError";
import { PERIOD_OPEN } from "@/modules/accounting/lib/accounting";
import { accountingLocation, postingDateIssue, type ProfilePeriodState, type AccountingTable } from "@/modules/accounting/lib/accountingWorkspace";
import { tableCapabilities } from "@/auth/authz";
import { uiText } from "@/shared/utils/uiText";
import { Placeholder } from "@/shared/layout/Placeholder";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { fetchTableMetadata, loadOrJoinTableOpen, peekPrefetchedTableOpen, type PrefetchedTableOpen, type RecordMetadata } from "@/records/lib/recordPrefetch";
import { useDeferredLoading } from "@/shared/utils/useDeferredLoading";
import { isTextEntry, registerAndroidBackHandler } from "@/shared/utils/mobileViewport";
import type { RecordGridMetadata } from "@/records/components/grid/RecordGridView";

/** Phone layouts from `styles/mobile-record.css`: portrait phones and short landscape phones. */
const RECORD_PHONE_MEDIA = "(max-width: 47.9375rem), (max-width: 59.9375rem) and (max-height: 30rem) and (pointer: coarse)";
/** Touch screens, where one tap on a value opens its editor; mice and trackpads keep the read-mode click. */
const coarsePointer = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
const RecordGridView = lazy(() => import("@/records/components/grid/RecordGridView").then((module) => ({ default: module.RecordGridView })));

// ── local field view (derived from FormStateShape + display helpers) ───────
type FieldView = {
  index: number;
  def: FieldDefinition;
  value: string;
  displayValue: string;
  diagnostic: string;
  diagnosticLevel: "error" | "warning" | "";
  facts: Array<[string, string]>;
  modified: boolean;
  isBoolean: boolean;
  linkDisplay?: string;
  filterLocked: boolean;
  isComputedScript: boolean;
  choices: string[] | null;
};

function recordCanvasText(value: string, cursor: number | null, from: number, to: number) {
  const chars = [...value];
  const caret = cursor === null ? null : Math.min(cursor, chars.length);
  if (caret === chars.length) chars.push("\u00a0");
  const parts = [];
  let start = 0;
  while (start < chars.length) {
    const selected = start >= from && start <= to;
    const atCaret = start === caret;
    let end = start + 1;
    while (!atCaret && end < chars.length && end !== caret && (end >= from && end <= to) === selected) end++;
    const text = chars.slice(start, end).join("");
    parts.push(atCaret || selected ? <span key={start} className={atCaret ? "record-canvas-caret" : "record-canvas-selection"}>{text}</span> : text);
    start = end;
  }
  return parts.length ? parts : "\u00a0";
}

type NavigationMode = "id" | "position";
type RecordViewMode = "form" | "grid";
type ActiveRecordFilter = { query: string; fields: SearchField[]; lockedValues?: Record<string, string> };
/** One row of filter entry; child tables can have several. */
type FilterSlot = { id: number; fieldIndex: number; field: SearchField; display: string | null };

function recordFilterSummary(filter: ActiveRecordFilter): string {
  return [filter.query, ...filter.fields.map((field) => `${field.kind === "child" ? field.table : field.column}: ${field.display ?? field.value}`)].filter(Boolean).join(" · ");
}

type ConflictState = {
  recordId: string;
  review: StaleSaveReview;
  choices: Partial<Record<string, ConflictChoice>>;
  resolvedLinks: FormStateShape["resolvedLinks"];
};

function snapshotFieldKeys(form: FormStateShape): string[] {
  return form.fields.flatMap((field, index) => (
    field.childReference || field.sourceCurrency || field.isComputed && !field.sourcedCurrency || field.dataKey.startsWith("__") || form.quantityLedgerFields.has(index)
      || form.serverOwnedFields.has(index) && !field.sourcedCurrency || form.referenceDisplayFields.has(index)
      ? [] : [field.dataKey]
  ));
}

function keyedValues(form: FormStateShape, source: readonly string[], keys: readonly string[]): Record<string, string> {
  const allowed = new Set(keys);
  return Object.fromEntries(form.fields.flatMap((field, index) => allowed.has(field.dataKey) ? [[field.dataKey, source[index] ?? ""]] : []));
}

function valuesFromRow(fields: readonly FieldDefinition[], data: Record<string, unknown>): string[] {
  return fields.map((field) => field.childReference || field.dataKey.startsWith("__") || data[field.dataKey] == null ? "" : String(data[field.dataKey]));
}

function conflictClassificationLabel(classification: StaleSaveReview["fields"][number]["classification"]): string {
  switch (classification) {
    case "mine-only": return tr("ui-only-your-draft-changed");
    case "server-only": return tr("ui-only-the-server-changed");
    case "identical-concurrent": return tr("ui-same-value-on-both-sides");
    case "divergent": return tr("ui-choose-a-value");
    case "server-refreshed": return tr("ui-server-owned-value");
    default: return tr("ui-unchanged");
  }
}

function navigationBounds(response: any, fallback: { current: number; total: number }) {
  return navigationBoundsFromResponse(response) ?? fallback;
}

function applyHydratedLink(next: FormStateShape, { fieldIndex, id }: ReturnType<typeof pendingLinkHydrations>[number], response: any) {
  return applyHydratedLinkResponse(next, fieldIndex, id, response);
}

function rowCurrencySources(next: FormStateShape, sources: CurrencySource[]) {
  const seen: Record<string, { link: string; currency: string }> = {};
  for (const source of sources) {
    const linkIndex = next.fields.findIndex((field) => field.dataKey === source.link);
    const currencyIndex = next.fields.findIndex((field) => field.dataKey === source.currency);
    seen[`${next.id}:${next.rowRevision}:${source.currency}`] = { link: next.values[linkIndex] ?? "", currency: next.values[currencyIndex] ?? "" };
  }
  return seen;
}

function hydrateLoadedRecord(
  profile: string, table: string, metadata: RecordMetadata, loaded: PrefetchedTableOpen["loaded"],
  navigationMode: NavigationMode, exactRecordId: string | undefined, requestedVersion: number | undefined,
  linkRecords: PrefetchedTableOpen["linkRecords"] | null,
) {
  const { structure, details, scripts, rawValidations, columnInfo } = metadata;
  const row = loaded.row ?? loaded.data ?? loaded;
  const data: Record<string, string> = row?.data ?? row ?? {};
  const cols: any[] = structure.columns ?? structure.table_structure?.columns ?? [];
  // The link field already shows all its display columns, so they get no rows of their own here.
  const defs = layOutMoneyFields(buildRecordFieldDefinitions(cols, details, table, scripts, columnInfo).filter((def) => !def.dataKey.startsWith("__link_display_")), structure);
  // Build per-field validation map and store for pre-save checks
  const validationSet = buildFormValidationSet(defs, rawValidations);

  const next = createEmptyFormState(profile, table, defs);
  defs.forEach((def, idx) => {
    if (def.childReference) next.childReferenceFields.add(idx);
  });
  // Wire field bookkeeping like UiService::load_table_view — quantity-ledger, child refs, link projections
  try {
    const detailForBookkeeping = (details?.tables ?? []).find((t: any) => t.name === table);
    const behaviors: Record<string, any> = detailForBookkeeping?.column_behaviors ?? detailForBookkeeping?.columnBehaviors ?? {};
    const quantityNames = new Set<string>(
      (detailForBookkeeping?.columns ?? structure.columns ?? [])
        .filter((c: any) => c.quantity_ledger ?? c.quantityLedger)
        .map((c: any) => c.name),
    );
    defs.forEach((def, idx) => {
      if (quantityNames.has(def.dataKey)) next.quantityLedgerFields.add(idx);
      const beh: any = behaviors[def.dataKey];
      if (def.isComputed || def.linkedValue || def.fixedCurrency || beh?.generated_from?.includes(".")) next.serverOwnedFields.add(idx);
    });
  } catch {}
  const tableDetail = (details?.tables ?? []).find((t: any) => t.name === table);
  const journalId = journalIdFromRecordResponse(loaded);
  if (tableDetail?.global) {
    next.isGlobal = true;
    next.ownerProfile = tableDetail.profile_name ?? tableDetail.profileName ?? profile;
  }
  next.carry = metadata.carry;

  for (let i = 0; i < defs.length; i++) {
    const dk = defs[i].dataKey;
    if (defs[i].childReference) continue;
    // Computed script targets are hydrated from dependency cache server-side; keep placeholder until server recomputes
    next.values[i] = data[dk] != null ? String(data[dk]) : defs[i].dataType === "exchange_rate_mode" ? "none" : "";
  }
  const idRaw = data.id ?? row?.id ?? loaded.last_id ?? loaded.lastId ?? exactRecordId ?? "";
  const normalizedId = normalizeRecordId(idRaw);
  const numericId = Number(normalizedId ?? 0);
  const idNum = Number.isSafeInteger(numericId) ? numericId : 0;
  next.id = normalizedId ?? "";
  next.rowRevision = Number(data.row_revision ?? data.rowRevision ?? row?.row_revision ?? 0) || 0;
  const numericLastId = Number(loaded.last_id ?? loaded.lastId ?? idNum ?? 0);
  const lastIdNum = Number.isSafeInteger(numericLastId) ? numericLastId : 0;
  const fallbackTotal = Number.isFinite(lastIdNum) && lastIdNum > 0 ? lastIdNum : 0;
  const fallbackBounds = { current: Math.max(fallbackTotal, 1), total: fallbackTotal };
  const bounds = navigationBounds(loaded, fallbackBounds);
  let exactPositionKnown = !requestedVersion;
  if (exactRecordId && !requestedVersion) {
    const exactBounds = exactRecordNavigation(
      next.id || exactRecordId,
      navigationMode,
      loaded.navigation ?? loaded.row?.navigation,
      bounds.total,
    );
    next.totalCount = exactBounds.total;
    next.currentPosition = exactBounds.current;
    exactPositionKnown = exactBounds.positionKnown;
  } else if (!requestedVersion) {
    next.totalCount = bounds.total;
    next.currentPosition = bounds.current;
  } else {
    next.currentPosition = 0;
  }
  if (next.id && linkRecords) {
    next.resolvedLinks = recordResolvedLinks(loaded);
    initializeScriptOverrides(next, scripts, loaded);
    syncBaseline(next);
    hydrateSavedLinks(next);
    for (const link of pendingLinkHydrations(next)) {
      applyHydratedLink(next, link, linkRecords[`${link.tableName}\0${link.id}`]);
    }
    recomputeUnsavedChanges(next);
  }
  const committedLedger: RecordLedgerIdentity | null = next.id && !requestedVersion
    ? { profile, table, recordId: next.id, rowRevision: next.rowRevision, journalId } : null;
  return {
    form: next, fieldValidations: validationSet.perField, exactPositionKnown,
    tableHasLedger: metadata.hasLedger || journalId !== null, committedLedger,
    seenCurrencySources: rowCurrencySources(next, metadata.currencySources),
  };
}

type RecordEditorProps = {
  buffer: RecordBuffer;
  isActive: boolean;
  searchOpen: boolean;
  openedRecord: { key: string; sequence: number } | null;
  narrowRequest: { key: string; filter: ActiveRecordFilter; sequence: number } | null;
  onFilterChange: (bufferKey: string, filter: ActiveRecordFilter | null) => void;
  onFind: () => void;
  onFindTables: () => void;
  onReady?: (bufferKey: string) => void;
  /** Opens the sheet listing every tab; phones show it in place of the tab strip. */
  tabSwitcher?: RecordTabSwitcher;
};

function RecordEditor({ buffer, isActive, searchOpen, openedRecord, narrowRequest, onFilterChange, onFind, onFindTables, onReady, tabSwitcher }: RecordEditorProps) {
  useKeybindingSettings();
  const dateOrder = useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const ws = useWorkspace();
  const session = useWorkspaceSession();
  const auth = useAuth();
  const nav = useNavigate();
  const location = useLocation();
  const reportReturn = location.state?.reportReturn;
  const [searchParams] = useSearchParams();

  const table = buffer.table;
  const profile = buffer.profile;
  const metadataProfile = profile === "global" ? ws.selectedProfile || profile : profile;
  const [initial] = useState(() => {
    const request = buffer.request;
    const exact = request?.kind === "record" ? request.target
      : !request && buffer.id ? exactRecordTarget(profile, table, buffer.id, buffer.version) ?? undefined : undefined;
    const prefetched = !buffer.newRecord && request?.kind !== "new"
      ? peekPrefetchedTableOpen(session, ws.recordDataRevision, ws.schemaRevision, profile, metadataProfile, table, exact)
      : undefined;
    const hydrated = prefetched && hydrateLoadedRecord(profile, table, prefetched.metadata, prefetched.loaded,
      prefetched.navigationMode, exact?.id, exact?.version, prefetched.linkRecords);
    if (hydrated && prefetched && !hydrated.form.id) {
      beginNewRow(hydrated.form);
      hydrated.seenCurrencySources = rowCurrencySources(hydrated.form, prefetched.metadata.currencySources);
    }
    return { metadata: prefetched?.metadata, navigationMode: prefetched?.navigationMode, hydrated, version: exact?.version };
  });
  const initialView = searchParams.get("view") === "grid" ? "grid" : "form";
  const [viewMode, setViewMode] = useState<RecordViewMode>(initialView);
  const [gridDirty, setGridDirty] = useState(false);
  const gridSelectedIdRef = useRef("");
  const rememberGridSelection = useCallback((id: string) => { gridSelectedIdRef.current = id; }, []);
  const gridHeldRowRef = useRef<RowKey | null>(null);
  const rememberGridHeldRow = useCallback((row: RowKey | null) => { gridHeldRowRef.current = row; }, []);
  const handledSearchOpen = useRef(0);
  useEffect(() => {
    if (!isActive || openedRecord?.key !== buffer.key || handledSearchOpen.current === openedRecord.sequence) return;
    handledSearchOpen.current = openedRecord.sequence;
    if (!gridDirty && !buffer.saving) setViewMode("form");
  }, [buffer.key, buffer.saving, gridDirty, isActive, openedRecord]);
  const [navigationMode, setNavigationMode] = useState<NavigationMode>(initial.navigationMode ?? "id");
  const [navigationConfigPath, setNavigationConfigPath] = useState(initial.metadata ? `${profile}/${table}` : "");

  const [form, setForm] = useState<FormStateShape | null>(initial.hydrated?.form ?? null);
  const metadataRef = useRef<RecordMetadata | null>(initial.metadata ?? null);
  const [pricingLinks, setPricingLinks] = useState<{ key: string; values: Record<string, { id: string; version: string }> }>({ key: "", values: {} });
  const pricingCatalog = usePricingCatalog(profile, !!form?.fields.some((field) => field.catalogReference));
  useEffect(() => useCarryRulesUpdate.subscribe(({ latest }) => {
    if (!latest || latest.serverId !== auth.serverId || latest.userId !== auth.userId) return;
    const cached = metadataRef.current;
    if (cached && cached.ownerProfile === latest.profile && table === latest.table) metadataRef.current = { ...cached, carry: latest.carry };
    setForm((current) => current && current.ownerProfile === latest.profile && current.tableName === latest.table
      ? { ...current, carry: latest.carry } : current);
  }), [auth.serverId, auth.userId, table]);
  useEffect(() => {
    if (form && isActive) rememberCarryForm(auth.serverId, auth.userId, form);
  }, [auth.serverId, auth.userId, form, isActive]);
  const [tableScripts, setTableScripts] = useState<FormTableScript[]>(initial.metadata?.scripts ?? []);
  const tableScriptsRef = useRef<FormTableScript[]>([]);
  tableScriptsRef.current = tableScripts;
  const [fieldValidations, setFieldValidations] = useState<Array<FieldValidation | null>>(initial.hydrated?.fieldValidations ?? []);
  const fieldValidationsRef = useRef<Array<FieldValidation | null>>([]);
  fieldValidationsRef.current = fieldValidations;

  const [active, setActive] = useState(0);
  const [canvasPosition, setCanvasPosition] = useState<Pick<RecordFormResponse, "mode" | "field" | "cursor" | "selection"> & { rowId: string } | null>(null);
  const recordFieldsRef = useRef<HTMLDivElement>(null);
  const canvasIo = useRef<Promise<unknown>>(Promise.resolve());
  const lastCanvasSync = useRef<string | undefined>(undefined);
  const leftInsert = useRef<{ rowId: string; field: number; cursor: number } | null>(null);
  const insertCaret = useRef<{ field: number; cursor: number } | null>(null);
  const newCanvasRow = useRef(0);
  // Fields the cursor has left on this row. Only these show their problems.
  const [visitedFields, setVisitedFields] = useState<ReadonlySet<number>>(() => new Set());
  const visitedRowRef = useRef("");
  const lastCursorRef = useRef<number | null>(null);
  const [editing, setRecordEditing] = useState(false);
  // A picked link keeps its display and filters by that exact record.
  const [filterEntry, setFilterEntry] = useState<FilterSlot[] | null>(null);
  const [filterActive, setFilterActive] = useState(0);
  const [filterEditing, setFilterEditing] = useState(false);
  const [fieldEditing, setFieldEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveConfirmation, setSaveConfirmation] = useState<"saved" | null>(null);
  const [rateChoiceRequest, setRateChoiceRequest] = useState(0);
  useEffect(() => {
    if (!saveConfirmation) return;
    const timer = window.setTimeout(() => setSaveConfirmation(null), 4000);
    return () => window.clearTimeout(timer);
  }, [saveConfirmation]);
  const [error, setError] = useState("");
  const showLoadingPlaceholder = useDeferredLoading(!form && !error, 150);
  const ready = form !== null || Boolean(error) || viewMode === "grid";
  useLayoutEffect(() => {
    if (ready) onReady?.(buffer.key);
  }, [ready, onReady, buffer.key]);
  const [statusHint, setStatusHint] = useState("");
  const [recordFilter, setRecordFilter] = useState<ActiveRecordFilter | null>(null);
  useEffect(() => {
    onFilterChange(buffer.key, recordFilter);
  }, [buffer.key, recordFilter, onFilterChange]);
  const recordFilterRef = useRef(recordFilter);
  recordFilterRef.current = recordFilter;
  const [tablePosition, setTablePosition] = useState<{ current: number; total: number } | null>(null);
  const [committedLedger, setCommittedLedger] = useState<RecordLedgerIdentity | null>(initial.hydrated?.committedLedger ?? null);
  const [journalPreview, setJournalPreview] = useState<JournalPreview | null>(null);
  const [journalLoading, setJournalLoading] = useState(false);
  const [journalError, setJournalError] = useState("");
  const [evidenceOpening, setEvidenceOpening] = useState(false);
  const [ledgerFullscreen, setLedgerFullscreen] = useState(false);
  const [ledgerSearch, setLedgerSearch] = useState("");
  const [tableHasConversion, setTableHasConversion] = useState(initial.metadata?.hasConversion ?? false);
  const [tableHasLedger, setTableHasLedger] = useState(initial.hydrated?.tableHasLedger ?? false);
  const [currencySources, setCurrencySources] = useState<CurrencySource[]>(initial.metadata?.currencySources ?? []);
  const [currencyNotice, setCurrencyNotice] = useState<{ source: string; currency: string; selected: string } | null>(null);
  const currencyGeneration = useRef(0);
  const seenCurrencySources = useRef<ReturnType<typeof rowCurrencySources>>(initial.hydrated?.seenCurrencySources ?? {});
  const currencyCodes = useCurrencyCodes();
  const [accountingRefresh, setAccountingRefresh] = useState(0);
  const [accountingTable, setAccountingTable] = useState<AccountingTable | undefined>(initial.metadata?.accountingTable);
  const [accountingPeriodState, setAccountingPeriodState] = useState<ProfilePeriodState | null>(null);
  const accountingPeriod = accountingPeriodState?.kind === "configured" ? accountingPeriodState.period : undefined;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmSaveVersion, setConfirmSaveVersion] = useState(false);
  const [commandsOpen, setCommandsOpen] = useState(false);
  const [noticesOpen, setNoticesOpen] = useState(false);
  // Phones: the field whose details and problems the bottom sheet shows, in place of the desktop hint box.
  const [fieldInfo, setFieldInfo] = useState<number | null>(null);
  const [isPhone, setIsPhone] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.(RECORD_PHONE_MEDIA).matches);
  // Phones show the side panel instead of the fields, so it starts closed there; wider screens keep it beside them.
  const [panelOpen, setPanelOpen] = useState(() => !isPhone);
  useEffect(() => {
    const query = typeof window === "undefined" ? undefined : window.matchMedia?.(RECORD_PHONE_MEDIA);
    if (!query) return;
    setIsPhone(query.matches);
    // Rotating into the phone layout closes the panel so it does not cover the fields, and rotating out
    // brings it back beside them. A keyboard that shrinks the page into the phone layout leaves it alone.
    const update = () => {
      setIsPhone(query.matches);
      if (!isTextEntry(document.activeElement)) setPanelOpen(!query.matches);
    };
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const [advanceAfterSave, setAdvanceAfterSave] = useState(false);
  const [retreatAfterRevert, setRetreatAfterRevert] = useState(false);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkPickerField, setLinkPickerField] = useState("");
  const [linkPickerTarget, setLinkPickerTarget] = useState("");
  const [viewingSavedVersion, setViewingSavedVersion] = useState(!!initial.hydrated && !!initial.version);
  const [savedVersion, setSavedVersion] = useState<number | null>(initial.hydrated ? initial.version ?? null : null);
  const [exactPositionKnown, setExactPositionKnown] = useState(initial.hydrated?.exactPositionKnown ?? true);
  const [conflictState, setConflictState] = useState<ConflictState | null>(null);
  const [conflictReady, setConflictReady] = useState(false);

  const formRef = useRef<FormStateShape | null>(null);
  formRef.current = form;
  const updateFieldRef = useRef(updateField);
  updateFieldRef.current = updateField;
  const updateFieldsRef = useRef(updateFields);
  updateFieldsRef.current = updateFields;
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const loadGenerationRef = useRef(0);
  // Saved rows changed in some buffer since this one last loaded its row.
  const recordDataRevision = ws.recordDataRevision;
  const lastSeenDataRevisionRef = useRef(recordDataRevision);
  const childCountRevisionRef = useRef(recordDataRevision);
  const adjacentPrefetchRef = useRef(new AdjacentPrefetch<any>());
  const linkHydrationCacheRef = useRef(new LinkHydrationCache<Awaited<ReturnType<typeof recordsApi.getRecord>>>());
  useEffect(() => { linkHydrationCacheRef.current.clear(); }, [session]);
  // Columns, scripts or validations changed in some page since this buffer last loaded its metadata.
  const schemaRevision = ws.schemaRevision;
  const lastSeenSchemaRevisionRef = useRef(schemaRevision);
  const [childCountRefresh, setChildCountRefresh] = useState(0);
  const journalRequestRef = useRef(0);
  const pendingNewRowRef = useRef("");
  const pendingCarryRef = useRef<InitialCarry | undefined>(undefined);
  const handledRequestRef = useRef(0);
  const pendingFieldEditorRef = useRef<number | null>(null);
  // A phone field opens as a textarea or an input and keeps it while typed in, so growing past
  // the long-text length never swaps the element (and the keyboard) out from under the user.
  const multilineEditorRef = useRef<{ index: number; multiline: boolean } | null>(null);
  // Tracks a field opened by tapping its row on mobile so Select/CatalogReference dropdowns open in one tap.
  const openedByTapRef = useRef<number | null>(null);
  const activeLabelRef = useRef<HTMLDivElement>(null);
  const runCommandRef = useRef<(id: string) => void>(() => undefined);
  const barConfirmRef = useRef<RecordBarConfirm | null>(null);
  const sidePanelRef = useRef<HTMLElement>(null);
  // Android Back unwinds this record's state before the app navigates; set during render like `runCommandRef`.
  const androidBackRef = useRef<() => boolean>(() => false);
  useEffect(() => {
    if (!isActive) return;
    return registerAndroidBackHandler(() => androidBackRef.current());
  }, [isActive]);
  // The confirm bar blocks keys through a ref set during render, which nothing else announces.
  useEffect(() => notifyGuideSurface());
  const handledNarrow = useRef(0);

  const recordId = form ? (form.id ? String(form.id) : "") : "";
  const canvasRowId = form ? JSON.stringify([form.profileName, form.tableName, form.id, form.rowRevision, savedVersion, form.id ? 0 : newCanvasRow.current]) : "";
  const pricingLinkKey = JSON.stringify([profile, table, recordId, form?.rowRevision]);
  const pendingPricingLinks = pricingLinks.key === pricingLinkKey ? pricingLinks.values : {};
  const pricingRow = { ...(form ? Object.fromEntries(form.fields.map((field, index) => [field.dataKey, form.values[index] ?? ""])) : {}), ...pendingPricingLinks };
  const pricingBaseline = form ? Object.fromEntries(form.fields.map((field, index) => [field.dataKey, form.baselineValues[index] ?? ""])) : {};
  const pricing = useRecordPricing({ profile, table, recordId, revision: form?.rowRevision ? String(form.rowRevision) : null,
    row: pricingRow, baseline: pricingBaseline, editing: (editing || !!form?.hasUnsavedChanges) && !viewingSavedVersion, enabled: !!form && viewMode === "form",
    onAmount: (column, amount) => updateField(column, amount) });
  const dirty = !!form?.hasUnsavedChanges || pricing.dirty || Object.keys(pendingPricingLinks).length > 0;
  const userDirty = (form ? hasUserEdits(form) : false) || pricing.dirty || Object.keys(pendingPricingLinks).length > 0;
  const filterDirty = form
    ? (hasUnsavedChangesBeyondFilterLock(form) || pricing.dirty || Object.keys(pendingPricingLinks).length > 0)
    : dirty;
  const mutationGuard = recordMutationGuard({ viewingSavedVersion });
  const saveVersionBlockedReason = saveVersionGuard({ viewingSavedVersion, dirty });
  const recordAccess = tableCapabilities(auth.permissions, profile, table);
  const { error: computedScriptError, flush: flushComputedScripts } = useComputedScripts(
    form, tableScripts, JSON.stringify([auth.serverId, auth.userId, buffer.key, loadGenerationRef.current, recordDataRevision]),
    !!form && isActive && viewMode === "form" && !busy && !viewingSavedVersion,
    fieldEditing === null ? 0 : SCRIPT_RECOMPUTE_DELAY, setForm,
  );

  const handleSaveStateChange = useCallback((saving: boolean, saveError: string) => {
    ws.updateRecordBuffer(buffer.key, { saving, saveError });
  }, [buffer.key, ws.updateRecordBuffer]);

  function showSaveError(message: string) {
    setError(message);
    ws.updateRecordBuffer(buffer.key, { saveError: message });
    setVisitedFields(new Set(formRef.current?.fields.map((_, index) => index)));
  }

  /** Other buffers reload what this one saved; this one already shows it. */
  function announceRecordWrite() {
    adjacentPrefetchRef.current.clear();
    linkHydrationCacheRef.current.clear();
    session?.invalidateCounts();
    ws.bumpRecordDataRevision();
    lastSeenDataRevisionRef.current = useWorkspace.getState().recordDataRevision;
  }

  function forgetVisitedFields() {
    lastCursorRef.current = null;
    newCanvasRow.current += 1;
    setVisitedFields(new Set());
  }

  useEffect(() => {
    ws.updateRecordBuffer(buffer.key, { dirty: viewMode === "grid" ? gridDirty : userDirty });
  }, [buffer.key, userDirty, gridDirty, viewMode, ws.updateRecordBuffer]);

  useEffect(() => {
    if (!form) return;
    ws.updateRecordBuffer(buffer.key, {
      id: recordId || undefined,
      version: viewingSavedVersion ? savedVersion ?? undefined : undefined,
      newRecord: !recordId,
    });
  }, [savedVersion, buffer.key, form, recordId, viewingSavedVersion, ws.updateRecordBuffer]);

  // The grid's selected row is the record the form opens on.
  function openGridRecord(id: string) {
    setViewMode("form");
    nav("/record?view=form", { replace: true });
    void loadRecord(id);
  }

  // The grid's New on phones opens a new entry in the form. Loading it as a requested new row,
  // as opening a new entry of this table does, brings back a kept new entry and the current row count.
  function openGridNewRecord() {
    if (gridDirty) { setStatusHint(tr("msg-unsaved-changes-save-or-discard-first")); return; }
    if (!recordAccess.canInsert) { setStatusHint(tr("record-permission-insert-required")); return; }
    setViewMode("form");
    nav("/record?view=form", { replace: true });
    pendingNewRowRef.current = `${profile}/${table}`;
    pendingCarryRef.current = undefined;
    void loadRecord(undefined);
  }

  async function setRecordView(nextView: RecordViewMode) {
    if (nextView === viewMode) return;
    const held = gridHeldRowRef.current;
    if (viewMode === "grid" && gridDirty && held) {
      // As in the TUI, the grid's edited row goes on in the form: the grid keeps its edits as it closes, and arriving brings them back.
      setViewMode("form");
      nav("/record?view=form", { replace: true });
      if (held.kind === "new") pendingNewRowRef.current = `${profile}/${table}`;
      void loadRecord(held.kind === "record" ? held.id : undefined);
      return;
    }
    const hasUnsaved = viewMode === "grid" ? gridDirty : userDirty;
    if (!await confirmDiscardUnsavedChanges(hasUnsaved)) return;
    if (hasUnsaved) discardRecordBuffer(buffer.key);
    if (viewMode === "form" && form) {
      clearDraft();
      ws.updateRecordBuffer(buffer.key, { saveError: "" });
      setEditing(false);
      if (form.hasUnsavedChanges) void loadRecord(form.id || undefined);
    } else if (viewMode === "grid" && nextView === "form") {
      // Rows saved in the grid show in the form at once; a blank new row stays.
      const current = formRef.current;
      if (current?.id && !current.hasUnsavedChanges) void loadRecord(current.id, true);
      else if (current && !current.id && !current.hasUnsavedChanges) void refreshNavigationTotal();
    }
    setViewMode(nextView);
    nav(`/record?view=${nextView}`, { replace: true });
  }

  function rowOf(target: FormStateShape): RowKey {
    return target.id ? { kind: "record", id: target.id } : { kind: "new" };
  }

  function rowDraft(target: FormStateShape): RowDraft {
    const keys = snapshotFieldKeys(target);
    return {
      values: keyedValues(target, target.values, keys),
      baselineValues: keyedValues(target, target.baselineValues, keys),
      rowRevision: target.rowRevision,
      stickyValues: Object.fromEntries(Object.entries(target.stickyValues).filter(([key, value]) => keys.includes(key) && typeof value === "string")),
      lastRowValues: Object.fromEntries(Object.entries(target.lastRowValues).filter(([key, value]) => keys.includes(key) && typeof value === "string")),
      companyQueries: target.companyQueries ?? {},
      createOperation: target.createOperation,
      scriptOverrides: target.scriptOverrides,
    };
  }

  const shownKeptRowRef = useRef<RowKey | null>(null);
  const discardedRef = useRef(false);

  /** Leaving a row with edits: Tauri keeps them for the row's tab, as the TUI does. */
  function keepDraft(target: FormStateShape): boolean {
    if (!target.hasUnsavedChanges) return false;
    const shown = shownKeptRowRef.current;
    shownKeptRowRef.current = null;
    // Only what the app filled into a new row (gd carry, filter locks): nothing to keep.
    if (!hasUserEdits(target)) {
      if (shown) ws.forgetShownRow(buffer.key);
      return true;
    }
    const position = recordFilterRef.current || !exactPositionKnown ? 0 : target.currentPosition;
    ws.keepRecordRow(buffer.key, { row: rowOf(target), position, draft: rowDraft(target) });
    return true;
  }
  const keepDraftRef = useRef(keepDraft);
  keepDraftRef.current = keepDraft;

  function clearDraft() {
    pricing.reset();
    setPricingLinks({ key: "", values: {} });
  }

  function setCommittedRowLedger(response: any, id: string, rowRevision: number) {
    journalRequestRef.current += 1;
    const journalId = journalIdFromRecordResponse(response);
    setCommittedLedger({ profile, table, recordId: id, rowRevision, journalId });
    if (!journalId) setJournalPreview(null);
    setJournalLoading(false);
    setJournalError("");
  }

  function clearCommittedRowLedger() {
    journalRequestRef.current += 1;
    setCommittedLedger(null);
    setJournalPreview(null);
    setJournalLoading(false);
    setJournalError("");
  }

  useEffect(() => registerRecordBufferDiscardHandler(buffer.key, () => {
    discardedRef.current = true;
    shownKeptRowRef.current = null;
  }), [buffer.key]);
  useEffect(() => {
    if (dirty) discardedRef.current = false;
  }, [dirty]);

  // Leaving the page keeps the row on screen too; coming back brings it back.
  useEffect(() => () => {
    const current = formRef.current;
    if (!discardedRef.current && current) keepDraftRef.current(current);
  }, []);

  useEffect(() => {
    if (!form) return;
    const references = form.fields.flatMap((field, index) => field.childReference ? [{ ...field.childReference, index }] : []);
    if (!references.length) return;
    let cancelled = false;
    const id = form.id;
    const fields = form.fields;
    const apply = (counts?: Array<{ count?: string; error?: string }>) => {
      if (cancelled) return;
      setForm((current) => {
        if (cancelled || !current || current.id !== id || current.fields !== fields) return current;
        const values = [...current.values];
        references.forEach((reference, index) => {
          const count = counts?.[index]?.count;
          // A recount keeps the shown count until the new one arrives.
          values[reference.index] = !id ? "empty" : !counts ? current.values[reference.index] || "…" : count === "0" ? "empty" : count ?? "?";
        });
        return { ...current, values };
      });
    };
    apply();
    if (id) {
      void recordsApi.countChildRecords(references[0].profile, references.map((reference) => [reference.table, reference.column, id]))
        .then(apply, () => apply(references.map(() => ({ error: tr("ui-message-c582f93f4ef0") }))));
    }
    return () => { cancelled = true; };
  }, [form?.id, form?.rowRevision, form?.fields, form?.resolvedLinks, childCountRefresh]);

  async function fetchPendingLinks(next: FormStateShape) {
    const pendings = pendingLinkHydrations(next);
    const { recordDataRevision, schemaRevision } = useWorkspace.getState();
    const scopeKey = JSON.stringify([profile, recordDataRevision, schemaRevision]);
    if (session && !session.isCurrent()) return [];
    const responses = await Promise.all(pendings.map((p) => linkHydrationCacheRef.current.getOrFetch(
      scopeKey, p.tableName, p.id, () => session && !session.isCurrent() ? Promise.resolve(null) : recordsApi.getRecord(profile, p.tableName, p.id),
    )));
    if (session && !session.isCurrent()) return [];
    return pendings.map((link, index) => ({ link, response: responses[index] }));
  }

  async function hydrateLinks(next: FormStateShape): Promise<HydratedLinkResult[]> {
    hydrateSavedLinks(next);
    const allFetched: HydratedLinkResult[] = [];
    for (let pass = 0; pass < Math.max(1, next.fields.length); pass += 1) {
      const fetched = await fetchPendingLinks(next);
      if (!fetched.length) break;
      let applied = false;
      for (const item of fetched) {
        if (applyHydratedLink(next, item.link, item.response)) {
          allFetched.push(item);
          applied = true;
        }
      }
      if (!applied) break;
    }
    recomputeUnsavedChanges(next);
    return allFetched;
  }

  function hydrateFormLinksAsync(base: FormStateShape) {
    const scratch: FormStateShape = {
      ...base,
      values: [...base.values],
      linkDisplayMap: { ...base.linkDisplayMap },
    };
    void hydrateLinks(scratch).then((fetched) => {
      if (!fetched.length) return;
      setForm((previous) => mergeHydratedLinks(previous, base, fetched));
    });
  }

  // The current row stays on screen until the next one is ready, so loading never blanks the page.
  // A reload reuses the table's metadata; only Refresh fetches it again. A silent reload
  // changes nothing on screen until its row is ready, and gives way to any edit begun meanwhile.
  async function loadRecord(exact?: string | ExactRecordTarget, keepCursor = false, options: { reloadMetadata?: boolean; silent?: boolean; afterWrite?: boolean; usePrefetch?: boolean } = {}) {
    const { silent = false, afterWrite = false, usePrefetch = false } = options;
    if (!silent) setSaveConfirmation(null);
    if (!profile || !table) return;
    const target = typeof exact === "string" ? exactRecordTarget(profile, table, exact) : exact;
    const exactRecordId = target?.id;
    const requestedVersion = target?.version;
    const loadGeneration = ++loadGenerationRef.current;
    const revisionAtStart = useWorkspace.getState().recordDataRevision;
    const schemaRevisionAtStart = useWorkspace.getState().schemaRevision;
    const metadataKey = JSON.stringify([profile, metadataProfile, table]);
    const cachedMetadata = !options.reloadMetadata && metadataRef.current?.key === metadataKey ? metadataRef.current : null;
    if (!silent) {
      setStatusHint("");
      setBusy(true);
      setError("");
      setConflictState(null);
      setConflictReady(false);
      setViewingSavedVersion(false);
      setSavedVersion(null);
      setEditing(false);
      setFieldEditing(null);
    }
    const shown = formRef.current;
    if (shown && (shown.profileName !== profile || shown.tableName !== table)) {
      setForm(null);
      setAccountingPeriodState(null);
      setTableHasLedger(false);
      setTableHasConversion(false);
      clearCommittedRowLedger();
    }
    if (!silent) {
      setLedgerFullscreen(false);
      setLedgerSearch("");
    }
    try {
      const path = `${profile}/${table}`;
      const requestedNewRow = pendingNewRowRef.current === path;
      const opened = usePrefetch && !silent && !requestedNewRow
        ? await loadOrJoinTableOpen(session, revisionAtStart, schemaRevisionAtStart, profile, metadataProfile, table, target ?? undefined, { force: !!options.reloadMetadata })
        : undefined;
      const modeForLoad = opened?.navigationMode ?? (navigationConfigPath === path ? navigationMode : tablesApi.getRecordNavigation(path).then(({ effective }) => effective));
      const loadSelectedRecord = async () => {
        if (requestedVersion) return recordsApi.getRecordVersion(profile, table, exactRecordId!, requestedVersion);
        const mode = await modeForLoad;
        if (!exactRecordId) return recordsApi.getLastRecord(profile, table, mode);
        return recordsApi.getRecordForNavigation(profile, table, exactRecordId, mode);
      };
      const [loaded, metadata, mode] = await Promise.all([
        opened ? opened.loaded : loadSelectedRecord(),
        cachedMetadata ?? opened?.metadata ?? fetchTableMetadata(session, schemaRevisionAtStart, profile, metadataProfile, table, { force: !!options.reloadMetadata }),
        modeForLoad,
      ]);
      if (loadGeneration !== loadGenerationRef.current) return;
      setNavigationMode(mode);
      setNavigationConfigPath(path);
      if (!cachedMetadata) {
        // Metadata read before a schema change is not kept for the next row.
        const upToDate = metadata.complete && schemaRevisionAtStart === useWorkspace.getState().schemaRevision;
        metadataRef.current = upToDate ? metadata : null;
        if (upToDate) lastSeenSchemaRevisionRef.current = Math.max(lastSeenSchemaRevisionRef.current, schemaRevisionAtStart);
      }
      const hydrated = hydrateLoadedRecord(profile, table, metadata, loaded, mode, exactRecordId, requestedVersion, requestedNewRow ? null : opened?.linkRecords ?? {});
      const next = hydrated.form;
      setAccountingTable(metadata.accountingTable);
      setTableScripts(metadata.scripts);
      setTableHasConversion(metadata.hasConversion);
      setCurrencySources(metadata.currencySources);
      setFieldValidations(hydrated.fieldValidations);
      setTableHasLedger(hydrated.tableHasLedger);
      setExactPositionKnown(hydrated.exactPositionKnown);
      // The same row keeps its counts on screen until they are counted again.
      if (next.id && shown?.id === next.id && shown.profileName === profile && shown.tableName === table) {
        next.childReferenceFields.forEach((index) => {
          if (shown.fields[index]?.dataKey === next.fields[index].dataKey) next.values[index] = shown.values[index];
        });
      }
      // A filter stays on until it is turned off. Reloading the shown match keeps its
      // place; any other row is outside the matches (position 0) until navigation enters them.
      const carry = requestedNewRow ? pendingCarryRef.current : undefined;
      const carriedFilter = requestedNewRow ? activeRecordFilterFromCarry(carry?.filter) : null;
      const clearCarriedFilter = requestedNewRow && carry !== undefined && carry.filter === null;
      if (clearCarriedFilter) {
        recordFilterRef.current = null;
        setRecordFilter(null);
      }
      const filter = clearCarriedFilter ? null : (carriedFilter ?? recordFilterRef.current);
      if (filter && !requestedVersion) {
        setTablePosition({ current: next.currentPosition, total: next.totalCount });
        if (carriedFilter) {
          let matchedTotal = 0;
          try {
            const matched: any = await recordsApi.getFilteredRecord(profile, table, carriedFilter.query, carriedFilter.fields, 0);
            if (loadGeneration !== loadGenerationRef.current) return;
            matchedTotal = navigationBounds(matched, { current: 1, total: 0 }).total;
          } catch {
            if (loadGeneration !== loadGenerationRef.current) return;
            matchedTotal = 0;
          }
          next.totalCount = matchedTotal;
          next.currentPosition = matchedTotal > 0 ? matchedTotal + 1 : 1;
        } else {
          next.totalCount = shown?.totalCount ?? 0;
          next.currentPosition = shown?.id && shown.id === next.id ? shown.currentPosition : 0;
          if (afterWrite && next.id) {
            // A saved row may have entered or left the matches: count them again and
            // look for it at its old place, or at the end where a new row lands.
            try {
              const matched: any = await recordsApi.getFilteredRecord(profile, table, filter.query, filter.fields, 0);
              if (loadGeneration !== loadGenerationRef.current) return;
              const total = navigationBounds(matched, { current: 1, total: 0 }).total;
              const offset = next.currentPosition > 0 && next.currentPosition <= total ? next.currentPosition - 1 : total - 1;
              const found: any = offset === 0 ? matched : offset > 0 ? await recordsApi.getFilteredRecord(profile, table, filter.query, filter.fields, offset) : null;
              if (loadGeneration !== loadGenerationRef.current) return;
              const foundRow = found?.row ?? found;
              const foundData = foundRow?.data ?? found?.data ?? foundRow ?? {};
              next.totalCount = total;
              next.currentPosition = normalizeRecordId(foundData.id ?? foundRow?.id) === next.id ? offset + 1 : 0;
            } catch {
              if (loadGeneration !== loadGenerationRef.current) return;
            }
          }
        }
        next.activeFilter = { freeQuery: filter.query, lockedValues: { ...(filter.lockedValues ?? {}) } };
      } else {
        setTablePosition(null);
      }
      if (requestedNewRow) {
        pendingNewRowRef.current = "";
        pendingCarryRef.current = undefined;
        beginNewRow(next);
        if (carry) { applyCarryMappings(next, carry.mappings, carry.sources); markAutofilled(next); }
        await hydrateLinks(next);
        if (loadGeneration !== loadGenerationRef.current) return;
        if (carriedFilter) {
          const withDisplay: ActiveRecordFilter = {
            ...carriedFilter,
            fields: carriedFilter.fields.map((field) => {
              if (field.kind !== "column" || field.display) return field;
              const fieldIndex = next.fields.findIndex((candidate) => candidate.dataKey === field.column);
              const display = fieldIndex >= 0 ? next.linkDisplayMap[fieldIndex] : undefined;
              return display ? { ...field, display } : field;
            }),
          };
          recordFilterRef.current = withDisplay;
          setRecordFilter(withDisplay);
        }
        clearCommittedRowLedger();
        setEditing(false);
      } else if (!next.id) {
        beginNewRow(next);
        if (!silent) setEditing(false);
      } else {
        if (pendingLinkHydrations(next).length) {
          await hydrateLinks(next);
          if (loadGeneration !== loadGenerationRef.current) return;
        }
        if (!silent) setEditing(false);
      }
      if (silent && (loadGeneration !== loadGenerationRef.current || editingRef.current || formRef.current?.hasUnsavedChanges || formRef.current?.id !== shown?.id)) return;
      currencyGeneration.current += 1;
      seenCurrencySources.current = rowCurrencySources(next, metadata.currencySources);
      setCurrencyNotice(null);
      setForm(next);
      lastSeenDataRevisionRef.current = Math.max(lastSeenDataRevisionRef.current, revisionAtStart);
      setViewingSavedVersion(!!requestedVersion);
      setSavedVersion(requestedVersion ?? null);
      if (next.id && !requestedVersion) setCommittedRowLedger(loaded, next.id, next.rowRevision);
      else clearCommittedRowLedger();
      if (next.id && requestedVersion) ws.rememberRecord(profile, table, next.id, requestedVersion);
      else if (next.id) ws.rememberRecord(profile, table, next.id);
      if (!keepCursor) {
        setActive(0);
        forgetVisitedFields();
      }
    } catch (e: any) {
      // A failed silent reload leaves the shown row as it was.
      if (loadGeneration === loadGenerationRef.current && !silent) {
        setForm(null);
        clearCommittedRowLedger();
        ws.clearRememberedRecord(profile, table);
        setError(translateError(e));
      }
    } finally {
      if (loadGeneration === loadGenerationRef.current && !silent) setBusy(false);
    }
  }

  /** Rows saved elsewhere move only the row count here; the shown row stays as it is. */
  async function refreshNavigationTotal() {
    const shown = formRef.current;
    if (!shown || !profile || !table) return;
    const filter = recordFilterRef.current;
    const revision = useWorkspace.getState().recordDataRevision;
    const generation = loadGenerationRef.current;
    try {
      const response: any = filter
        ? await recordsApi.getFilteredRecord(profile, table, filter.query, filter.fields, 0)
        : await recordsApi.getLastRecord(profile, table, navigationMode);
      if (generation !== loadGenerationRef.current) return;
      const lastId = Number(response?.last_id ?? response?.lastId);
      const total = navigationBoundsFromResponse(response)?.total ?? (!filter && Number.isSafeInteger(lastId) && lastId >= 0 ? lastId : null);
      if (total === null) return;
      setForm((current) => !current || current.id !== shown.id || current.profileName !== shown.profileName || current.tableName !== shown.tableName || current.totalCount === total ? current
        : { ...current, totalCount: total, currentPosition: current.id ? current.currentPosition : total > 0 ? total + 1 : 1 });
      lastSeenDataRevisionRef.current = Math.max(lastSeenDataRevisionRef.current, revision);
    } catch {
      // The count stays as it was; the next change counts again.
    }
  }

  async function openConflictReview(staleMessage: string) {
    const current = formRef.current;
    if (!current?.id || !profile || !table) {
      setError(staleMessage);
      return;
    }
    try {
      const latest: any = await recordsApi.getRecordForNavigation(profile, table, current.id, navigationMode);
      const row = latest?.row ?? latest;
      const latestData: Record<string, unknown> = row?.data ?? latest?.data ?? row ?? {};
      const latestRevision = Number(
        latestData.row_revision ?? latestData.rowRevision ?? row?.row_revision ?? row?.rowRevision ?? latest?.row_revision ?? latest?.rowRevision,
      );
      if (!Number.isFinite(latestRevision) || latestRevision < 1) {
        throw new Error(tr("msg-the-latest-server-row-did-not-include-a-valid-revision"));
      }
      const serverValues = valuesFromRow(current.fields, latestData);
      const review = reviewStaleSave({
        fields: current.fields,
        baselineValues: current.baselineValues,
        mineValues: current.values,
        serverValues,
        latestServerRevision: latestRevision,
        quantityLedgerFields: current.quantityLedgerFields,
        serverOwnedFields: current.serverOwnedFields,
        referenceDisplayFields: current.referenceDisplayFields,
        childReferenceFields: current.childReferenceFields,
      });
      setConflictState({ recordId: current.id, review, choices: {}, resolvedLinks: recordResolvedLinks(latest) });
      setConflictReady(false);
      setError("");
    } catch (error: any) {
      setError(tr("dynamic-value1-could-not-load-the-latest-server-values-value2", { value1: staleMessage || tr("record-changed-after-load"), value2: translateError(error) }));
    }
  }

  // A hidden buffer never takes the user away from the page they are on.
  useEffect(() => {
    if (!table && isActive) nav("/tables");
  }, [table, isActive, nav]);

  useEffect(() => {
    if (!table) return;
    // Both StrictMode setups use the target from the same render.
    const request = buffer.request;
    if (request) {
      handledRequestRef.current = request.sequence;
      ws.updateRecordBuffer(buffer.key, { request: undefined });
    }
    const prefetchedForm = initial.hydrated?.form;
    if (prefetchedForm && loadGenerationRef.current === 0
      && initial.metadata?.key === JSON.stringify([profile, metadataProfile, table])) {
      if (prefetchedForm.id) ws.rememberRecord(profile, table, prefetchedForm.id, initial.version);
      if (!pendingLinkHydrations(prefetchedForm).length) return;
      let cancelled = false;
      void fetchPendingLinks(prefetchedForm).then((links) => {
        if (cancelled || !links.some(({ response }) => response)) return;
        setForm((current) => {
          if (cancelled || loadGenerationRef.current !== 0 || !current || current.fields !== prefetchedForm.fields
            || current.id !== prefetchedForm.id || editingRef.current || current.hasUnsavedChanges) return current;
          const next = { ...current, values: [...current.values], linkDisplayMap: { ...current.linkDisplayMap } };
          for (const { link, response } of links) applyHydratedLink(next, link, response);
          recomputeUnsavedChanges(next);
          return next;
        });
      });
      return () => { cancelled = true; };
    }
    const initialTarget = request
      ? request.kind === "record" ? request.target : undefined
      : buffer.id ? exactRecordTarget(profile, table, buffer.id, buffer.version) ?? undefined : undefined;
    pendingNewRowRef.current = (request ? request.kind === "new" : buffer.newRecord) ? `${profile}/${table}` : "";
    pendingCarryRef.current = request?.kind === "new" ? request.initialCarry : undefined;
    // A filter belongs to its table.
    recordFilterRef.current = null;
    setRecordFilter(null);
    void loadRecord(initialTarget, false, { usePrefetch: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, profile, metadataProfile]);

  // Opening a record or a new entry of this table reuses this buffer; unsaved work is kept as a draft.
  useEffect(() => {
    const request = buffer.request;
    if (!request || request.sequence === handledRequestRef.current) return;
    handledRequestRef.current = request.sequence;
    ws.updateRecordBuffer(buffer.key, { request: undefined });
    openRequest(request);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buffer.request]);

  function openRequest(request: RecordBufferRequest) {
    if (buffer.saving) { setError(tr("record-buffer-wait-for-save")); return; }
    if (viewMode === "grid" && gridDirty) { setError(tr("msg-unsaved-changes-save-or-discard-first")); return; }
    const current = formRef.current;
    // A carried new entry would take the place of the one new entry this table keeps.
    if (request.kind === "new" && request.initialCarry
      && (buffer.kept.some((kept) => kept.row.kind === "new") || (current && hasUserEdits(current) && !current.id))) {
      setError(tr("msg-unsaved-changes-save-or-discard-first"));
      return;
    }
    if (current?.hasUnsavedChanges) {
      if (!keepDraft(current)) { setError(tr("msg-unsaved-changes-save-or-discard-first")); return; }
      pricing.reset();
      setPricingLinks({ key: "", values: {} });
    }
    setViewMode("form");
    pendingNewRowRef.current = request.kind === "new" ? `${profile}/${table}` : "";
    pendingCarryRef.current = request.kind === "new" ? request.initialCarry : undefined;
    void loadRecord(request.kind === "record" ? request.target : undefined, false, { usePrefetch: request.kind === "record" });
  }

  // Saving, discarding or leaving a restored kept row clean drops its hidden tab placeholder.
  useEffect(() => {
    const held = shownKeptRowRef.current;
    if (!held) return;
    if (!form || viewMode !== "form" || viewingSavedVersion || !userDirty || !sameRow(rowOf(form), held)) {
      shownKeptRowRef.current = null;
      ws.forgetShownRow(buffer.key);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, userDirty, viewMode, viewingSavedVersion, buffer.key]);

  // Arriving on a row whose edits were kept brings them back, as in the TUI.
  useEffect(() => {
    if (busy || !form || viewingSavedVersion || viewMode !== "form") return;
    const row = rowOf(form);
    const kept = buffer.kept.find((edits) => sameRow(edits.row, row));
    if (kept && restoreDraft(kept)) {
      shownKeptRowRef.current = row;
      ws.releaseRecordRow(buffer.key, row);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, form, buffer.kept, viewingSavedVersion, viewMode]);

  // Rows saved in any buffer show here without Refresh. Edits are never replaced:
  // a row with edits refreshes only its counts, and a busy form waits until idle.
  const refreshDecision = recordRefreshDecision({
    shown: viewMode === "form", editing, fieldEditing: fieldEditing !== null, busy, saving: !!buffer.saving,
    conflict: conflictState !== null, viewingSavedVersion, filterEntry: filterEntry !== null, linkPickerOpen,
    confirmOpen: confirmDelete || confirmSaveVersion, shownKeptRow: shownKeptRowRef.current !== null, unsaved: dirty,
  });
  useEffect(() => {
    const current = formRef.current;
    if (!isActive || !current || recordDataRevision === lastSeenDataRevisionRef.current) return;
    if (refreshDecision === "childCounts") {
      if (childCountRevisionRef.current === recordDataRevision) return;
      childCountRevisionRef.current = recordDataRevision;
      setChildCountRefresh((count) => count + 1);
      return;
    }
    if (refreshDecision !== "reload") return;
    const filter = recordFilterRef.current;
    if (filter && current.id && current.currentPosition > 0) void loadFilteredRecord(filter, current.currentPosition - 1, false, { silent: true });
    else if (current.id) void loadRecord(exactRecordTarget(profile, table, current.id) ?? current.id, true, { silent: true });
    // A blank new row stays; only its place among the rows moves.
    else void refreshNavigationTotal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, recordDataRevision, refreshDecision]);

  // New columns, scripts and validations show here without Refresh. A row with edits
  // keeps the layout it was opened with until it is saved or discarded.
  useEffect(() => {
    if (!isActive || schemaRevision === lastSeenSchemaRevisionRef.current) return;
    metadataRef.current = null;
    adjacentPrefetchRef.current.clear();
    const current = formRef.current;
    if (!current) {
      lastSeenSchemaRevisionRef.current = schemaRevision;
      return;
    }
    if (refreshDecision !== "reload") return;
    lastSeenSchemaRevisionRef.current = schemaRevision;
    if (current.id) void loadRecord(exactRecordTarget(profile, table, current.id) ?? current.id, true, { reloadMetadata: true, silent: true });
    else {
      // A blank new row stays a blank new row.
      pendingNewRowRef.current = `${profile}/${table}`;
      pendingCarryRef.current = undefined;
      void loadRecord(undefined, true, { reloadMetadata: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, schemaRevision, refreshDecision]);

  // Resting on a saved row fetches the rows before and after it, so Previous and Next show at once.
  const adjacentScope = { profile, table, navigationMode, dataRevision: recordDataRevision };
  const prefetchAdjacent = isActive && viewMode === "form" && !!form?.id && !editing && !busy && !viewingSavedVersion && !recordFilter
    && !(navigationMode === "position" && !exactPositionKnown);
  useEffect(() => {
    const shown = formRef.current;
    if (!prefetchAdjacent || !shown?.id) return;
    const { id, currentPosition, totalCount } = shown;
    const scope = adjacentScope;
    const timer = window.setTimeout(() => {
      for (const dir of [-1, 1] as const) {
        if (dir < 0 ? currentPosition <= 1 : currentPosition >= totalCount) continue;
        adjacentPrefetchRef.current.prefetch(scope, { id, position: currentPosition }, dir,
          () => recordsApi.getAdjacentRecord(profile, table, id, dir, navigationMode, currentPosition));
      }
    }, ADJACENT_PREFETCH_DELAY);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefetchAdjacent, form?.id, form?.currentPosition, form?.totalCount, profile, table, navigationMode, recordDataRevision]);

  // A table bound to the eshop first receives the shop's changes, so editing
  // starts from current data. Saving is still guarded by the shop's version.
  const eshopAvailable = useCustomEshopAvailability();
  useEffect(() => {
    if (!eshopAvailable || !table || !profile) return;
    let cancelled = false;
    void eshopApi.eshopRefreshTable(profile, table).then((result) => {
      const current = formRef.current;
      if (cancelled || !result.bound || result.received === 0 || current?.hasUnsavedChanges || editingRef.current) return;
      void loadRecord(current?.id ? exactRecordTarget(profile, table, current.id) ?? undefined : undefined);
    }).catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eshopAvailable, profile, table]);

  // Price choices live in the side panel, so editing a priced table brings it back. Not on phones,
  // where it would take the fields' room above the keyboard; the panel toggle opens it there.
  const hasPriceTools = pricing.bindings.length > 0;
  useEffect(() => {
    if (editing && hasPriceTools && !isPhone) setPanelOpen(true);
  }, [editing, hasPriceTools, isPhone]);

  const visitedRow = form ? `${form.profileName}/${form.tableName}/${form.id}` : "";
  useEffect(() => {
    const left = lastCursorRef.current;
    if (visitedRowRef.current !== visitedRow) {
      visitedRowRef.current = visitedRow;
      setVisitedFields(new Set());
    } else if (left !== null && left !== active) {
      setVisitedFields((before) => new Set(before).add(left));
    }
    lastCursorRef.current = active;
  }, [active, visitedRow]);

  const rustCheckRevision = useSyncExternalStore(subscribeRustChecks, rustChecksVersion);
  useEffect(() => {
    if (!form) return;
    ensureRustChecks(form.fields.map((field, idx) => ({ dataType: field.dataType, value: form.values[idx] ?? "" })), auth.phoneCountry).catch(() => {});
  }, [form, auth.phoneCountry]);

  /** An empty extension of an empty number stays hidden even when it would be focused, so moves skip it. */
  function extensionHiddenWhenActive(index: number) {
    return !!form && hiddenPhoneExtension(form.fields, form.values, index, index, semanticKindFor);
  }

  const fieldViews: FieldView[] = useMemo(() => {
    if (!form) return [];
    const computedSet = new Set(tableScripts.filter((s) => s.clientEvaluable && isStrictScript(s)).map((s) => s.targetColumn));
    return form.fields.map((def, idx) => {
      const value = def.fixedCurrency ?? form.values[idx] ?? "";
      // Validation-driven diagnostic takes precedence over semantic diagnostics
      const validation = fieldValidations[idx];
      let diagnostic = "";
      let diagnosticLevel: "error" | "warning" | "" = "";
      if (validation) {
        const err = validateFieldValue({ dataKey: def.dataKey, dataType: def.dataType }, value, validation);
        if (err) {
          diagnostic = err;
          diagnosticLevel = "error";
        } else {
          const warn = getValidationWarning({ dataKey: def.dataKey, dataType: def.dataType }, value, validation);
          if (warn) {
            diagnostic = warn;
            diagnosticLevel = "warning";
          }
        }
      }
      if (accountingPeriod && def.dataKey === accountingTable?.accountingDateColumn && postingDateIssue(value, accountingPeriod)) {
        diagnostic = tr("accounting-posting-date-required", { start: formatTemporal(accountingPeriod.period_start), end: formatTemporal(accountingPeriod.period_end) });
        diagnosticLevel = "error";
      }
      const kind = semanticKindFor(def.dataType);
      const diags = !diagnostic ? diagnosticsFor(kind, value) : [];
      const primary = diags[0];
      if (!diagnostic && primary) {
        diagnostic = primary.message;
        diagnosticLevel = primary.level as any;
      }
      const semanticFacts = dataFactsFor(kind, value, { timezone: auth.timezone, phoneCountry: auth.phoneCountry });
      const facts = diagnostic ? semanticFacts.filter(([label]) => label === tr("ui-corrected-value")) : semanticFacts;
      const modified = !def.fixedCurrency && (!!form.companyQueries?.[def.dataKey] || !isDerivedFieldValue(form, idx) && value !== (form.baselineValues[idx] ?? ""));
      const isBoolean = def.dataType.toLowerCase().includes("bool");
      return {
        index: idx,
        def,
        value,
        displayValue: def.dataType === "exchange_rate_mode" && value ? rateModeLabel(value) : def.catalogReference && value
          ? catalogReferenceChoices(pricingCatalog.tables, def.catalogReference).find((choice) => choice.value === value)?.label ?? tr("pricing-selection-unavailable")
          : formatFieldValue(value, def.dataType) || "—",
        diagnostic,
        diagnosticLevel,
        facts,
        modified,
        isBoolean,
        linkDisplay: form.linkDisplayMap[idx] === undefined ? undefined : form.linkDisplayMap[idx].split(" · ").map((part, index) => formatFieldValue(part, def.linkDisplayTypes?.[index] ?? "text")).join(" · "),
        filterLocked: isFilterLockedField(form, idx) || conversionInputLocked(form.fields, def, (key) => form.values[form.fields.findIndex((field) => field.dataKey === key)] ?? ""),
        isComputedScript: computedSet.has(def.dataKey),
        choices: def.dataType === "exchange_rate_mode" ? [...rateModeValues] : allowedFieldValues(validation) ?? (def.companySource ? ["", ...def.companySource.options.map((option) => option.value)] : def.currencyChoice ? ["", ...currencyCodes] : null),
      };
    });
  }, [form, tableScripts, fieldValidations, auth.timezone, auth.phoneCountry, accountingPeriod, accountingTable, dateOrder, pricingCatalog.tables, currencyCodes, rustCheckRevision]);

  // A row's currency follows the source its link field points at.
  const currencySourceKey = form ? currencySources.map((source) => form.values[form.fields.findIndex((field) => field.dataKey === source.link)] ?? "").join("\u0000") : "";
  useEffect(() => {
    const current = formRef.current;
    if (!current || !editing || viewingSavedVersion || currencySources.length === 0) return;
    // Opening a row for editing is not choosing a source.
    for (const source of currencySources) {
      const linkIndex = current.fields.findIndex((field) => field.dataKey === source.link);
      const currencyIndex = current.fields.findIndex((field) => field.dataKey === source.currency);
      const key = `${current.id}:${current.rowRevision}:${source.currency}`;
      if (linkIndex < 0 || currencyIndex < 0 || seenCurrencySources.current[key]) continue;
      const link = current.values[linkIndex] ?? "";
      const shown = current.values[currencyIndex] ?? "";
      if (shown || current.id && link === (current.baselineValues[linkIndex] ?? "")) seenCurrencySources.current[key] = { link, currency: shown };
    }
    let cancelled = false;
    const generation = currencyGeneration.current;
    const timer = window.setTimeout(async () => {
      for (const source of currencySources) {
        for (;;) {
          const before = formRef.current;
          if (cancelled || !before) return;
          const linkIndex = before.fields.findIndex((field) => field.dataKey === source.link);
          const currencyIndex = before.fields.findIndex((field) => field.dataKey === source.currency);
          if (linkIndex < 0 || currencyIndex < 0) break;
          const link = before.values[linkIndex] ?? "";
          const shown = before.values[currencyIndex] ?? "";
          const key = `${before.id}:${before.rowRevision}:${source.currency}`;
          const seen = seenCurrencySources.current[key];
          if (seen?.link === link) break;
          const paired = shown || (link && seen?.currency) || "";
          const amounts = source.amounts.map((amount) => before.values[before.fields.findIndex((field) => field.dataKey === amount)] ?? "");
          const followed = await recordsApi.followCurrencySource(profile, table, source.currency, link, !!before.fields[linkIndex].isAccountNumber,
            before.baselineValues[linkIndex] ?? "", before.baselineValues[currencyIndex] ?? "", paired, source.fill, shown, amounts.some((amount) => amount.trim() !== "")).catch(() => null);
          if (cancelled || currencyGeneration.current !== generation) return;
          if (!followed) break;
          const current = formRef.current;
          if (!current || current.id !== before.id || current.rowRevision !== before.rowRevision || current.values[linkIndex] !== link) return;
          // Retry only after an external edit; no result is applied before the snapshot matches.
          if (current.values[currencyIndex] !== shown || source.amounts.some((amount, index) => (current.values[current.fields.findIndex((field) => field.dataKey === amount)] ?? "") !== amounts[index])) continue;
          seenCurrencySources.current[key] = { link, currency: followed.paired };
          if (followed.notice) setCurrencyNotice({ source: current.linkDisplayMap[linkIndex] || current.fields[linkIndex].displayName, currency: followed.notice, selected: shown });
          if (!followed.clear_amounts && followed.currency === shown) break;
          setForm((latest) => {
            if (!latest || latest.id !== before.id || latest.rowRevision !== before.rowRevision || latest.values[linkIndex] !== link || latest.values[currencyIndex] !== shown) return latest;
            const next: FormStateShape = { ...latest, values: [...latest.values] };
            next.values[currencyIndex] = followed.currency;
            if (followed.clear_amounts) {
              for (const amount of source.amounts) {
                const index = next.fields.findIndex((field) => field.dataKey === amount);
                if (index < 0) continue;
                next.values[index] = "";
                clearDependentScriptFields(next, index, tableScriptsRef.current);
              }
            }
            recomputeUnsavedChanges(next);
            return next;
          });
          break;
        }
      }
    }, 180);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [currencySourceKey, currencySources, editing, viewingSavedVersion, profile, table, form?.id, form?.rowRevision]);

  useEffect(() => { setCurrencyNotice(null); }, [profile, table, form?.id, form?.rowRevision]);

  const currentLedgerIdentity = { profile, table, recordId, rowRevision: form?.rowRevision ?? 0 };
  const currentLedgerKey = recordLedgerKey(currentLedgerIdentity);
  const committedLedgerKey = committedLedger ? recordLedgerKey(committedLedger) : "";
  const ledgerMatchesCurrent = !!recordId && committedLedger !== null && committedLedgerKey === currentLedgerKey;
  const ledgerNotPosted = ledgerMatchesCurrent && !committedLedger?.journalId;

  useEffect(() => {
    if (!ledgerMatchesCurrent || !committedLedger?.journalId) return;
    const request = ++journalRequestRef.current;
    const requestedKey = committedLedgerKey;
    setJournalError("");
    setJournalLoading(true);
    void accountingApi.getJournal(profile, committedLedger.journalId).then((response) => {
      const current = formRef.current;
      const activeIdentity = current ? { profile, table, recordId: current.id, rowRevision: current.rowRevision } : null;
      if (request !== journalRequestRef.current || !activeIdentity || recordLedgerKey(activeIdentity) !== requestedKey) return;
      setJournalPreview(normalizeJournalResponse(response));
    }).catch((error: any) => {
      if (request === journalRequestRef.current) setJournalError(translateError(error));
    }).finally(() => {
      if (request === journalRequestRef.current) setJournalLoading(false);
    });
    return () => {
      if (request === journalRequestRef.current) journalRequestRef.current += 1;
    };
  }, [committedLedger, committedLedgerKey, ledgerMatchesCurrent, profile, table]);

  async function openConversionEvidence(tableDefinitionId: string, evidenceId: string) {
    if (evidenceOpening) return;
    const request = journalRequestRef.current;
    setEvidenceOpening(true);
    try {
      const target = await exchangeRatesApi.resolveConversionEvidenceTarget(profile, tableDefinitionId, evidenceId);
      if (request !== journalRequestRef.current) return;
      if (!tableCapabilities(auth.permissions, target.profile_name, target.table_name).canRead) throw new Error(tr("conversion-evidence-no-access"));
      ws.openExactRecord(target.profile_name, target.table_name, target.record_id);
      nav("/record?view=form");
    } catch (cause) {
      if (request === journalRequestRef.current) toast.error(translateError(cause));
    } finally {
      setEvidenceOpening(false);
    }
  }

  const ledgerBalanced = !!journalPreview && /^-?0(?:\.0+)?$/.test(journalPreview.balance.trim());
  const normalizedLedgerSearch = ledgerFullscreen ? ledgerSearch.trim().toLocaleLowerCase() : "";
  const journalCurrency = journalPreview?.currency.toUpperCase() ?? "";
  const visibleJournalLines: LedgerLine[] = journalPreview?.lines.filter((line) => !normalizedLedgerSearch || [
    line.account,
    line.description,
    line.amount,
    line.originalAmount,
    line.originalCurrency,
  ].some((value) => value.toLocaleLowerCase().includes(normalizedLedgerSearch))).map((line) => ({
    key: line.id || String(line.lineNumber),
    account: line.account,
    side: line.side,
    amount: line.amount,
    description: line.description ? translateAccountingDescription(line.description) : "",
    original: line.originalCurrency && line.originalCurrency.toUpperCase() !== journalCurrency
      ? { amount: line.originalAmount, currency: line.originalCurrency } : undefined,
    extra: /^[1-9]\d*$/.test(line.conversionEvidenceId) && /^[1-9]\d*$/.test(line.conversionTableDefinitionId) ? <Button
      variant="link" size="sm" className="h-auto p-0 text-xs" disabled={evidenceOpening}
      onClick={() => void openConversionEvidence(line.conversionTableDefinitionId, line.conversionEvidenceId)}>
      {tr("conversion-open-evidence", { id: line.conversionEvidenceId })}
    </Button> : undefined,
  })) ?? [];

  function beginFieldEdit(field: FieldView | undefined) {
    const current = formRef.current;
    if (!editing || viewingSavedVersion || !current || !field || field.def.isComputed || field.filterLocked
      || (current.id ? !recordAccess.canUpdate : !recordAccess.canInsert)) return;
    if (fieldEditing === field.index) return;
    flushComputedScripts();
    setActive(field.index);
    setFieldEditing(field.index);
  }

  function insertInput() {
    return recordFieldsRef.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>('[data-active="true"] [data-record-field-editor] :is(input, textarea)');
  }

  function setEditing(next: boolean) {
    if (next && canvasState.current.mode === "sel") {
      setCanvasPosition((current) => current?.mode === "sel" ? { ...current, mode: "nor", selection: null } : current);
    } else if (!next && editingRef.current) {
      const input = insertInput();
      const sync = canvasState.current.sync;
      leftInsert.current = input && input.selectionStart !== null && sync
        ? { rowId: sync.rowId, field: sync.active, cursor: [...input.value.slice(0, input.selectionStart)].length }
        : null;
      insertCaret.current = null;
    }
    setRecordEditing(next);
  }

  function finishFieldEdit() {
    flushComputedScripts();
    const field = fieldEditing === null ? undefined : formRef.current?.fields[fieldEditing];
    if (field && temporalInputType(field.dataType) === "date") fillShortDate(field.dataKey, formRef.current?.values[fieldEditing!] ?? "");
    setFieldEditing(null);
  }

  useEffect(() => {
    const index = pendingFieldEditorRef.current;
    if (!editing || index === null || !fieldViews[index]) return;
    pendingFieldEditorRef.current = null;
    beginFieldEdit(fieldViews[index]);
  }, [editing, fieldViews]);

  useLayoutEffect(() => {
    const caret = insertCaret.current;
    if (!editing || !caret || fieldEditing !== caret.field) return;
    const input = insertInput();
    if (input && input.selectionStart !== null) {
      const offset = [...input.value].slice(0, caret.cursor).join("").length;
      input.setSelectionRange(offset, offset);
    }
    insertCaret.current = null;
  }, [editing, fieldEditing]);

  function enterEditMode(caret?: { field: number; cursor: number }) {
    if (!form || viewingSavedVersion) return false;
    if (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert) {
      setError(form.id ? tr("record-permission-update-required") : tr("record-permission-insert-required"));
      return false;
    }
    const editable = form.fields.map((field, fieldIndex) => ({ computed: field.isComputed, filterLocked: isFilterLockedField(form, fieldIndex) }));
    const index = caret ? caret.field
      : editable[active] && !editable[active].computed && !editable[active].filterLocked ? active : firstEditableField(editable);
    // With every field filled in automatically there is nothing to type into, so stay in read mode and say why.
    if (index === null || (caret && (!fieldViews[index] || fieldViews[index].def.isComputed || fieldViews[index].filterLocked))) {
      setStatusHint(tr("record-no-editable-fields"));
      return false;
    }
    setActive(index);
    insertCaret.current = caret ?? null;
    pendingFieldEditorRef.current = index;
    setEditing(true);
    return true;
  }

  // Touch/phone: one tap on a writable field enters edit mode with that field's editor open. Rendering it inside the tap
  // lets the editor take focus within the gesture, which phones require before they raise the keyboard.
  function editFieldByTouch(field: FieldView) {
    const current = formRef.current;
    if (editing || busy || viewingSavedVersion || !current || field.def.isComputed || field.filterLocked || field.def.childReference
      || (current.id ? !recordAccess.canUpdate : !recordAccess.canInsert)) return false;
    flushSync(() => {
      flushComputedScripts();
      pendingFieldEditorRef.current = null;
      insertCaret.current = null;
      setActive(field.index);
      setStatusHint("");
      setEditing(true);
      setFieldEditing(field.index);
    });
    return true;
  }

  // Phone boolean fields render Yes/No/Clear directly so toggling takes one tap without entering edit mode first.
  function setBooleanFieldDirectly(field: FieldView, value: string) {
    const current = formRef.current;
    if (busy || viewingSavedVersion || !current || field.def.isComputed || field.filterLocked || field.def.childReference
      || (current.id ? !recordAccess.canUpdate : !recordAccess.canInsert)) return;
    openedByTapRef.current = null;
    setActive(field.index);
    setStatusHint("");
    if (!editing) {
      pendingFieldEditorRef.current = null;
      insertCaret.current = null;
      setEditing(true);
    }
    setFieldEditing(field.index);
    updateFields(current, [{ index: field.index, value }]);
  }

  // An open choice list keeps its keys to itself, except that the record's exit and save still apply: Esc closes it and leaves edit mode in one press.
  function fieldChoiceKeyDown(event: ReactKeyboardEvent) {
    event.stopPropagation();
    const action = actionIn(event, "ins", "tauri", "general", "common", "global");
    if (action !== "exit" && action !== "save") return;
    event.preventDefault();
    runCommandRef.current(action === "exit" ? "done" : "save");
  }

  // Leaving edit mode never loses changes: they stay on the row until saved or discarded.
  function leaveEditMode() {
    openedByTapRef.current = null;
    setEditing(false);
    finishFieldEdit();
  }

  // An untouched new row stays open: refreshing must not dismiss it.
  function refreshRecord() {
    const current = formRef.current;
    if (!current) return;
    adjacentPrefetchRef.current.clear();
    linkHydrationCacheRef.current.clear();
    setAccountingRefresh((value) => value + 1);
    if (recordFilter && current.id && current.currentPosition > 0) void loadFilteredRecord(recordFilter, current.currentPosition - 1);
    else if (current.id) void loadRecord(current.id, true, { reloadMetadata: true });
    else if (current.totalCount === 0) void loadRecord(undefined, false, { reloadMetadata: true });
  }

  function moveFieldEditor(direction: -1 | 1) {
    const editable = fieldViews.map((field) => ({ computed: field.def.isComputed || extensionHiddenWhenActive(field.index), filterLocked: field.filterLocked }));
    const next = adjacentEditableField(active, editable, direction) ?? adjacentEditableField(direction > 0 ? -1 : editable.length, editable, direction);
    if (next === null || next === active) return;
    openedByTapRef.current = null;
    const step = () => {
      finishFieldEdit();
      beginFieldEdit(fieldViews[next]);
    };
    // On phones/touch screens, mounting and focusing the next editor inside the tap keeps the keyboard up.
    if (isPhone || coarsePointer()) flushSync(step);
    else step();
  }

  useEffect(() => {
    if (editing) return;
    setFieldEditing(null);
  }, [editing]);

  useEffect(() => {
    // A focused phone field is scrolled clear of the keyboard by `revealField` once the keyboard is
    // up; scrolling it here first would measure the viewport the keyboard is about to cover.
    const focused = document.activeElement;
    if (isTextEntry(focused) && window.matchMedia?.("(pointer: coarse)").matches && activeLabelRef.current?.closest(".record-fields-scroll")?.contains(focused)) return;
    activeLabelRef.current?.scrollIntoView({ block: "nearest" });
  }, [active, filterActive]);

  useEffect(() => {
    if (!isActive || !narrowRequest || narrowRequest.key !== buffer.key || handledNarrow.current === narrowRequest.sequence || !form) return;
    handledNarrow.current = narrowRequest.sequence;
    if (viewMode === "grid") void setRecordView("form");
    void applyRecordFilter(narrowRequest.filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buffer.key, form, isActive, narrowRequest, viewMode]);

  useEffect(() => {
    if (!advanceAfterSave || busy || !form || form.hasUnsavedChanges) return;
    setAdvanceAfterSave(false);
    void handlePrevNext(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [advanceAfterSave, busy, form]);

  useEffect(() => {
    if (!retreatAfterRevert || busy || !form) return;
    setRetreatAfterRevert(false);
    if (!form.hasUnsavedChanges) void handlePrevNext(-1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retreatAfterRevert, busy, form]);

  useEffect(() => {
    if (!isActive || (!confirmDelete && !confirmSaveVersion)) return;
    const dismissConfirmation = (event: KeyboardEvent) => {
      if (actionIn(event, "general") !== "exit") return;
      event.preventDefault();
      setConfirmDelete(false);
      setConfirmSaveVersion(false);
    };
    window.addEventListener("keydown", dismissConfirmation);
    return () => window.removeEventListener("keydown", dismissConfirmation);
  }, [confirmDelete, confirmSaveVersion, isActive]);

  useEffect(() => {
    if (!isActive || !filterEntry) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || actionIn(event, "form_search") !== "cancel_form_search") return;
      event.preventDefault();
      cancelFilterEntry();
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [isActive, filterEntry, busy]);

  useEffect(() => {
    if (!isActive) return;
    const run = (id: string) => () => {
      runCommandRef.current(id);
    };
    const handlers: Record<string, () => void> = {};
    if (!confirmDelete && !confirmSaveVersion) {
      handlers.enter_command_mode = () => setCommandsOpen(true);
      handlers.refresh = run("refresh");
      if (dirty && !busy) handlers.save = run("save");
      if (viewMode === "form" && !filterEntry) handlers.toggle_filter = run("filter");
      if (filterEntry) {
        handlers.save = run("applyFilter");
        delete handlers.refresh;
      } else if (viewMode === "grid") {
        handlers.picker_toggle_current = run("find");
        handlers.picker_toggle = run("findTables");
        handlers.toggle_grid_view = run("view");
        delete handlers.refresh;
        delete handlers.save;
      } else if (!editing) {
        for (const [action, command] of Object.entries({ picker_toggle_current: "find", picker_toggle: "findTables", go_to_definition: "definition", previous_entry: "previous", next_entry: "next", save_and_next_entry: "saveNext", revert_and_previous_entry: "discardPrevious", revert: "discard", toggle_grid_view: "view", record_panel: "panel" })) handlers[action] = run(command);
      }
    }
    return registerActions(handlers);
  }, [isActive, editing, dirty, busy, viewMode, confirmDelete, confirmSaveVersion, filterEntry]);

  const canvasMode = canvasPosition?.rowId === canvasRowId ? canvasPosition.mode : "nor";
  const recordFieldModes: FieldModesScreen = {
    editing,
    leaveEdit: () => runCommandRef.current("done"),
    moveEditor: (direction) => { if (fieldEditing !== null && !busy) moveFieldEditor(direction); },
  };
  const filterFieldModes: FieldModesScreen = {
    editing: filterEditing,
    move: (direction) => setFilterActive((previous) => Math.max(0, Math.min(previous + direction, (filterEntry?.length ?? 0) - 1))),
    enterEdit: () => { if (!busy) setFilterEditing(true); },
    leaveEdit: () => setFilterEditing(false),
    moveEditor: (direction) => setFilterActive((previous) => (previous + direction + (filterEntry?.length ?? 0)) % Math.max(1, filterEntry?.length ?? 0)),
  };
  useFieldModes(filterEntry ? filterFieldModes : recordFieldModes, {
    modes: isActive, keys: isActive && viewMode === "form" && !confirmDelete && !confirmSaveVersion,
    extraModes: filterEntry ? ["form_search"] : [],
    selecting: !filterEntry && viewMode === "form" && canvasMode === "sel",
  });

  const canvasEnabled = isActive && viewMode === "form" && !editing && !filterEntry && !searchOpen && fieldViews.length > 0
    && !confirmDelete && !confirmSaveVersion && !commandsOpen && !noticesOpen && !conflictState;
  const canvasSync: RecordFormSync | null = form && {
    rowId: canvasRowId,
    fields: fieldViews.map((field) => ({
      name: field.def.originalDisplayName, dataKey: field.def.dataKey, dataType: field.def.dataType,
      scriptComputed: field.isComputedScript, locked: field.filterLocked, readOnly: field.def.isComputed,
    })),
    values: form.values,
    active,
    leftInsertAt: null,
    phoneCountry: auth.phoneCountry,
  };
  const canvasFieldsKey = JSON.stringify(canvasSync?.fields);
  const canvasState = useRef({ enabled: canvasEnabled, sync: canvasSync, mode: canvasMode, enterEditMode, updateFields });
  canvasState.current = { enabled: canvasEnabled, sync: canvasSync, mode: canvasMode, enterEditMode, updateFields };

  useEffect(() => {
    const key = Number(buffer.key);
    return () => {
      lastCanvasSync.current = undefined;
      canvasIo.current = canvasIo.current.then(() => recordFormApi.close(key)).catch(() => {});
    };
  }, [buffer.key]);

  useLayoutEffect(() => {
    if (!canvasEnabled) return;
    const key = Number(buffer.key);
    let registered = true;
    const unregister = registerCanvasLayer({
      first: () => canvasState.current.mode === "sel",
      abandon: () => {
        canvasIo.current = canvasIo.current.then(() => recordFormApi.abandonSequence(key)).catch(() => {});
      },
      send: async (step: Step) => {
        const { enabled, sync: current } = canvasState.current;
        if (!registered || !enabled || !current || barConfirmRef.current) return "notHandled";
        const left = leftInsert.current;
        const sync = { ...current, values: [...current.values], leftInsertAt: left?.rowId === current.rowId && left.field === current.active ? left.cursor : null };
        const request = canvasIo.current.then(() => recordFormApi.key(key, step, JSON.stringify(sync) === lastCanvasSync.current ? undefined : sync));
        canvasIo.current = request.catch(() => {});
        let response: RecordFormResponse;
        try {
          response = await request;
        } catch (cause) {
          lastCanvasSync.current = undefined;
          if (registered) setError(translateError(cause));
          throw cause;
        }
        if (leftInsert.current === left) leftInsert.current = null;
        const { outcome, mode, field, cursor, selection, values } = response;
        const latest = canvasState.current;
        const nextSync = latest.sync;
        if (!registered || !latest.enabled || !nextSync) {
          lastCanvasSync.current = undefined;
          return outcome;
        }
        lastCanvasSync.current = JSON.stringify({ ...sync, values, active: field, leftInsertAt: null });
        const currentForm = formRef.current;
        flushSync(() => {
          if (currentForm) latest.updateFields(currentForm, values.flatMap((value, index) => {
            const field = nextSync.fields[index];
            return field && !field.readOnly && !field.locked && !field.scriptComputed
              && value !== sync.values[index] && currentForm.values[index] === sync.values[index] ? [{ index, value }] : [];
          }));
          setCanvasPosition({ rowId: sync.rowId, mode, field, cursor, selection });
          if (nextSync.active === sync.active) setActive(field);
          if (outcome !== "notHandled") setStatusHint("");
          if (mode === "ins" && !latest.enterEditMode({ field, cursor })) lastCanvasSync.current = undefined;
        });
        return outcome;
      },
    });
    return () => {
      registered = false;
      unregister();
    };
  }, [buffer.key, canvasEnabled, canvasRowId, canvasFieldsKey]);

  useEffect(() => {
    if (!isActive) return;
    const unblock = registerKeymapBlocker(() => barConfirmRef.current !== null);
    const confirm = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || !barConfirmRef.current) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("[role='dialog'], [role='alertdialog'], [role='menu'], [role='listbox'], [data-record-search], .ag-root-wrapper")) return;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      const action = actionIn(event, "confirm");
      if (action === "confirm_yes" || action === "confirm_no") {
        event.preventDefault();
        if (action === "confirm_yes") barConfirmRef.current.onYes();
        else barConfirmRef.current.onKeep();
      }
    };
    const stopHint = subscribeUnhandledPlainKeys((event) => {
      if (event.isComposing || editing || barConfirmRef.current || viewMode !== "form" || viewingSavedVersion) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, select, [contenteditable], [role='dialog'], [role='alertdialog'], [role='menu'], [role='listbox'], [data-record-search], .ag-root-wrapper")) return;
      setStatusHint(tr("record-read-only-hint"));
    });
    window.addEventListener("keydown", confirm);
    return () => { unblock(); stopHint(); window.removeEventListener("keydown", confirm); };
  }, [isActive, editing, viewMode, viewingSavedVersion]);

  useEffect(() => {
    if (!isActive) return;
    const handler = (event: KeyboardEvent) => {
      const target = event.target;
      // A field's suggestion popup claims Esc to close itself; the same press still leaves edit mode.
      if (event.defaultPrevented && editing && !event.isComposing && !barConfirmRef.current && target instanceof Element
        && target.closest("[data-record-field-editor]") && actionIn(event, "ins", "tauri", "general", "common", "global") === "exit") {
        leaveEditMode();
        return;
      }
      if (event.defaultPrevented || event.isComposing || barConfirmRef.current) return;
      if (target instanceof Element && target.closest("[data-record-search], [role='dialog'], [role='alertdialog'], [role='menu'], [role='listbox'], .ag-root-wrapper")) return;
      const inFieldEditor = target instanceof Element && target.closest("[data-record-field-editor]");
      if (!inFieldEditor && target instanceof Element && target.closest("button, a[href], [role='tab']")) return;

      if (editing && fieldEditing === null && !busy && actionIn(event, "tauri") === "edit_field") {
        const element = target as HTMLElement | null;
        if (!element || (element.tagName !== "INPUT" && element.tagName !== "TEXTAREA" && !element.isContentEditable)) {
          event.preventDefault();
          beginFieldEdit(fieldViews[active]);
          return;
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
    // The state dependencies refresh the handler with the current save/load closures.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, fieldEditing, busy, dirty, active, fieldViews, isActive]);

  // A `[date_words]` today word in a date field: Rust turns it into today when the user's timezone is known, otherwise says why not.
  function fillTodayWord(dataKey: string, text: string) {
    recordsApi.todayWordDate(text, auth.timezone ?? "").then((today) => {
      const current = formRef.current;
      const index = current?.fields.findIndex((field) => field.dataKey === dataKey) ?? -1;
      if (today && current?.values[index] === text) updateFieldRef.current(dataKey, today);
    }, (hint) => storeDateHint(text, String(hint)));
  }

  // A date typed as only its day and month (`0101`): Rust gives it the year of the profile's accounting period, or says why not.
  // The field was typed while editing, so the date lands even when edit mode was left before Rust answered.
  function fillShortDate(dataKey: string, text: string) {
    recordsApi.shortDate(profile, text).then((date) => {
      const current = formRef.current;
      const index = current?.fields.findIndex((field) => field.dataKey === dataKey) ?? -1;
      if (date && current && current.values[index] === text) updateFieldsRef.current(current, [{ index, value: date }]);
    }, (hint) => storeDateHint(text, String(hint)));
  }

  function updateField(dataKey: string, value: string) {
    if (!editing || !form) return;
    updateFields(form, [{ index: form.fields.findIndex((field) => field.dataKey === dataKey), value }]);
  }

  function updateFields(form: FormStateShape, changes: { index: number; value: string }[]) {
    if (!changes.length || mutationGuard || (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert)) return;
    const next: FormStateShape = {
      ...form,
      values: [...form.values],
      baselineValues: [...form.baselineValues],
      stickyValues: { ...form.stickyValues },
      lastRowValues: { ...form.lastRowValues },
      linkDisplayMap: { ...form.linkDisplayMap },
      quantityLedgerFields: new Set(form.quantityLedgerFields),
      serverOwnedFields: new Set(form.serverOwnedFields),
      referenceDisplayFields: new Set(form.referenceDisplayFields),
      childReferenceFields: new Set(form.childReferenceFields),
    };
    let written = false;
    next.resolvedLinks = { ...next.resolvedLinks };
    for (const { index, value } of changes) {
      const field = next.fields[index];
      if (!field
        || conversionInputLocked(next.fields, field, (key) => next.values[next.fields.findIndex((candidate) => candidate.dataKey === key)] ?? "")) continue;
      const dataKey = field.dataKey;
      if (pendingPricingLinks[dataKey] && pendingPricingLinks[dataKey].id !== value) {
        setPricingLinks((before) => ({ ...before, values: Object.fromEntries(Object.entries(before.values).filter(([key]) => key !== dataKey)) }));
      }
      if (next.values[index] === value) continue;
      setFieldValue(next, index, value, true);
      markScriptOverride(next, index, tableScriptsRef.current);
      if (field.dataType === "exchange_rate_mode") clearRateModeInputs(next.fields, field, value, (key) => {
        const index = next.fields.findIndex((field) => field.dataKey === key);
        setFieldValue(next, index, "", true);
        delete next.resolvedLinks?.[key];
        delete next.linkDisplayMap[index];
      });
      // Clear transitive Steel dependents — mirrors client/src/pages/forms/scripts.rs::clear_dependent_script_fields
      clearDependentScriptFields(next, index, tableScriptsRef.current);
      written = true;
    }
    if (!written) return;
    // Re-derive dirty after clearing dependents (cleared values are not dirty)
    recomputeUnsavedChanges(next);
    setConflictReady(false);
    setForm(next);
    if (pendingLinkHydrations(next).length) hydrateFormLinksAsync(next);
  }

  function updateLinkField(fieldIndex: number, id: string, displayValues: string[]) {
    const linkColumn = form?.fields[fieldIndex]?.dataKey;
    if (linkColumn && pendingPricingLinks[linkColumn]) {
      setPricingLinks((before) => ({ ...before, values: Object.fromEntries(Object.entries(before.values).filter(([key]) => key !== linkColumn)) }));
    }
    if (!editing || !form || mutationGuard) return;
    if (conversionInputLocked(form.fields, form.fields[fieldIndex], (key) => form.values[form.fields.findIndex((field) => field.dataKey === key)] ?? "")) return;
    const next: FormStateShape = {
      ...form,
      values: [...form.values],
      baselineValues: [...form.baselineValues],
      stickyValues: { ...form.stickyValues },
      lastRowValues: { ...form.lastRowValues },
      linkDisplayMap: { ...form.linkDisplayMap },
      quantityLedgerFields: new Set(form.quantityLedgerFields),
      serverOwnedFields: new Set(form.serverOwnedFields),
      referenceDisplayFields: new Set(form.referenceDisplayFields),
      childReferenceFields: new Set(form.childReferenceFields),
    };
    next.companyQueries = { ...next.companyQueries };
    delete next.companyQueries[next.fields[fieldIndex].dataKey];
    if (next.values[fieldIndex] === id) return;
    setFieldValue(next, fieldIndex, id, true);
    markScriptOverride(next, fieldIndex, tableScriptsRef.current);
    if (!id) applyLinkHydration(next, fieldIndex, displayValues);
    clearDependentScriptFields(next, fieldIndex, tableScriptsRef.current);
    recomputeUnsavedChanges(next);
    setConflictReady(false);
    setForm(next);
    hydrateFormLinksAsync(next);
  }

  /** Puts kept edits back on the row. Edits of columns that no longer exist are named, never dropped quietly. */
  function restoreDraft({ row, draft }: KeptEdits): boolean {
    if (mutationGuard) { setError(mutationGuard); return false; }
    const current = formRef.current;
    if (!current || (row.kind === "record" && current.id !== row.id)) return false;
    if (row.kind === "new" ? !recordAccess.canInsert : !recordAccess.canUpdate) {
      setError(row.kind === "new" ? tr("record-permission-insert-required") : tr("record-permission-update-required"));
      return false;
    }
    currencyGeneration.current += 1;
    seenCurrencySources.current = {};
    const next: FormStateShape = {
      ...current, values: [...current.values], baselineValues: [...current.baselineValues],
      stickyValues: { ...draft.stickyValues }, lastRowValues: { ...draft.lastRowValues }, linkDisplayMap: {},
      quantityLedgerFields: new Set(current.quantityLedgerFields),
      serverOwnedFields: new Set(current.serverOwnedFields), referenceDisplayFields: new Set(current.referenceDisplayFields),
      childReferenceFields: new Set(current.childReferenceFields),
    };
    if (row.kind === "new") beginNewRow(next);
    const keys = new Set(snapshotFieldKeys(next));
    next.fields.forEach((field, index) => {
      if (!keys.has(field.dataKey) || !(field.dataKey in draft.values)) return;
      next.values[index] = draft.values[field.dataKey];
      next.baselineValues[index] = draft.baselineValues[field.dataKey] ?? "";
    });
    next.scriptOverrides = draft.scriptOverrides;
    const gone = Object.entries(draft.values)
      .filter(([key, value]) => !keys.has(key) && value !== (draft.baselineValues[key] ?? ""))
      .map(([key, value]) => `${key}: ${value}`);
    if (gone.length) setError(tr("record-kept-edits-columns-gone", { columns: gone.join(", ") }));
    next.id = row.kind === "new" ? "" : row.id;
    next.rowRevision = draft.rowRevision;
    for (const source of currencySources) {
      const linkIndex = next.fields.findIndex((field) => field.dataKey === source.link);
      const currencyIndex = next.fields.findIndex((field) => field.dataKey === source.currency);
      seenCurrencySources.current[`${next.id}:${next.rowRevision}:${source.currency}`] = { link: next.values[linkIndex] ?? "", currency: next.values[currencyIndex] ?? "" };
    }
    setCurrencyNotice(null);
    next.companyQueries = { ...draft.companyQueries };
    next.createOperation = draft.createOperation;
    recomputeUnsavedChanges(next);
    setForm(next);
    hydrateFormLinksAsync(next);
    return true;
  }

  async function discardInline(thenPrevious = false) {
    const current = formRef.current;
    if (!current) return;
    if (!await confirmDiscardUnsavedChanges(dirty)) return;
    clearDraft();
    ws.updateRecordBuffer(buffer.key, { saveError: "" });
    setEditing(false);
    if (thenPrevious) setRetreatAfterRevert(true);
    if (!current.id) startNewRow(current, false);
    else if (recordFilter && current.currentPosition > 0) void loadFilteredRecord(recordFilter, current.currentPosition - 1);
    else void loadRecord(current.id, true);
  }

  function applyConflictChoices() {
    if (mutationGuard) { setError(mutationGuard); return; }
    const state = conflictState;
    const current = formRef.current;
    if (!state || !current || current.id !== state.recordId) return;
    const applied = applyStaleSaveReview(state.review, state.choices);
    if (!applied.ok) {
      setError(tr("dynamic-choose-mine-or-server-for-value1", { value1: applied.missingChoices.join(", ") }));
      return;
    }
    const next: FormStateShape = {
      ...current,
      values: [...applied.values],
      baselineValues: [...applied.baselineValues],
      rowRevision: applied.rowRevision,
      resolvedLinks: state.resolvedLinks,
      hasUnsavedChanges: applied.hasUnsavedChanges,
      stickyValues: { ...current.stickyValues },
      lastRowValues: { ...current.lastRowValues },
      linkDisplayMap: {},
      quantityLedgerFields: new Set(current.quantityLedgerFields),
      serverOwnedFields: new Set(current.serverOwnedFields),
      referenceDisplayFields: new Set(current.referenceDisplayFields),
      childReferenceFields: new Set(current.childReferenceFields),
    };
    recomputeUnsavedChanges(next);
    setForm(next);
    setConflictState(null);
    setConflictReady(next.hasUnsavedChanges);
    setError("");
    toast.info(next.hasUnsavedChanges ? tr("ui-conflict-reviewed-save-again-to-retry") : tr("ui-server-version-is-current"));
    hydrateFormLinksAsync(next);
  }

  function discardConflict() {
    const id = conflictState?.recordId;
    setConflictState(null);
    setConflictReady(false);
    ws.updateRecordBuffer(buffer.key, { saveError: "" });
    setEditing(false);
    if (id) void loadRecord(id);
  }

  async function acceptLinkedVersion(linkColumn: string, id: string, version: string) {
    if (!form?.id || busy || editing || form.hasUnsavedChanges || viewingSavedVersion || mutationGuard || !recordAccess.canUpdate) return;
    if (!newerLinkedValues(form).some((link) => link.linkColumn === linkColumn && link.id === id && link.version === version)) return;
    if (pricing.setupLoading || pricing.setupError) { showSaveError(pricing.setupError || tr("pricing-wait-for-preview")); return; }
    if (pricing.bindings.some((binding) => binding.fields.some((field) => (field.via_column_name ?? field.column_name) === linkColumn))) {
      const next = { ...form, values: [...form.values], linkDisplayMap: { ...form.linkDisplayMap }, resolvedLinks: { ...form.resolvedLinks } };
      const link = next.resolvedLinks[linkColumn];
      if (link?.newer && String(link.newer.version) === version) {
        next.resolvedLinks[linkColumn] = { ...link, saved: link.newer, newer: null, status: 0 };
        applyLinkedSourceValues(next, linkColumn, link.newer.data);
        hydrateSavedLinks(next);
      }
      next.hasUnsavedChanges = true;
      setPricingLinks({ key: pricingLinkKey, values: { ...pendingPricingLinks, [linkColumn]: { id, version } } });
      setForm(next);
      return;
    }
    setBusy(true);
    setError("");
    ws.updateRecordBuffer(buffer.key, { saving: true, saveError: "" });
    try {
      await recordsApi.updateRecord(profile, table, form.id, acceptLinkVersionData(linkColumn, id, version), form.rowRevision);
      announceRecordWrite();
      await loadRecord(form.id, false, { afterWrite: true });
    } catch (error) {
      showSaveError(translateError(error));
    } finally {
      setBusy(false);
      ws.updateRecordBuffer(buffer.key, { saving: false });
    }
  }

  async function handleSave(expectedAffectedProfiles: string[] | null = null) {
    if (!form || !profile || !table || busy) return;
    if (hasCompanyDraft(form.companyQueries)) { showSaveError(tr("companies-accept-required")); return; }
    setSaveConfirmation(null);
    if (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert) {
      showSaveError(form.id ? tr("record-permission-update-required") : tr("record-permission-insert-required"));
      return;
    }
    if (mutationGuard) { showSaveError(mutationGuard); return; }
    if (accountingTable?.kind === "posting") {
      if (!accountingPeriod) { showSaveError(tr(accountingPeriodState?.kind === "conflict" ? "accounting-period-conflict" : "accounting-dates-required")); return; }
      if (accountingPeriod.status !== PERIOD_OPEN) { showSaveError(tr("accounting-closed-for-posting")); return; }
      const dateIndex = form.fields.findIndex((field) => field.dataKey === accountingTable.accountingDateColumn);
      if (dateIndex >= 0 && postingDateIssue(form.values[dateIndex] ?? "", accountingPeriod)) {
        setActive(dateIndex);
        showSaveError(tr("accounting-posting-date-required", { start: formatTemporal(accountingPeriod.period_start), end: formatTemporal(accountingPeriod.period_end) }));
        return;
      }
    }
    if (table === "fx_rules") {
      const issue = await recordsApi.fxRuleIssue(Object.fromEntries(form.fields.map((field, idx) => [field.dataKey, form.values[idx] ?? ""])));
      if (issue) { showSaveError(tr(issue)); return; }
    }
    // 1) Server-driven validation first — mirrors `validate_form_before_save` (validation.rs)
    const validationError = validateFormBeforeSave(
      form.fields.map((f) => ({ dataKey: f.dataKey, dataType: f.dataType })),
      form.values,
      fieldValidationsRef.current.map((validation, index) => form.fields[index]?.linkedValue
        || tableScriptsRef.current.some((script) => script.clientEvaluable && isStrictScript(script) && script.targetColumn === form.fields[index]?.dataKey) ? null : validation),
    );
    if (validationError) {
      // Focus the failing field like the TUI does
      const match = validationError.match(/column '([^']+)'/);
      const dataKey = match?.[1];
      if (dataKey) {
        const idx = form.fields.findIndex((f) => f.dataKey === dataKey);
        if (idx >= 0) setActive(idx);
      }
      showSaveError(validationError);
      return;
    }
    // 2) Hard semantic checks (decimal strict, etc.) — always enforced
    try {
      await ensureRustChecks(form.fields.map((field, idx) => ({ dataType: field.dataType, value: form.values[idx] ?? "" })), auth.phoneCountry);
    } catch (error) {
      showSaveError(translateError(error));
      return;
    }
    for (let i = 0; i < form.fields.length; i++) {
      if (form.referenceDisplayFields.has(i) || form.childReferenceFields.has(i)) continue;
      if (form.serverOwnedFields.has(i) || form.quantityLedgerFields.has(i)) continue;
      // Skip computed Steel targets — server recomputes them (mirrors FormState::canonical_row_data filter)
      const dk = form.fields[i].dataKey;
      if (tableScriptsRef.current.some((s) => s.clientEvaluable && isStrictScript(s) && s.targetColumn === dk)) continue;
      const kind = semanticKindFor(form.fields[i].dataType);
      if (kind === "decimal") {
        const raw = form.values[i] ?? "";
        if (raw.trim() !== "") {
          const failure = await accountingApi.decimalParse(raw).then(() => null, (error: unknown) => ({ error }));
          if (failure) {
            showSaveError(tr("dynamic-invalid-value-for-originaldisplayname-error", { originalDisplayName: form.fields[i].originalDisplayName, error: translateError(failure.error) }));
            setActive(i);
            return;
          }
        }
      } else {
        const diags = diagnosticsFor(kind, form.values[i] ?? "");
        const err = diags.find((d) => d.level === "error");
        if (err) {
          showSaveError(tr("dynamic-invalid-value-for-originaldisplayname-message", { originalDisplayName: form.fields[i].originalDisplayName, message: translateError(err.message) }));
          setActive(i);
          return;
        }
      }
    }
    setBusy(true);
    setError("");
    ws.updateRecordBuffer(buffer.key, { saving: true, saveError: "" });
    let confirmProfiles: string[] | null = null;
    try {
      const data: Record<string, unknown> = {};
      form.fields.forEach((f, idx) => {
        if (f.childReference) return;
        if (form.quantityLedgerFields.has(idx) || (f.isComputed || form.serverOwnedFields.has(idx)) && !f.sourcedCurrency && !f.sourceCurrency) return;
        // Tauri calculates unpinned targets against the submitted row.
        if (!Object.hasOwn(form.scriptOverrides ?? {}, f.dataKey) && tableScriptsRef.current.some((s) => s.clientEvaluable && s.targetColumn === f.dataKey)) return;
        if (!f.sourceCurrency && conversionInputLocked(form.fields, f, (key) => form.values[form.fields.findIndex((field) => field.dataKey === key)] ?? "")
          && form.values[idx] === form.baselineValues[idx]) return;
        data[f.dataKey] = form.values[idx] ?? "";
      });
      Object.assign(data, pendingPricingLinks);
      let savedRecordId = form.id;
      const pricingChoices = pricing.choicesForSave();
      if (form.id) {
        const response = await recordsApi.updateRecord(profile, table, form.id, data, form.rowRevision, expectedAffectedProfiles, pricingChoices);
        setForm((current) => {
          if (current?.id !== form.id) return current;
          const next = { ...current };
          initializeScriptOverrides(next, tableScriptsRef.current, response);
          return next;
        });
      } else {
        const createOperation = saveOperation(form.createOperation);
        const keyed: FormStateShape = { ...form, createOperation };
        setForm(keyed);
        const res: any = await recordsApi.createRecord(profile, table, data, pricingChoices, createOperation);
        const insertedId = res.inserted_id ?? res.insertedId ?? res.id ?? 0;
        if (insertedId !== undefined && insertedId !== null && String(insertedId).trim() !== "" && String(insertedId) !== "0") {
          const insertedRecordId = normalizeRecordId(insertedId);
          if (!insertedRecordId) throw new Error(tr("msg-the-server-returned-an-invalid-inserted-row-id"));
          savedRecordId = insertedRecordId;
          const next: FormStateShape = { ...form, id: insertedRecordId, rowRevision: Number(res.row_revision ?? res.rowRevision ?? 0), createOperation: undefined } as any;
          initializeScriptOverrides(next, tableScriptsRef.current, res);
          next.quantityLedgerFields = new Set(form.quantityLedgerFields);
          next.serverOwnedFields = new Set(form.serverOwnedFields);
          next.referenceDisplayFields = new Set(form.referenceDisplayFields);
          next.childReferenceFields = new Set(form.childReferenceFields);
          next.stickyValues = { ...form.stickyValues };
          next.lastRowValues = { ...form.lastRowValues };
          next.linkDisplayMap = { ...form.linkDisplayMap };
          next.values = [...form.values];
          next.baselineValues = [...form.baselineValues];
          syncBaseline(next);
          setForm(next);
          ws.rememberRecord(profile, table, next.id);
        }
      }
      announceRecordWrite();
      clearDraft();
      await loadRecord(savedRecordId || undefined, true, { afterWrite: true });
      setEditing(false);
      setSaveConfirmation("saved");
      toast.success(tr("gui-saved"));
      return true;
    } catch (e: any) {
      const details = parseRecordCommandError(e);
      if (details?.kind === "rate-selection-required") setRateChoiceRequest((request) => request + 1);
      if (details?.kind === "row-stale") {
        ws.updateRecordBuffer(buffer.key, { saveError: tr("record-changed-after-load") });
        await openConflictReview(tr("record-changed-after-load"));
        return;
      }
      const msg = e instanceof Error && e.message.startsWith("pricing-") ? tr(e.message) : translateError(e);
      showSaveError(msg);
      if (details?.kind === "versioned-update-confirmation" && expectedAffectedProfiles === null) confirmProfiles = details.affected_profiles ?? [];
    } finally {
      setBusy(false);
      ws.updateRecordBuffer(buffer.key, { saving: false });
    }
    // Other profiles use this row: like the TUI, ask before saving it for them too.
    if (confirmProfiles && await requestConfirm({
      title: tr("common-save"),
      description: tr("record-confirm-profiles", { profiles: confirmProfiles.join(", ") }),
      confirmLabel: tr("conversion-confirm-save"),
      cancelLabel: tr("common-cancel"),
    })) return await handleSave(confirmProfiles);
  }

  async function loadFilteredRecord(filter: ActiveRecordFilter, offset: number, entering = false, { silent = false }: { silent?: boolean } = {}) {
    if (!silent) setSaveConfirmation(null);
    if (!form || !profile || !table) return;
    const loadGeneration = ++loadGenerationRef.current;
    const revisionAtStart = useWorkspace.getState().recordDataRevision;
    if (!silent) {
      setBusy(true);
      setError("");
    }
    try {
      const filterProfile = filter.fields.some((field) => field.kind === "child") ? metadataProfile : profile;
      const response: any = await recordsApi.getFilteredRecord(filterProfile, table, filter.query, filter.fields, offset);
      if (loadGeneration !== loadGenerationRef.current) return;
      const row = response?.row ?? response;
      const data: Record<string, string> = row?.data ?? response?.data ?? row ?? {};
      if (!data || Object.keys(data).length === 0 || (entering && response?.row === null)) {
        if (silent) return;
        if (entering) { setStatusHint(tr("record-filter-no-matches")); return; }
        setError(tr("dynamic-filtered-row-target-is-no-longer-available-refresh-the-", { target: offset + 1 }));
        return;
      }
      const target = normalizeRecordId(data.id ?? row?.id);
      if (!target) {
        if (entering) { setStatusHint(tr("record-filter-no-matches")); return; }
        throw new Error("Filtered row has no record ID");
      }
      // The match's place in the whole table, shown beside its place among the matches.
      const tableNavigation: any = await recordsApi.getRecordForNavigation(profile, table, target, navigationMode).catch(() => null);
      if (loadGeneration !== loadGenerationRef.current) return;
      const tableBounds = tableNavigation ? exactRecordNavigation(target, navigationMode, tableNavigation.navigation ?? tableNavigation.row?.navigation, 0) : null;
      setTablePosition(tableBounds ? { current: tableBounds.current, total: tableBounds.total } : null);
      const bounds = navigationBounds(response, { current: offset + 1, total: 0 });
      const next: FormStateShape = {
        ...form,
        values: valuesFromRow(form.fields, data),
        baselineValues: [...form.baselineValues], stickyValues: { ...form.stickyValues }, lastRowValues: { ...form.lastRowValues },
        linkDisplayMap: {}, quantityLedgerFields: new Set(form.quantityLedgerFields),
        serverOwnedFields: new Set(form.serverOwnedFields), referenceDisplayFields: new Set(form.referenceDisplayFields), childReferenceFields: new Set(form.childReferenceFields),
        id: target, rowRevision: Number(data.row_revision ?? data.rowRevision ?? row?.row_revision ?? 0),
        currentPosition: bounds.current, totalCount: bounds.total,
        activeFilter: { freeQuery: filter.query, lockedValues: { ...(filter.lockedValues ?? {}) } },
        createOperation: undefined,
      };
      // The same row keeps its counts on screen until they are counted again.
      if (form.id === target) next.childReferenceFields.forEach((index) => { next.values[index] = form.values[index]; });
      next.resolvedLinks = recordResolvedLinks(response);
      initializeScriptOverrides(next, tableScriptsRef.current, response);
      syncBaseline(next);
      await hydrateLinks(next);
      if (loadGeneration !== loadGenerationRef.current) return;
      recomputeUnsavedChanges(next);
      if (silent && (editingRef.current || formRef.current?.hasUnsavedChanges || formRef.current?.id !== form.id)) return;
      currencyGeneration.current += 1;
      seenCurrencySources.current = rowCurrencySources(next, currencySources);
      setCurrencyNotice(null);
      setForm(next);
      if (silent && form.id === target) setChildCountRefresh((count) => count + 1);
      lastSeenDataRevisionRef.current = Math.max(lastSeenDataRevisionRef.current, revisionAtStart);
      setRecordFilter(filter);
      if (entering) { setFilterEntry(null); setStatusHint(""); }
      setViewingSavedVersion(false);
      setCommittedRowLedger(response, next.id, next.rowRevision);
      ws.rememberRecord(profile, table, target);
      if (!silent) {
        setActive(0);
        setEditing(false);
      }
    } catch (e: any) {
      if (loadGeneration === loadGenerationRef.current && !silent) {
        let cause = e;
        if (typeof cause === "string") { try { cause = JSON.parse(cause); } catch {} }
        if (entering && cause?.kind === "grpc" && cause.code === 5) setStatusHint(tr("record-filter-no-matches"));
        else setError(translateError(e));
      }
    }
    finally { if (loadGeneration === loadGenerationRef.current && !silent) setBusy(false); }
  }

  async function saveAndNext() {
    if (await handleSave()) setAdvanceAfterSave(true);
  }

  // Like the TUI, leaving a row keeps its edits as a draft to come back to.
  function moveKeepingDraft(dir: -1 | 1) {
    if (form?.hasUnsavedChanges) {
      if (!keepDraft(form)) { setError(tr("msg-unsaved-changes-save-or-discard-first")); return; }
      pricing.reset();
      setPricingLinks({ key: "", values: {} });
    }
    void handlePrevNext(dir);
  }

  /** Leaving for a row that is not a neighbour keeps the edits as a draft too. */
  function keepDraftBeforeLeaving(): boolean {
    if (!form?.hasUnsavedChanges) return true;
    if (!keepDraft(form)) { setError(tr("msg-unsaved-changes-save-or-discard-first")); return false; }
    clearDraft();
    return true;
  }

  async function jumpToEdge(edge: "first" | "last") {
    setSaveConfirmation(null);
    if (!form || !profile || !table) return;
    if (viewingSavedVersion) { setError(tr("msg-saved-version-open-current-to-navigate")); return; }
    if (!keepDraftBeforeLeaving()) return;
    if (recordFilter) {
      if (form.totalCount > 0) await loadFilteredRecord(recordFilter, edge === "first" ? 0 : form.totalCount - 1);
      return;
    }
    // The last row is the one opening the table shows.
    if (edge === "last") { await loadRecord(undefined); return; }
    // Rows are ordered by ID, so position 1 is the first row in either navigation mode;
    // loading it by ID then counts its place the way the current mode does.
    const loadGeneration = ++loadGenerationRef.current;
    setBusy(true);
    setError("");
    try {
      const response: any = await recordsApi.getRecordAtPosition(profile, table, 1);
      if (loadGeneration !== loadGenerationRef.current) return;
      const row = response?.row ?? response;
      const id = normalizeRecordId((row?.data ?? response?.data ?? {}).id ?? row?.id);
      if (!id) { setStatusHint(tr("record-no-rows")); return; }
      await loadRecord(id);
    } catch (e: any) {
      if (loadGeneration === loadGenerationRef.current) setError(translateError(e));
    } finally {
      if (loadGeneration === loadGenerationRef.current) setBusy(false);
    }
  }

  function startNewRecord() {
    if (!form || !keepDraftBeforeLeaving()) return;
    startNewRow(form);
  }

  async function handlePrevNext(dir: -1 | 1) {
    setSaveConfirmation(null);
    if (!form || !profile || !table) return;
    if (viewingSavedVersion) { setError(tr("msg-saved-version-open-current-to-navigate")); return; }
    if (recordFilter) {
      if (!form.id && dir > 0) return;
      // A row outside the matches enters them at the first (next) or last (previous) match.
      const offset = !form.id ? form.totalCount - 1
        : form.currentPosition > 0 ? form.currentPosition - 1 + dir
        : dir < 0 ? form.totalCount - 1 : 0;
      if (form.id && dir > 0 && offset >= form.totalCount) {
        if (recordAccess.canInsert) startNewRow(form, false);
        else setStatusHint(tr("record-last-row"));
        return;
      }
      if (offset < 0 || offset >= form.totalCount) return;
      await loadFilteredRecord(recordFilter, offset);
      return;
    }
    if (navigationMode === "position" && !exactPositionKnown) {
      setError(tr("msg-this-row-was-opened-by-id-but-its-ordinal-position-is-u"));
      return;
    }
    // New entry (empty id) sits at currentPosition == totalCount+1; Prev must go back to last saved row
    if (!form.id) {
      if (dir < 0 && form.currentPosition > 1) {
        setBusy(true);
        setError("");
        try {
          const last: any = await recordsApi.getLastRecord(profile, table, navigationMode);
          const row = last.row ?? last.data ?? last;
          const data: Record<string, string> = row?.data ?? row ?? {};
          if (!data || Object.keys(data).length === 0) return;
          const idRaw = data.id ?? row?.id ?? last.last_id ?? last.lastId ?? "";
          const id = normalizeRecordId(idRaw);
          if (!id) return;
          const lastBounds = adjacentRecordNavigation(last, {
            mode: navigationMode,
            direction: -1,
            previous: { current: form.currentPosition, total: form.totalCount },
            recordId: id,
          });
          const next: FormStateShape = {
            ...form,
            values: form.fields.map((f) => (f.dataKey.startsWith("__") ? "" : data[f.dataKey] != null ? String(data[f.dataKey]) : "")),
            baselineValues: [...form.baselineValues],
            stickyValues: { ...form.stickyValues },
            lastRowValues: { ...form.lastRowValues },
            linkDisplayMap: {},
            quantityLedgerFields: new Set(form.quantityLedgerFields),
            serverOwnedFields: new Set(form.serverOwnedFields),
            referenceDisplayFields: new Set(form.referenceDisplayFields),
            childReferenceFields: new Set(form.childReferenceFields),
            id,
            rowRevision: Number(data.row_revision ?? data.rowRevision ?? row?.row_revision ?? 0),
            totalCount: lastBounds.total,
            currentPosition: lastBounds.current,
            createOperation: undefined,
          };
          next.resolvedLinks = recordResolvedLinks(last);
          initializeScriptOverrides(next, tableScriptsRef.current, last);
          syncBaseline(next);
          await hydrateLinks(next);
          recomputeUnsavedChanges(next);
          currencyGeneration.current += 1;
          seenCurrencySources.current = rowCurrencySources(next, currencySources);
          setCurrencyNotice(null);
          setForm(next);
          setViewingSavedVersion(false);
          setCommittedRowLedger(last, next.id, next.rowRevision);
          ws.rememberRecord(profile, table, next.id);
          setActive(0);
          setEditing(false);
        } catch (e: any) {
          setError(translateError(e));
        } finally {
          setBusy(false);
        }
      }
      return;
    }
    // A neighbour fetched ahead shows at once; one still on its way is awaited, never asked for twice.
    const anchor: AdjacentAnchor = { id: form.id, position: form.currentPosition };
    const ready = adjacentPrefetchRef.current.ready(adjacentScope, anchor, dir);
    const pending = ready ? undefined : adjacentPrefetchRef.current.pending(adjacentScope, anchor, dir);
    const loadGeneration = ++loadGenerationRef.current;
    if (!ready) setBusy(true);
    setError("");
    try {
      const r: any = ready ?? await pending ?? await recordsApi.getAdjacentRecord(profile, table, form.id, dir, navigationMode, form.currentPosition);
      if (loadGeneration !== loadGenerationRef.current) return;
      const data: Record<string, string> = r.row?.data ?? r.data ?? {};
      if (!data || Object.keys(data).length === 0) {
        if (dir > 0 && !recordAccess.canInsert) {
          setStatusHint(tr("record-last-row"));
        } else if (dir > 0) {
          const bounds = navigationBounds(r, { current: form.currentPosition, total: form.totalCount });
          const next: FormStateShape = {
            ...form,
            values: [...form.values],
            baselineValues: [...form.baselineValues],
            stickyValues: { ...form.stickyValues },
            lastRowValues: { ...form.lastRowValues },
            linkDisplayMap: { ...form.linkDisplayMap },
            quantityLedgerFields: new Set(form.quantityLedgerFields),
            serverOwnedFields: new Set(form.serverOwnedFields),
            referenceDisplayFields: new Set(form.referenceDisplayFields),
            childReferenceFields: new Set(form.childReferenceFields),
            totalCount: bounds.total,
            currentPosition: bounds.current,
          };
          beginNewRow(next);
          clearCommittedRowLedger();
          currencyGeneration.current += 1;
          seenCurrencySources.current = rowCurrencySources(next, currencySources);
          setCurrencyNotice(null);
          setForm(next);
          setViewingSavedVersion(false);
          setEditing(false);
          setActive(0);
        }
        return;
      }
      const nextId = normalizeRecordId(data.id ?? r.row?.id) ?? form.id;
      const bounds = adjacentRecordNavigation(r, {
        mode: navigationMode,
        direction: dir,
        previous: { current: form.currentPosition, total: form.totalCount },
        recordId: nextId,
      });
      const next: FormStateShape = {
        ...form,
        values: form.fields.map((f) => (f.dataKey.startsWith("__") ? "" : data[f.dataKey] != null ? String(data[f.dataKey]) : "")),
        baselineValues: [...form.baselineValues],
        stickyValues: { ...form.stickyValues },
        lastRowValues: { ...form.lastRowValues },
        linkDisplayMap: {},
        quantityLedgerFields: new Set(form.quantityLedgerFields),
        serverOwnedFields: new Set(form.serverOwnedFields),
        referenceDisplayFields: new Set(form.referenceDisplayFields),
        childReferenceFields: new Set(form.childReferenceFields),
        id: nextId,
        rowRevision: Number(data.row_revision ?? data.rowRevision ?? 0),
        totalCount: bounds.total,
        currentPosition: bounds.current,
        createOperation: undefined,
      };
      next.resolvedLinks = recordResolvedLinks(r);
      initializeScriptOverrides(next, tableScriptsRef.current, r);
      syncBaseline(next);
      await hydrateLinks(next);
      if (loadGeneration !== loadGenerationRef.current) return;
      recomputeUnsavedChanges(next);
      currencyGeneration.current += 1;
      seenCurrencySources.current = rowCurrencySources(next, currencySources);
      setCurrencyNotice(null);
      setForm(next);
      setViewingSavedVersion(false);
      setCommittedRowLedger(r, next.id, next.rowRevision);
      ws.rememberRecord(profile, table, next.id);
      setActive(0);
      setEditing(false);
    } catch (e: any) {
      if (loadGeneration === loadGenerationRef.current) setError(translateError(e));
    } finally {
      // Busy is only this step's when it waited for the server and no newer load took over.
      if (!ready && loadGeneration === loadGenerationRef.current) setBusy(false);
    }
  }

  async function applyRecordFilter(filter: ActiveRecordFilter, entering = false) {
    const query = normalizeRecordFilterQuery(filter.query);
    if ((!query && filter.fields.length === 0) || !profile || !table || !form) return;
    if (form.hasUnsavedChanges) { setError(tr("msg-unsaved-changes-save-or-discard-before-changing-the-fil")); return; }
    await loadFilteredRecord({ query, fields: filter.fields }, 0, entering);
  }

  function emptyFilterField(field: FormStateShape["fields"][number]): SearchField {
    if (field.childReference) return { kind: "child", table: field.childReference.table, column: field.childReference.column, value: "" };
    if (field.isLink) return { kind: "linked", column: field.dataKey, value: "" };
    return { kind: "column", column: field.dataKey, value: "", exact: false };
  }

  function updateFilterSlot(slot: FilterSlot, value: string, display?: string) {
    const def = form?.fields[slot.fieldIndex];
    if (!def) return;
    const field: SearchField = display !== undefined
      ? { kind: "column", column: def.dataKey, value, exact: true }
      : { ...emptyFilterField(def), value };
    setFilterEntry((slots) => {
      const index = slots?.findIndex((entry) => entry.id === slot.id) ?? -1;
      if (!slots || index < 0) return slots;
      const next = [...slots];
      next[index] = { ...slots[index], field, display: display ?? null };
      // Filling the last slot for a child link opens another one under it; clearing never removes slots.
      if (field.kind === "child" && field.value.trim()
        && !next.slice(index + 1).some((entry) => entry.fieldIndex === slot.fieldIndex)) {
        next.splice(index + 1, 0, { id: Math.max(...next.map((entry) => entry.id)) + 1, fieldIndex: slot.fieldIndex, field: { ...field, value: "" }, display: null });
      }
      return next;
    });
  }

  function toggleRecordFilter() {
    if (recordFilter || form?.activeFilter) { clearRecordFilter(); return; }
    setEditing(false);
    setError("");
    setStatusHint("");
    setFilterActive(0);
    setFilterEditing(false);
    setFilterEntry(form?.fields.flatMap((field, fieldIndex) => field.childReference
      || (!field.dataKey.startsWith("__") && !form.referenceDisplayFields.has(fieldIndex))
      ? [{ id: fieldIndex, fieldIndex, field: emptyFilterField(field), display: null }] : []) ?? []);
  }

  function cancelFilterEntry() {
    if (busy) loadGenerationRef.current++;
    setBusy(false);
    setFilterEntry(null);
    setFilterEditing(false);
    setStatusHint("");
    setError("");
  }

  function clearFilterEntry() {
    if (!form) return;
    setFilterActive(0);
    setFilterEditing(false);
    setStatusHint("");
    setError("");
    setFilterEntry(form.fields.flatMap((field, fieldIndex) => field.childReference
      || (!field.dataKey.startsWith("__") && !form.referenceDisplayFields.has(fieldIndex))
      ? [{ id: fieldIndex, fieldIndex, field: emptyFilterField(field), display: null }] : []));
  }

  function moveFilterEditor(direction: -1 | 1) {
    const count = filterEntry?.length ?? 0;
    if (count === 0) return;
    const step = () => {
      setFilterActive((previous) => (previous + direction + count) % count);
      setFilterEditing(true);
    };
    if (isPhone || coarsePointer()) flushSync(step);
    else step();
  }

  function submitFilterEntry() {
    const fields: SearchField[] = (filterEntry ?? []).flatMap((slot) => {
      const value = slot.field.value.trim();
      return value ? [{ ...slot.field, value, display: slot.display ?? undefined }] : [];
    });
    if (!fields.length) { setStatusHint(tr("record-filter-empty")); return; }
    setStatusHint("");
    void applyRecordFilter({ query: "", fields }, true);
  }

  function clearRecordFilter() {
    if (!form) return;
    if (hasUnsavedChangesBeyondFilterLock(form) || pricing.dirty || Object.keys(pendingPricingLinks).length > 0) {
      setError(tr("msg-unsaved-changes-save-or-discard-before-clearing-the-fil"));
      return;
    }
    const stayOnNewRow = !form.id;
    recordFilterRef.current = null;
    setRecordFilter(null);
    setTablePosition(null);
    if (stayOnNewRow) {
      pendingNewRowRef.current = `${profile}/${table}`;
      pendingCarryRef.current = undefined;
      void loadRecord(undefined);
    } else {
      void loadRecord(form.id);
    }
  }

  async function handleDelete() {
    if (!recordId) return;
    if (!recordAccess.canDelete) { setConfirmDelete(false); setError(tr("record-permission-delete-required")); return; }
    if (form?.hasUnsavedChanges) {
      setConfirmDelete(false);
      setError(tr("msg-unsaved-changes-save-or-discard-before-deleting-this-re"));
      return;
    }
    if (mutationGuard) { setError(mutationGuard); return; }
    setBusy(true);
    try {
      await recordsApi.deleteRecord(profile, table, recordId, form?.rowRevision ?? 0);
      announceRecordWrite();
      setConfirmDelete(false);
      await loadRecord();
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveVersion() {
    if (!recordId) return;
    if (!recordAccess.canSaveVersion) { setConfirmSaveVersion(false); setError(tr("record-permission-save-version-required")); return; }
    const blocked = saveVersionGuard({ viewingSavedVersion, dirty: !!form?.hasUnsavedChanges });
    if (blocked) { setConfirmSaveVersion(false); setError(blocked); return; }
    setBusy(true);
    try {
      const response: any = await recordsApi.saveRowVersion(profile, table, recordId, form?.rowRevision ?? 0);
      announceRecordWrite();
      void refreshNavigationTotal();
      setConfirmSaveVersion(false);
      setViewingSavedVersion(true);
      setSavedVersion(normalizeRecordVersion(response?.saved_version ?? response?.savedVersion));
      setEditing(false);
      setLinkPickerOpen(false);
      setConfirmDelete(false);
      setConflictState(null);
      setConflictReady(false);
      toast.success(tr("gui-saved-version"));
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  function openExactRecordNow(target: ExactRecordTarget) {
    if (!ws.openExactRecord(target.profile, target.table, target.id, target.version)) setError(tr("msg-cannot-open-the-selected-record"));
  }

  async function leaveRecord(path: string | number) {
    if (!await confirmDiscardUnsavedChanges()) return;
    if (typeof path === "number") nav(path); else nav(path);
  }

  function requestExactRecord(profileName: string, tableName: string, id: unknown, version?: unknown) {
    const target = exactRecordTarget(profileName, tableName, id, version);
    if (!target) {
      setError(tr("msg-cannot-open-a-record-without-a-valid-profile-table-and-"));
      return;
    }
    openExactRecordNow(target);
  }

  function startNewRow(current: FormStateShape, edit = true) {
    setSaveConfirmation(null);
    if (!recordAccess.canInsert) { setError(tr("record-permission-insert-required")); return; }
    pricing.reset();
    setPricingLinks({ key: "", values: {} });
    const next: FormStateShape = {
      ...current,
      values: [...current.values],
      baselineValues: [...current.baselineValues],
      stickyValues: { ...current.stickyValues },
      lastRowValues: { ...current.lastRowValues },
      linkDisplayMap: { ...current.linkDisplayMap },
      quantityLedgerFields: new Set(current.quantityLedgerFields),
      serverOwnedFields: new Set(current.serverOwnedFields),
      referenceDisplayFields: new Set(current.referenceDisplayFields),
      childReferenceFields: new Set(current.childReferenceFields),
    };
    beginNewRow(next);
    clearCommittedRowLedger();
    currencyGeneration.current += 1;
    seenCurrencySources.current = rowCurrencySources(next, currencySources);
    setCurrencyNotice(null);
    setForm(next);
    setViewingSavedVersion(false);
    const firstEditable = firstEditableField(
      next.fields.map((field, index) => ({ computed: field.isComputed, filterLocked: isFilterLockedField(next, index) })),
    ) ?? 0;
    forgetVisitedFields();
    setActive(firstEditable);
    if (edit) pendingFieldEditorRef.current = firstEditable;
    setEditing(edit);
  }

  function handleGoToDefinition(view: FieldView) {
    if (!form) return;
    const field = form.fields[view.index];
    if (field && isCompanyTable(field.linkTargetTable) && (!form.values[view.index] || form.companyQueries?.[field.dataKey])) {
      ws.openRecordBuffer(profile, COMPANY_DIRECTORY_TABLE, true);
      return;
    }
    if (field?.childReference && form.id) {
      const child = field.childReference;
      const mappings = carryFieldsFor(form.carry.effective, { kind: "child", table: child.table, link_column: child.column });
      try {
        ws.openRecordBuffer(child.profile, child.table, true, {
          mappings, sources: carrySourceValues(form, mappings),
          filter: { freeQuery: "", lockedValues: { [child.column]: form.id } },
        });
      } catch (cause) { setError(translateError(cause)); }
      return;
    }
    const target = resolveGoToDefinition(form, view.index);
    if (!target) {
      setError(tr("msg-go-to-definition-unavailable-for-this-field"));
      return;
    }
    if (target.kind === "row") {
      const [p, t] = target.path.split("/");
      requestExactRecord(p, t, target.recordId);
    } else if (target.kind === "newRow") {
      const [p, t] = target.path.split("/");
      const mappings = carryFieldsFor(form.carry.effective, { kind: "parent", link_column: field.dataKey });
      try {
        ws.openRecordBuffer(p, t, true, { mappings, sources: carrySourceValues(form, mappings), filter: null });
      } catch (cause) { setError(translateError(cause)); }
    }
  }

  const accountingTools = <AccountingRecordTools
    profile={profile}
    table={table}
    role={accountingTable}
    context={buffer.accountingContext}
    journalId={committedLedger?.recordId === recordId ? committedLedger.journalId : null}
    rowRevision={form?.rowRevision ?? 0}
    refreshKey={accountingRefresh + recordDataRevision}
    disabled={busy || editing || dirty || gridDirty || viewingSavedVersion}
    onBusyChange={(saving) => { setBusy(saving); ws.updateRecordBuffer(buffer.key, { saving }); }}
    onReload={async (id) => { announceRecordWrite(); if (!formRef.current?.hasUnsavedChanges && !gridDirty) { setViewMode("form"); await loadRecord(id ?? (formRef.current?.id || undefined)); } }}
    onProfilePeriod={setAccountingPeriodState}
    onReturn={leaveRecord}
  />;

  const navigationDisabled = viewingSavedVersion || busy || filterEntry !== null;
  const positionUnavailable = navigationMode === "position" && !exactPositionKnown;
  const previousRecordDisabled = !form || navigationDisabled || (recordFilter
    ? form.totalCount === 0 || (form.id ? form.currentPosition === 1 : false)
    : positionUnavailable || (!form.id && form.currentPosition <= 1));
  const nextRecordDisabled = !form || navigationDisabled || (recordFilter
    ? form.totalCount === 0 || !form.id
    : positionUnavailable || !form.id);

  function closeCurrentTab() {
    void (async () => {
      const current = useWorkspace.getState().recordBuffers.find((candidate) => candidate.key === buffer.key);
      if (!current || !recordTabCanClose(current) || !await confirmUnsavedChanges(current.dirty || current.kept.length > 0)) return;
      discardRecordBuffer(current.key);
      ws.closeRecordBuffer(current.key);
    })();
  }

  function buildCommands(): RecordCommand[] {
    const hasUnsaved = viewMode === "grid" ? gridDirty : dirty;
    const unsavedBlock = hasUnsaved ? tr("msg-unsaved-changes-save-or-discard-first") : undefined;
    const findBlocked = viewMode === "grid" ? unsavedBlock : (dirty && !form?.hasUnsavedChanges ? unsavedBlock : undefined);
    const findTables: RecordCommand = { id: "findTables", label: tr("record-search-tables"), keys: keysFor("picker_toggle"), group: "navigate", run: onFindTables };
    const find: RecordCommand = { id: "find", label: tr("record-command-find"), keys: keysFor("picker_toggle_current"), inBar: !editing && !hasUnsaved, blocked: findBlocked, group: "navigate", run: onFind };
    // The typed :print, :bn, :bp and :bc, listed so they need not be known by heart.
    const appCommands: RecordCommand[] = [
      { id: "print", label: tr("msg-print"), group: "record", run: () => void leaveRecord("/print") },
      { id: "nextTab", label: tr("keybindings-action-next-buffer"), keys: keysFor("next_buffer"), group: "tabs", run: () => ws.switchRecordBuffer(true) },
      { id: "previousTab", label: tr("keybindings-action-previous-buffer"), keys: keysFor("previous_buffer"), group: "tabs", run: () => ws.switchRecordBuffer(false) },
      { id: "closeTab", label: tr("keybindings-action-close-buffer"), keys: keysFor("close_buffer"), group: "tabs", run: closeCurrentTab },
    ];
    if (viewMode === "grid") {
      return [find, findTables, { id: "view", label: tr("record-view-form"), keys: keysFor("toggle_grid_view"), inBar: true, group: "view",
        run: () => gridSelectedIdRef.current && !gridDirty ? openGridRecord(gridSelectedIdRef.current) : void setRecordView("form") }, ...appCommands];
    }
    if (!form) return [find, findTables, ...appCommands];
    const working = busy ? tr("gui-working") : undefined;
    const savedVersionBlock = viewingSavedVersion ? tr("gui-saved-version-read-only") : undefined;
    if (filterEntry) return [
      { id: "applyFilter", label: isPhone ? tr("record-filter-on") : tr("common-save"), keys: keysFor("save"), inBar: true, primary: isPhone, blocked: working, run: submitFilterEntry },
      { id: "cancelFilter", label: tr("common-cancel"), keys: keysFor("cancel_form_search"), inBar: true, run: cancelFilterEntry },
      ...(isPhone ? [
        { id: "previousField", label: tr("keybindings-action-move-up"), group: "navigate" as const, blocked: working, run: () => moveFilterEditor(-1) },
        { id: "nextField", label: tr("keybindings-action-move-down"), group: "navigate" as const, blocked: working, run: () => moveFilterEditor(1) },
      ] : []),
    ];
    const writeBlock = working ?? savedVersionBlock ?? (form.id ? (!recordAccess.canUpdate ? tr("record-permission-update-required") : undefined) : (!recordAccess.canInsert ? tr("record-permission-insert-required") : undefined));
    const nothingToSave = !dirty ? tr("record-nothing-changed") : undefined;
    const editingBlock = unsavedBlock ?? (editing ? tr("record-finish-editing-first") : undefined);
    const noRow = !recordId ? tr("record-no-saved-row") : undefined;
    // Leaving the row keeps its edits as a draft; edits only the pricing tools hold cannot be kept.
    const leaveBlock = dirty && !form.hasUnsavedChanges ? tr("msg-unsaved-changes-save-or-discard-first") : undefined;
    const noRows = (recordFilter ? form.totalCount === 0 : !form.id && form.totalCount === 0) ? tr("record-no-rows") : undefined;
    const edgeBlock = working ?? savedVersionBlock ?? leaveBlock ?? noRows;
    const newBlock = working ?? savedVersionBlock ?? (!recordAccess.canInsert ? tr("record-permission-insert-required") : undefined)
      ?? (!form.id && form.hasUnsavedChanges ? tr("msg-unsaved-changes-save-or-discard-first") : undefined) ?? leaveBlock ?? (editing ? tr("record-finish-editing-first") : undefined);
    const fieldSteps: RecordCommand[] = editing ? [
      { id: "previousField", label: tr("keybindings-action-move-up"), group: "navigate", blocked: working, run: () => moveFieldEditor(-1) },
      { id: "nextField", label: tr("keybindings-action-move-down"), group: "navigate", blocked: working, run: () => moveFieldEditor(1) },
    ] : [];
    return [
      { id: "edit", label: tr("gui-edit"), keys: keysFor("enter_edit_mode_before"), inBar: !editing, primary: !dirty, blocked: writeBlock, group: "record", run: enterEditMode },
      { id: "refresh", label: tr("common-refresh"), keys: keysFor("refresh"), icon: <RefreshIcon busy={busy} />, inBar: !editing && !dirty, blocked: working ?? savedVersionBlock ?? editingBlock, group: "record", run: refreshRecord },
      { id: "done", label: tr("record-command-done"), keys: keysFor("exit"), inBar: editing, group: "record", run: leaveEditMode },
      { id: "save", label: conflictReady ? tr("gui-retry-save") : tr("common-save"), keys: keysFor("save"), inBar: editing || dirty, primary: editing || dirty, blocked: writeBlock ?? nothingToSave, group: "record", run: () => { setConflictReady(false); void handleSave(); } },
      { id: "saveNext", label: tr("gui-save-next"), keys: editing ? undefined : keysFor("save_and_next_entry"), inBar: dirty, blocked: writeBlock ?? nothingToSave, group: "record", run: () => void saveAndNext() },
      { id: "discard", label: tr("common-discard"), keys: editing ? undefined : keysFor("revert"), inBar: dirty && !editing, blocked: working ?? savedVersionBlock, group: "record", run: () => void discardInline() },
      { id: "discardPrevious", label: tr("keybindings-action-revert-and-previous-entry"), keys: editing ? undefined : keysFor("revert_and_previous_entry"), blocked: working ?? savedVersionBlock, group: "record", run: () => void discardInline(true) },
      // One tap away on phones in read mode; the wide bar stays as it was.
      { id: "new", label: tr("record-command-new"), icon: <Plus className="size-4" />, inBar: isPhone && !editing && !dirty && recordAccess.canInsert && !viewingSavedVersion,
        blocked: newBlock, group: "record", run: startNewRecord },
      find,
      findTables,
      { id: "filter", label: recordFilter || form.activeFilter ? tr("record-filter-off") : tr("record-filter-on"), keys: keysFor("toggle_filter"),
        blocked: working ?? savedVersionBlock ?? (filterDirty ? tr("msg-unsaved-changes-save-or-discard-first") : undefined), group: "view", run: toggleRecordFilter },
      { id: "definition", label: tr("keybindings-action-go-to-definition"), keys: keysFor("go_to_definition"), group: "navigate", run: () => { const view = fieldViews[active]; if (view) handleGoToDefinition(view); } },
      { id: "view", label: tr("record-view-grid"), keys: keysFor("toggle_grid_view"), inBar: !editing && !userDirty, blocked: working ?? (userDirty ? tr("msg-unsaved-changes-save-or-discard-first") : undefined), group: "view", run: () => void setRecordView("grid") },
      { id: "previous", label: tr("record-command-previous"), keys: keysFor("previous_entry"), blocked: previousRecordDisabled ? (working ?? savedVersionBlock ?? tr("record-no-previous-row")) : undefined, group: "navigate", run: () => moveKeepingDraft(-1) },
      { id: "next", label: tr("record-command-next"), keys: keysFor("next_entry"), blocked: nextRecordDisabled ? (working ?? savedVersionBlock ?? tr("record-last-row")) : undefined, group: "navigate", run: () => moveKeepingDraft(1) },
      { id: "first", label: tr("record-command-first"), group: "navigate",
        blocked: edgeBlock ?? (recordFilter && form.id && form.currentPosition === 1 ? tr("record-no-previous-row") : undefined), run: () => void jumpToEdge("first") },
      { id: "last", label: tr("record-command-last"), group: "navigate",
        blocked: edgeBlock ?? (recordFilter && form.id && form.currentPosition === form.totalCount ? tr("record-last-row") : undefined), run: () => void jumpToEdge("last") },
      ...fieldSteps,
      ...(tableHasLedger || accountingTable || pricing.bindings.length > 0 || tableHasConversion ? [{ id: "panel", label: panelOpen ? tr("record-panel-hide") : tr("record-panel-show"), keys: keysFor("record_panel"), group: "view" as const, run: () => setPanelOpen((open) => !open) }] : []),
      ...(viewingSavedVersion ? [] : [
        { id: "saveVersion", label: tr("gui-save-version"), blocked: working ?? noRow ?? (!recordAccess.canSaveVersion ? tr("record-permission-save-version-required") : undefined) ?? saveVersionBlockedReason ?? editingBlock, group: "record" as const, run: () => setConfirmSaveVersion(true) },
        { id: "delete", label: tr("td-tab-delete"), blocked: working ?? noRow ?? (!recordAccess.canDelete ? tr("record-permission-delete-required") : undefined) ?? (dirty ? tr("msg-save-or-discard-the-draft-before-deleting-this-record") : undefined) ?? editingBlock, group: "danger" as const, run: () => setConfirmDelete(true) },
      ]),
      ...appCommands,
    ];
  }

  const commands = buildCommands();

  function runCommand(id: string) {
    const command = commands.find((candidate) => candidate.id === id);
    if (!command) { setStatusHint(tr("msg-command-not-available-here")); return; }
    if (command.blocked) { setStatusHint(command.blocked); return; }
    setStatusHint("");
    setError("");
    command.run();
  }

  function runCommandLine(action: CommandLineAction) {
    switch (action.kind) {
      case "save": runCommand("save"); return;
      case "save_and_next_entry": runCommand("saveNext"); return;
      case "revert": runCommand("discard"); return;
      case "revert_and_previous_entry": runCommand("discardPrevious"); return;
      case "delete_entry": runCommand("delete"); return;
      case "save_version": runCommand("saveVersion"); return;
      case "print": void leaveRecord("/print"); return;
      case "keybindings": void leaveRecord("/diagnostics/keybindings"); return;
      case "toggle_filter": runCommand("filter"); return;
      case "next_buffer": ws.switchRecordBuffer(true); return;
      case "previous_buffer": ws.switchRecordBuffer(false); return;
      case "close_buffer": closeCurrentTab(); return;
      case "jump_to_row":
        if (viewMode === "grid" ? gridDirty : (dirty && !form?.hasUnsavedChanges)) {
          setStatusHint(tr("msg-unsaved-changes-save-or-discard-first"));
          return;
        }
        if (viewMode === "grid") openGridRecord(action.id);
        else if (recordFilter && form) {
          // While filtered, `:n` moves to the n-th match.
          const number = Number(action.id);
          if (number > form.totalCount) setStatusHint(tr("record-filter-only-matches", { count: form.totalCount }));
          else {
            if (form.hasUnsavedChanges) { keepDraft(form); clearDraft(); }
            void loadFilteredRecord(recordFilter, number - 1);
          }
        }
        else {
          if (form?.hasUnsavedChanges) { keepDraft(form); clearDraft(); }
          void loadRecord(action.id);
        }
        return;
    }
  }
  runCommandRef.current = runCommand;
  androidBackRef.current = () => {
    if (barConfirmRef.current) { barConfirmRef.current.onKeep(); return true; }
    if (tableHasLedger && ledgerFullscreen) { setLedgerFullscreen(false); return true; }
    if (isPhone && panelOpen && (sidePanelRef.current?.childElementCount ?? 0) > 0) { setPanelOpen(false); return true; }
    if (filterEntry) { cancelFilterEntry(); return true; }
    if (editing && viewMode === "form") { runCommand("done"); return true; }
    return false;
  };
  barConfirmRef.current = null;

  if (!table) {
    return (
      <PageLayout>
        <div className="text-sm text-muted-foreground">{tr("msg-no-table-selected")}<Button variant="link" onClick={() => nav("/tables")}>{tr("td-choose-table")}</Button></div>
      </PageLayout>
    );
  }

  const carrySettings = form?.carry.defaults_changed && (
    <div className="record-carry-settings flex min-w-0 flex-wrap items-center gap-x-2">
      <span className="text-xs font-medium">{tr("carry-default-changes")}</span>
      <Button type="button" size="sm" variant="outline" className="h-7 max-md:min-h-9" onClick={() => {
        void leaveRecord(`/table-settings/data-entry?${new URLSearchParams({ profile, table })}`);
      }}>{tr("carry-review-defaults")}</Button>
    </div>
  );

  // On phones the title doubles as the tab switcher, since the tab strip is hidden there.
  const recordTitle = (text: string) => isPhone && tabSwitcher ? (
    <h1 className="min-w-0 text-sm font-semibold">
      <button type="button" aria-haspopup="dialog" className="-ml-1 flex min-h-10 w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-1 text-left focus-visible:outline-2 focus-visible:outline-ring" onClick={tabSwitcher.open}>
        <span className="min-w-0 truncate">{text}</span>
        {tabSwitcher.count > 1 && <span className="shrink-0 rounded-full bg-muted px-1.5 text-xs font-medium text-muted-foreground tabular-nums">{tabSwitcher.count}</span>}
        {(tabSwitcher.hasError || tabSwitcher.hasDirty) && (
          <span className={`h-2 w-2 shrink-0 rounded-full ${tabSwitcher.hasError ? "bg-destructive-text" : "bg-current"}`}>
            <span className="sr-only">{tr(tabSwitcher.hasError ? "record-buffer-save-failed" : "record-buffer-unsaved")}</span>
          </span>
        )}
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="sr-only">{tr("record-buffers-label")}</span>
      </button>
    </h1>
  ) : <h1 className="min-w-0 truncate text-sm font-semibold">{text}</h1>;

  if (viewMode === "grid") {
    // The grid starts from the metadata the form already has, when both read the same profile.
    const cached = metadataRef.current;
    const gridMetadata: RecordGridMetadata | undefined = cached?.key === JSON.stringify([profile, metadataProfile, table]) && metadataProfile === profile
      ? { profile, table, structure: cached.structure, details: cached.details, scripts: cached.scripts, rawValidations: cached.rawValidations, columnInfo: cached.columnInfo }
      : undefined;
    const checkingGridAccess = busy || (accountingTable?.kind === "posting" && accountingPeriodState === null);
    return (
      <div className="record-shell" data-mode={gridDirty ? "unsaved" : "read"}>
        <div className="record-topline">
          {recordTitle(table)}
          {isPhone && (
            <div className="ml-auto flex shrink-0 items-center gap-1">
              <Button type="button" variant="outline" size="sm" className="h-10 shrink-0" onClick={() => runCommand("view")}>
                <FileText className="size-4" />
                {tr("record-view-form")}
              </Button>
              <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0" aria-label={tr("record-command-find")} title={tr("record-command-find")} onClick={() => runCommand("find")}>
                <Search className="size-4" />
              </Button>
            </div>
          )}
          {carrySettings}
        </div>
        <div className="record-grid-pane">
          {accountingTools}
          <Suspense fallback={<LoadingStatus className="p-6" label={tr("app-loading")} />}>
          <RecordGridView
            profile={profile}
            table={table}
            openedRecordId={recordId}
            onDirtyChange={setGridDirty}
            onSaveStateChange={handleSaveStateChange}
            canInsert={recordAccess.canInsert && !busy && (accountingTable?.kind !== "posting" || accountingPeriod?.status === PERIOD_OPEN)}
            canUpdate={recordAccess.canUpdate && !busy && (accountingTable?.kind !== "posting" || accountingPeriod?.status === PERIOD_OPEN)}
            checkingAccess={checkingGridAccess}
            bufferKey={buffer.key}
            isActive={isActive}
            onSelectedRecordChange={rememberGridSelection}
            onHeldRowChange={rememberGridHeldRow}
            kept={buffer.kept}
            onOpenForm={openGridRecord}
            onNewRecord={openGridNewRecord}
            initialMetadata={gridMetadata}
            isPhone={isPhone}
          />
          </Suspense>
        </div>
        <RecordCommandBar isPhone={isPhone} phoneNav={isPhone ? { kind: "grid", editing: false, dirty: gridDirty } : undefined} mode={gridDirty ? "unsaved" : "read"} badge={gridDirty ? tr("record-badge-unsaved") : tr("record-badge-read")} status={statusHint || (gridDirty ? tr("record-unsaved-grid") : "")} tone={statusHint ? "warning" : "plain"} noticeCount={0} confirm={null}
          commands={commands} commandsOpen={isActive && commandsOpen} onCommandsOpenChange={setCommandsOpen} onNotices={() => undefined} onRun={runCommand} onRunCommandLine={runCommandLine} />
      </div>
    );
  }

  if (!form) {
    return (
      <div className="record-shell" data-mode="read">
        {isPhone && tabSwitcher && <div className="record-topline">{recordTitle(table)}</div>}
        <div className="record-grid-pane space-y-4 p-4">
          {accountingTools}
          {carrySettings}
          {showLoadingPlaceholder && (
            <div className="text-sm text-muted-foreground">{busy ? tr("msg-loading-form") : tr("msg-no-record-loaded")}</div>
          )}
          {error && (
            <ErrorAlert descriptionClassName="whitespace-pre-wrap break-words text-xs">{error}</ErrorAlert>
          )}
        </div>
      </div>
    );
  }

  const positionText = viewingSavedVersion
    ? savedVersion
      ? tr("dynamic-v-savedversion", { savedVersion })
      : tr("gui-saved-version")
    : !form.id
    ? form.totalCount === 0 && !editing && !dirty ? tr("record-no-rows") : tr("record-grid-new-row")
    : navigationMode === "position" && !exactPositionKnown
    ? `—/${form.totalCount}`
    : `${form.currentPosition}/${form.totalCount}`;
  const filterPositionText = recordFilter
    ? form.id
      ? tr("record-filter-position", { position: form.currentPosition > 0 ? form.currentPosition : "—", count: form.totalCount })
      : tr("record-filter-new-row", { count: form.totalCount })
    : "";
  const titleText = form?.activeFilter ? tr("record-title-filtered", { table }) : (table ?? "");
  const accountingContext = buffer.accountingContext;
  const changedCount = fieldViews.filter((field) => field.modified).length;
  const modeIndex = form.fields.findIndex((field) => field.dataKey === "mode");
  const fxHelp = fxHelpKey(table ?? "", form.fields[active], modeIndex < 0 ? "" : form.values[modeIndex] ?? "");
  const pricingNotice = pricing.setupError || (editing ? pricing.previewError : "");
  const newerLinks = newerLinkedValues(form);
  const staleLinkColumns = new Set(newerLinks.map((link) => link.linkColumn));
  const noticeCount = newerLinks.length + (fxHelp ? 1 : 0) + (pricingNotice ? 1 : 0);
  const barError = error || computedScriptError;
  const barMode = confirmDelete || confirmSaveVersion ? "confirm" : (filterEntry ? filterEditing : editing) ? "edit" : dirty ? "unsaved" : "read";
  const barStatus = barError ? barError
    : statusHint ? statusHint
    // Touch screens name the bar's Filter/Save and Cancel buttons instead of keyboard shortcuts.
    : filterEntry ? (isPhone || coarsePointer()
      ? tr("record-filter-entry-hint", { save: isPhone ? tr("record-filter-on") : tr("common-save"), cancel: tr("common-cancel") })
      : tr("record-filter-entry-hint", { save: keysFor("save") ?? "", cancel: keysFor("cancel_form_search") ?? "" }))
    : saveConfirmation ? tr("gui-saved")
    : conflictReady && !viewingSavedVersion ? tr("gui-draft-rebased")
    : editing ? (dirty ? tr("record-changes", { count: changedCount }) : tr("record-edit-hint"))
    : dirty ? tr("record-changes-unsaved", { count: changedCount })
    : viewingSavedVersion ? tr("gui-saved-version-read-only")
    : (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert) ? (form.id ? tr("record-permission-update-required") : tr("record-permission-insert-required"))
    : !form.id ? (form.totalCount === 0 ? tr("record-no-rows") : tr("record-new-row-hint"))
    : "";
  const barTone = barError ? "error" : statusHint || (conflictReady && !viewingSavedVersion) ? "warning" : saveConfirmation ? "good" : "plain";
  const barBadge = barMode === "edit" ? tr("record-badge-edit") : barMode === "unsaved" ? tr("record-badge-unsaved") : viewingSavedVersion ? tr("record-badge-saved-version") : tr("record-badge-read");
  const barConfirm = confirmDelete && !viewingSavedVersion ? {
    text: `${tr("msg-delete-record")}${recordId} ${tr("msg-permanently")} ${tr("gui-this-cannot-be-undone")}`,
    yesLabel: tr("td-tab-delete"),
    keepLabel: tr("gui-keep"),
    onYes: () => void handleDelete(),
    onKeep: () => setConfirmDelete(false),
  } : confirmSaveVersion && !viewingSavedVersion ? {
    text: `${tr("msg-save-version")}${recordId}? ${tr("gui-existing-refs-keep-this-version")}`,
    yesLabel: tr("gui-save-version"),
    keepLabel: tr("common-cancel"),
    onYes: () => void handleSaveVersion(),
    onKeep: () => setConfirmSaveVersion(false),
  } : null;
  barConfirmRef.current = barConfirm;
  // Phones move between rows and run primary actions from the dedicated click-only bottom bar.
  const phoneNav: RecordPhoneNav | undefined = isPhone ? {
    kind: filterEntry ? "filter" : editing ? "form-edit" : dirty ? "form-unsaved" : "form-read",
    editing: filterEntry ? filterEditing : editing,
    dirty,
    position: recordFilter && form.id ? `${form.currentPosition > 0 ? form.currentPosition : "—"}/${form.totalCount}` : recordFilter ? filterPositionText : positionText,
    positionLabel: recordFilter ? filterPositionText : positionText,
    jumpLabel: recordFilter ? tr("record-go-to-match") : tr("record-go-to-id"),
    canCreate: recordAccess.canInsert && !viewingSavedVersion,
    canEdit: !viewingSavedVersion && (form.id ? recordAccess.canUpdate : recordAccess.canInsert),
    canDelete: Boolean(recordId) && recordAccess.canDelete && !viewingSavedVersion,
    viewingSavedVersion,
  } : undefined;
  const activeField = fieldViews[active];
  const activeOverride = activeField && form.scriptOverrides?.[activeField.def.dataKey];
  const summaryFor = (field: FieldView) => {
    const override = form.scriptOverrides?.[field.def.dataKey];
    const linkColumn = field.def.isLink ? field.def.dataKey : field.def.linkedValue?.linkColumn;
    return fieldSummaryInfo(field.def, {
      override: hasVisibleScriptOverride(override) ? override : null,
      resolvedLink: field.def.isLink ? form.resolvedLinks?.[field.def.dataKey] : null,
      hasNewerLink: !!linkColumn && staleLinkColumns.has(linkColumn),
      filterLocked: field.filterLocked,
    });
  };
  const activeSummary = activeField && summaryFor(activeField);
  const canResetOverride = (f: FieldView) => hasVisibleScriptOverride(form.scriptOverrides?.[f.def.dataKey])
    && !viewingSavedVersion && (form.id ? recordAccess.canUpdate : recordAccess.canInsert) && !f.filterLocked;
  const resetFieldOverride = (index: number) => {
    setForm((current) => {
      if (!current) return current;
      const next = { ...current, values: [...current.values] };
      resetScriptOverride(next, index);
      clearDependentScriptFields(next, index, tableScriptsRef.current);
      recomputeUnsavedChanges(next);
      return next;
    });
    setConflictReady(false);
  };
  // Moves the cursor to a column the way clicking it does.
  const selectFieldAt = (index: number) => {
    const f = fieldViews[index];
    if (!f) return;
    if (editing && fieldEditing !== null && (f.def.isComputed || f.filterLocked)) return;
    if (fieldEditing !== null && fieldEditing !== f.index) finishFieldEdit();
    setActive(f.index);
    setStatusHint("");
    if (editing) beginFieldEdit(f);
  };
  const selectFieldByKey = (dataKey: string) => selectFieldAt(form.fields.findIndex((field) => field.dataKey === dataKey));
  const fieldValuesByKey = Object.fromEntries(form.fields.map((field, index) => [field.dataKey, form.values[index] ?? ""]));
  const fieldLinkDisplayByKey = Object.fromEntries(fieldViews.flatMap((f) => f.linkDisplay === undefined ? [] : [[f.def.dataKey, f.linkDisplay]]));
  const modifiedFieldKeys = new Set(fieldViews.filter((f) => f.modified).map((f) => f.def.dataKey));
  const newerLinksByColumn = Object.fromEntries(newerLinks.map((link) => [link.linkColumn, link]));
  const activeNewerLinkColumn = activeField && (activeField.def.isLink ? activeField.def.dataKey : linkedFieldSource(activeField.def)?.linkColumn);
  const touch = coarsePointer();
  if (fieldEditing === null) multilineEditorRef.current = null;
  const multilineEditor = (f: FieldView) => {
    const current = multilineEditorRef.current;
    if (current?.index === f.index) return current.multiline;
    const multiline = isPhone && isMultilineField(f.def, f.value);
    multilineEditorRef.current = { index: f.index, multiline };
    return multiline;
  };
  const infoField = isPhone && fieldInfo !== null ? fieldViews[fieldInfo] : undefined;
  const infoOverride = infoField && form.scriptOverrides?.[infoField.def.dataKey];
  const infoNewerLinkColumn = infoField && (infoField.def.isLink ? infoField.def.dataKey : linkedFieldSource(infoField.def)?.linkColumn);
  // Moves the cursor to the field without opening its editor, which would raise the keyboard behind the sheet.
  const openFieldInfo = (index: number) => {
    if (document.activeElement instanceof HTMLElement && isTextEntry(document.activeElement)) document.activeElement.blur();
    if (fieldEditing !== null && fieldEditing !== index) finishFieldEdit();
    setActive(index);
    setStatusHint("");
    setFieldInfo(index);
  };
  // Phones name what the side panel holds instead of a generic toggle.
  const sidePanelSections = [
    accountingContext && tr("accounting-title"),
    (pricing.bindings.length > 0 || (form.id && (pricing.history.length > 0 || pricing.historyError))) && tr("nav-pricing"),
    tableHasLedger && tr("gui-ledger-2"),
  ].filter(Boolean).join(" · ");
  const position = !editing && canvasPosition?.rowId === canvasRowId ? canvasPosition : null;
  const selection = position?.field === active ? position.selection : null;
  const anchorField = selection?.anchorField ?? active;
  const firstSelectedField = Math.min(anchorField, active);
  const lastSelectedField = Math.max(anchorField, active);
  const cursor = position?.cursor ?? 0;
  const anchorCursor = selection?.kind === "chars" ? selection.anchorCursor : 0;
  const firstSelectedCursor = anchorField === active ? Math.min(anchorCursor, cursor) : anchorField < active ? anchorCursor : cursor;
  const lastSelectedCursor = anchorField === active ? Math.max(anchorCursor, cursor) : anchorField < active ? cursor : anchorCursor;

  return (
    <div className="record-shell" data-mode={barMode}>
      <div className="record-topline">
        {reportReturn?.profile === profile && typeof reportReturn.path === "string" && reportReturn.path.startsWith("/analytics?report=") && typeof reportReturn.title === "string" && <Button variant="ghost" size="sm" className="h-7 max-md:h-9 max-md:min-w-0 max-md:max-w-full" onClick={() => leaveRecord(-1)}><ArrowLeft /><span className="max-md:truncate">{tr("reports-back-report", { report: reportReturn.title })}</span></Button>}
        {/* The Accounting strip sits in the side panel, which starts closed on phones. */}
        {isPhone && accountingContext && !filterEntry && <Button variant="ghost" size="sm" className="h-9 min-w-0 max-w-full" onClick={() => leaveRecord(accountingLocation(accountingContext.returnProfile ?? profile, accountingPeriod?.id || accountingContext.periodId || "", accountingContext.view ?? "journal", accountingContext.account, accountingContext.closing, accountingContext.kind === "journal" ? accountingContext.journalId : ""))}><ArrowLeft /><span className="truncate">{tr("accounting-back")}</span></Button>}
        {isPhone && filterEntry ? (
          <>
            <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{tr("record-filter-on")} · {table}</h1>
            <Button type="button" variant="ghost" size="sm" className="h-10 shrink-0" disabled={busy} onClick={clearFilterEntry}>
              {tr("grants-clear")}
            </Button>
            <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0" aria-label={tr("common-cancel")} title={tr("common-cancel")} onClick={cancelFilterEntry}>
              <X className="size-4" />
            </Button>
          </>
        ) : (
          <>
            {recordTitle(titleText)}
            {carrySettings}
            {isPhone ? (
              <div className="ml-auto flex shrink-0 items-center gap-1">
                <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0" aria-label={tr("record-command-find")} title={tr("record-command-find")} onClick={() => runCommand("find")}>
                  <Search className="size-4" />
                </Button>
                <Button type="button" variant={recordFilter || form.activeFilter ? "secondary" : "ghost"} size="icon" className="size-10 shrink-0" aria-pressed={Boolean(recordFilter || form.activeFilter)}
                  aria-label={recordFilter || form.activeFilter ? tr("record-filter-off") : tr("record-filter-on")} title={recordFilter || form.activeFilter ? tr("record-filter-off") : tr("record-filter-on")} onClick={() => runCommand("filter")}>
                  <Filter className="size-4" />
                </Button>
                <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0" aria-label={tr("record-grid-mode-cards")} title={tr("record-view-grid")} onClick={() => runCommand("view")}>
                  <LayoutList className="size-4" />
                </Button>
                <RecordColumnsMenu fields={form.fields} isPhone triggerClassName="size-10 px-0"
                  activeDataKey={activeField?.def.dataKey} onSelectField={selectFieldAt}
                  valuesByKey={fieldValuesByKey} linkDisplayByKey={fieldLinkDisplayByKey} modifiedKeys={modifiedFieldKeys}
                  resolvedLinks={form.resolvedLinks} newerLinksByColumn={newerLinksByColumn} scriptOverrides={form.scriptOverrides} carry={form.carry}
                  factsByKey={Object.fromEntries(fieldViews.map((f) => [f.def.dataKey, f.facts]))}
                  onResetOverride={(dataKey) => {
                    const f = fieldViews.find((view) => view.def.dataKey === dataKey);
                    if (f && canResetOverride(f) && !busy) resetFieldOverride(f.index);
                  }} />
              </div>
            ) : (
              <RecordColumnsMenu fields={form.fields} isPhone={false}
                activeDataKey={activeField?.def.dataKey} onSelectField={selectFieldAt}
                valuesByKey={fieldValuesByKey} linkDisplayByKey={fieldLinkDisplayByKey} modifiedKeys={modifiedFieldKeys}
                resolvedLinks={form.resolvedLinks} newerLinksByColumn={newerLinksByColumn} scriptOverrides={form.scriptOverrides} carry={form.carry}
                factsByKey={Object.fromEntries(fieldViews.map((f) => [f.def.dataKey, f.facts]))}
                onResetOverride={(dataKey) => {
                  const f = fieldViews.find((view) => view.def.dataKey === dataKey);
                  if (f && canResetOverride(f) && !busy) resetFieldOverride(f.index);
                }} />
            )}
            {recordFilter && (
              <span className="record-filter-chip">
                <span className="min-w-0 truncate">{tr("record-filter-only", { query: recordFilterSummary(recordFilter) })}</span>
                <button type="button" aria-label={tr("grants-clear")} title={tr("grants-clear")} disabled={busy || filterDirty} onClick={clearRecordFilter}><X className="size-3" /></button>
              </span>
            )}
            {!isPhone && (
              <div className="ml-auto flex shrink-0 items-center gap-0.5">
                {recordFilter && form.id && tablePosition && (
                  <span className="whitespace-nowrap px-1 font-mono text-xs text-muted-foreground tabular-nums">
                    {tablePosition.current > 0 ? tablePosition.current : "—"}/{tablePosition.total}
                  </span>
                )}
                <Button type="button" tabIndex={editing ? -1 : undefined} variant="ghost" size="icon-sm" className="h-7 w-7 max-md:h-9 max-md:w-9" disabled={previousRecordDisabled} aria-label={tr("record-command-previous")} title={tr("record-command-previous")} onClick={() => runCommand("previous")}><ChevronLeft /></Button>
                <span className="whitespace-nowrap px-1 font-mono text-xs text-muted-foreground tabular-nums" title={recordFilter ? filterPositionText : positionText}>
                  {recordFilter ? filterPositionText : positionText}
                </span>
                <Button type="button" tabIndex={editing ? -1 : undefined} variant="ghost" size="icon-sm" className="h-7 w-7 max-md:h-9 max-md:w-9" disabled={nextRecordDisabled} aria-label={tr("record-command-next")} title={tr("record-command-next")} onClick={() => runCommand("next")}><ChevronRight /></Button>
              </div>
            )}
          </>
        )}
      </div>

      {tableHasLedger && ledgerFullscreen && (
        <button
          type="button"
          className="fixed inset-0 z-50"
          aria-label={tr("record-ledger-exit-fullscreen")}
          onClick={() => setLedgerFullscreen(false)}
        />
      )}

      <div className="record-body" data-ledger-fullscreen={ledgerFullscreen || undefined}>
        <section className="record-fields-pane">
          <div className="record-fields-scroll">
            {filterEntry ? (
              <div className="record-fields" data-wide={filterEntry.length > 24 || undefined}
                style={{ "--record-rows": Math.ceil(filterEntry.length / 2) } as CSSProperties}>
                {filterEntry.map((slot, index) => {
                  const field = form!.fields[slot.fieldIndex];
                  return (
                  <div key={slot.id} data-active={index === filterActive || undefined} data-editable="true" className="record-field-row group"
                    onClick={() => {
                      if (filterEditing && index === filterActive) return;
                      // Touch screens have no key to start typing, so a tap opens the slot's input right away.
                      if ((isPhone || touch) && !busy) flushSync(() => { setFilterActive(index); setFilterEditing(true); });
                      else setFilterActive(index);
                    }}>
                    <div ref={index === filterActive ? activeLabelRef : undefined} className="record-field-label">
                      <span className="min-w-0 truncate" title={field.originalDisplayName}>{field.originalDisplayName}</span>
                    </div>
                    <div className="record-field-value">
                      {filterEditing && index === filterActive && !field.childReference && field.isLink && field.linkTargetTable && !isCompanyTable(field.linkTargetTable) ? (
                        <div className="flex min-w-0 items-center gap-1.5" data-record-field-editor>
                          <RecordLinkInput profile={profile} targetTable={field.linkTargetTable} displayColumns={field.linkDisplayColumns ?? []}
                            selected={slot.field.kind === "column" && !!slot.field.value} selectedDisplay={slot.display ?? slot.field.value}
                            onClearSelection={() => updateFilterSlot(slot, "")}
                            onQueryChange={(text) => updateFilterSlot(slot, text)}
                            onSelect={(id, displayValues) => updateFilterSlot(slot, id, linkSelectedValue(displayValues) || id)}
                            placeholder={field.originalDisplayName} autoFocus isPhone={isPhone} />
                        </div>
                      ) : filterEditing && index === filterActive ? (
                        <div data-record-field-editor>
                          <Input type="text" autoFocus disabled={busy} value={slot.field.value}
                            placeholder={field.originalDisplayName} className="h-7 text-sm md:text-sm"
                            enterKeyHint="search" autoComplete="off"
                            onChange={(event) => updateFilterSlot(slot, event.target.value)} />
                        </div>
                      ) : (
                        <div className="record-field-text min-w-0 flex-1 truncate text-sm">
                          {slot.display ?? (slot.field.value || (isPhone ? <span className="text-muted-foreground">{field.originalDisplayName}</span> : "\u00a0"))}
                        </div>
                      )}
                    </div>
                  </div>
                ); })}
              </div>
            ) : fieldViews.length === 0 ? (
              <Placeholder>
                {busy ? tr("common-loading") : tr("msg-no-fields")}
              </Placeholder>
            ) : (
              <div ref={recordFieldsRef} className="record-fields" data-wide={fieldViews.length > 24 || undefined}
                style={{ "--record-rows": Math.ceil(fieldViews.filter((f) => !hiddenPhoneExtension(form.fields, form.values, f.index, active, semanticKindFor)).length / 2) } as CSSProperties}>
                {fieldViews.map((f) => {
                  if (form && hiddenPhoneExtension(form.fields, form.values, f.index, active, semanticKindFor)) return null;
                  const override = form.scriptOverrides?.[f.def.dataKey];
                  const isActive = f.index === active;
                  const selected = selection !== null && f.index >= firstSelectedField && f.index <= lastSelectedField;
                  const fieldReadOnly = viewingSavedVersion || f.def.isComputed || f.filterLocked || !!f.def.childReference
                    || (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert);
                  const inlinePhoneBoolean = isPhone && !fieldReadOnly && f.isBoolean;
                  const rawText = !f.def.isLink && !f.def.isAccountNumber && !f.def.catalogReference && !f.isBoolean
                    && !temporalInputType(f.def.dataType) && f.linkDisplay === undefined && !form.companyQueries?.[f.def.dataKey]
                    && f.value === (form.values[f.index] ?? "") && (f.displayValue === f.value || f.value === "" && f.displayValue === "—");
                  // Phones never show desktop Helix's character block cursor.
                  const canvasText = !isPhone && !editing && rawText && (isActive || selected && selection?.kind === "chars")
                    ? recordCanvasText(f.value, isActive ? cursor : null,
                      selected && selection?.kind === "chars" ? (f.index === firstSelectedField ? firstSelectedCursor : 0) : Infinity,
                      f.index === lastSelectedField ? lastSelectedCursor : Infinity)
                    : null;
                  const shownDiagnostic = visitedFields.has(f.index) ? f.diagnostic : "";
                  const fieldTag = fieldTagInfo(f.def, { overridden: hasVisibleScriptOverride(override), stale: staleLinkColumns.has(f.def.dataKey) });
                  const problem = shownDiagnostic && <div className="record-field-diagnostic" data-level={f.diagnosticLevel} role="status">{shownDiagnostic}</div>;
                  const isEmptyEditableOnPhone = isPhone && !fieldReadOnly && !f.value && !f.linkDisplay && !form.companyQueries?.[f.def.dataKey];
                  return (
                    <div
                      key={f.def.dataKey}
                      data-active={isActive || undefined}
                      data-editable={!fieldReadOnly ? "true" : undefined}
                      data-bool-inline={inlinePhoneBoolean ? "true" : undefined}
                      data-line-selected={!isPhone && selected && selection?.kind === "lines" || undefined}
                      onClick={(event) => {
                        if ((isPhone || coarsePointer()) && event.target instanceof Element && event.target.closest("button, a[href]")) return;
                        if (isPhone && fieldReadOnly) {
                          openFieldInfo(f.index);
                          return;
                        }
                        if (editing && fieldEditing !== null && (f.def.isComputed || f.filterLocked)) return;
                        if (!editing && !fieldReadOnly && (isPhone || (coarsePointer() && event.target instanceof Element && !!event.target.closest(".record-field-value")))) {
                          openedByTapRef.current = f.index;
                          if (editFieldByTouch(f)) return;
                        }
                        const switchField = () => {
                          if (fieldEditing !== null && fieldEditing !== f.index) finishFieldEdit();
                          setActive(f.index);
                          setStatusHint("");
                          if (editing) {
                            if (isPhone || coarsePointer()) openedByTapRef.current = f.index;
                            beginFieldEdit(f);
                          }
                        };
                        // Switching fields on phones/touch focuses the next editor inside the tap so the keyboard stays up.
                        if (editing && fieldEditing !== f.index && (isPhone || coarsePointer())) flushSync(switchField);
                        else switchField();
                      }}
                      onDoubleClick={() => { if (!isPhone && !editing && !viewingSavedVersion) setStatusHint(tr("record-read-only-hint")); }}
                      className="record-field-row group"
                    >
                      <div ref={isActive ? activeLabelRef : undefined} className="record-field-label">
                        <span className="record-field-name min-w-0 truncate" title={f.def.originalDisplayName}>
                          {f.def.originalDisplayName}
                          {(fieldValidations[f.index]?.required || (fieldValidations[f.index]?.required_by?.length ?? 0) > 0) && <span className="ml-1 font-normal">*{(fieldValidations[f.index]?.required_by?.length ?? 0) > 0 && ` (${tr("column-required-by", { columns: fieldValidations[f.index]!.required_by!.join(", ") })})`}</span>}
                        </span>
                        {fieldTag && (
                          <span className="record-field-tag" data-tone={fieldTag.tone} title={fieldTag.title}>
                            {fieldTag.label}
                          </span>
                        )}
                        {hasVisibleScriptOverride(override) && (
                          <span className="shrink-0 text-xs text-warning-text" title={tr("record-script-override-detail", { expected: override!.expected!, actual: override!.actual ?? f.value })}>
                            {tr("record-script-override")}
                          </span>
                        )}
                        {canResetOverride(f) && (
                          <button type="button" className="shrink-0 text-xs underline" disabled={busy}
                            onClick={(event) => {
                              event.stopPropagation();
                              resetFieldOverride(f.index);
                            }}>
                            {tr("record-script-reset")}
                          </button>
                        )}
                        {f.modified && (
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning"
                            title={tr("gui-modified")}
                          />
                        )}
                        {shownDiagnostic && isPhone ? (
                          <button type="button" className="record-field-touch inline-flex shrink-0 items-center justify-center rounded"
                            aria-label={tr("field-inspector-details-title", { column: f.def.originalDisplayName })}
                            onClick={(event) => {
                              event.stopPropagation();
                              openFieldInfo(f.index);
                            }}>
                            {f.diagnosticLevel === "warning" ? <TriangleAlert className="size-4 text-warning-text" /> : <CircleAlert className="size-4 text-destructive-text" />}
                          </button>
                        ) : shownDiagnostic && (
                          <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild>
                              <span className="inline-flex h-5 w-5 shrink-0 cursor-help items-center justify-center rounded hover:bg-muted">
                                {f.diagnosticLevel === "warning" ? <TriangleAlert className="h-3.5 w-3.5 text-warning-text" /> : <CircleAlert className="h-3.5 w-3.5 text-destructive-text" />}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent
                              side="right"
                              className="max-w-[min(320px,calc(100vw-1rem))] whitespace-pre-wrap break-words text-xs"
                            >
                              {f.diagnostic}
                            </TooltipContent>
                          </Tooltip>
                        )}
                        {isPhone && isActive && (
                          <button type="button" className="record-field-touch ml-auto inline-flex shrink-0 items-center justify-center rounded"
                            aria-label={tr("field-inspector-details-title", { column: f.def.originalDisplayName })}
                            title={tr("field-inspector-details-title", { column: f.def.originalDisplayName })}
                            onClick={(event) => {
                              event.stopPropagation();
                              openFieldInfo(f.index);
                            }}>
                            <Info className="size-4" />
                          </button>
                        )}
                      </div>

                      <div className="record-field-value">
                          {fieldEditing === f.index && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && f.def.catalogReference ? (
                            <div data-record-field-editor>
                              <CatalogReferenceInput value={f.value} choices={catalogReferenceChoices(pricingCatalog.tables, f.def.catalogReference)}
                                onChange={(value) => updateField(f.def.dataKey, value)} label={f.def.originalDisplayName}
                                loading={pricingCatalog.loading} error={pricingCatalog.error} onRefresh={pricingCatalog.refresh}
                                onPopupKeyDown={fieldChoiceKeyDown}
                                defaultOpen={(isPhone || touch) && openedByTapRef.current === f.index} />
                            </div>
                          ) : fieldEditing === f.index && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && revaluationChoices[f.def.dataType] ? (
                            <Select
                              value={`choice:${f.value}`}
                              defaultOpen={(isPhone || touch) && openedByTapRef.current === f.index}
                              onOpenChange={(open) => { if (!open && openedByTapRef.current === f.index) openedByTapRef.current = null; }}
                              onValueChange={(value) => updateField(f.def.dataKey, value.slice("choice:".length))}
                            >
                              <SelectTrigger
                                className="w-full min-w-0"
                                aria-label={f.def.originalDisplayName}
                                autoFocus
                                data-record-field-editor
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent position="popper" onKeyDown={fieldChoiceKeyDown}>
                                {revaluationChoices[f.def.dataType].map((choice) => (
                                  <SelectItem key={choice.value} value={`choice:${choice.value}`}>
                                    {tr(choice.labelKey)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : fieldEditing === f.index && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && f.choices ? (
                            <Select
                              value={`choice:${f.value}`}
                              defaultOpen={(isPhone || touch) && openedByTapRef.current === f.index}
                              onOpenChange={(open) => { if (!open && openedByTapRef.current === f.index) openedByTapRef.current = null; }}
                              onValueChange={(value) => updateField(f.def.dataKey, value.slice("choice:".length))}
                            >
                              <SelectTrigger className="w-full min-w-0" aria-label={f.def.originalDisplayName} autoFocus data-record-field-editor>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent position="popper" onKeyDown={fieldChoiceKeyDown}>
                                {!f.choices.includes(f.value) && <SelectItem value={`choice:${f.value}`} disabled>{f.value || "—"}</SelectItem>}
                                {f.choices.map((value) => <SelectItem key={value} value={`choice:${value}`}>{f.def.dataType === "exchange_rate_mode" ? rateModeLabel(value) : value || "—"}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          ) : fieldEditing === f.index && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && f.def.isAccountNumber ? (
                            <div className="flex min-w-0 items-center gap-1.5" data-record-field-editor>
                              <AccountNumberInput
                                profile={profile}
                                value={f.value}
                                onChange={(value) => updateField(f.def.dataKey, value)}
                                placeholder={f.def.originalDisplayName}
                                autoFocus
                                problem={problem}
                              />
                            </div>
                          ) : fieldEditing === f.index && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && f.def.isLink ? (
                            <div className="flex min-w-0 items-center gap-1.5" data-record-field-editor>
                              {isCompanyTable(f.def.linkTargetTable) ? <CompanyInput
                                key={`${auth.serverId}:${auth.userId}:${buffer.key}:${form.id}:${f.def.dataKey}`}
                                active={isActive}
                                directory={companyFieldDirectory(form, f.def.dataKey)}
                                problem={problem}
                                profile={form.ownerProfile}
                                query={form.companyQueries?.[f.def.dataKey]}
                                selectedDisplay={f.linkDisplay ?? f.value}
                                onQuery={(query) => {
                                  updateField(f.def.dataKey, "");
                                  setForm((current) => {
                                    if (!current) return current;
                                    const companyQueries = { ...current.companyQueries };
                                    if (query) companyQueries[f.def.dataKey] = query;
                                    else delete companyQueries[f.def.dataKey];
                                    const next = { ...current, companyQueries };
                                    recomputeUnsavedChanges(next);
                                    return next;
                                  });
                                }}
                                onSelect={(id) => updateLinkField(f.index, id, [])}
                                onCreate={() => ws.openRecordBuffer(profile, COMPANY_DIRECTORY_TABLE, true)}
                              /> : <RecordLinkInput
                                profile={profile}
                                targetTable={f.def.linkTargetTable!}
                                displayColumns={f.def.linkDisplayColumns ?? []}
                                selected={!!f.value}
                                selectedDisplay={f.linkDisplay ?? ""}
                                onClearSelection={() => updateField(f.def.dataKey, "")}
                                onSelect={(id, displayValues) => updateLinkField(f.index, id, displayValues)}
                                placeholder={f.def.originalDisplayName}
                                autoFocus
                                problem={problem}
                                isPhone={isPhone}
                              />
                              }
                              {f.def.linkTargetTable && !isCompanyTable(f.def.linkTargetTable) && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-6 shrink-0 max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                                  onClick={() => {
                                    setLinkPickerField(f.def.dataKey);
                                    setLinkPickerTarget(f.def.linkTargetTable!);
                                    setLinkPickerOpen(true);
                                  }}
                                >
                                  {tr("gui-pick")}
                                </Button>
                              )}
                            </div>
                          ) : fieldEditing === f.index && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && !f.isBoolean ? (
                            <div className="space-y-1.5" data-record-field-editor>
                              {(isPhone || touch) && temporalInputType(f.def.dataType) === "date" ? (
                                <DatePicker
                                  id={`record-field-${buffer.key}-${f.def.dataKey}`}
                                  label={f.def.originalDisplayName}
                                  value={f.value}
                                  onValueChange={(value) => {
                                    updateField(f.def.dataKey, value);
                                    fillTodayWord(f.def.dataKey, value);
                                  }}
                                  inputClassName="h-7 text-sm md:text-sm"
                                  inputProps={{ ...mobileInputProps(f.def), autoFocus: isActive }}
                                />
                              ) : multilineEditor(f) ? (
                                <Textarea
                                  value={f.value}
                                  onChange={(e) => updateField(f.def.dataKey, e.target.value)}
                                  placeholder={f.def.originalDisplayName}
                                  rows={3}
                                  className="max-h-[40dvh] text-sm md:text-sm"
                                  autoFocus={isActive}
                                />
                              ) : <Input
                                {...(isPhone || touch ? mobileInputProps(f.def) : {})}
                                value={f.value}
                                onChange={(e) => {
                                  updateField(f.def.dataKey, e.target.value);
                                  if (temporalInputType(f.def.dataType) === "date") fillTodayWord(f.def.dataKey, e.target.value);
                                }}
                                placeholder={f.def.originalDisplayName}
                                className="h-7 text-sm md:text-sm"
                                type={temporalInputType(f.def.dataType) ?? (f.def.dataType.toLowerCase().includes("decimal") || f.def.dataType.toLowerCase().includes("numeric")
                                  ? "text"
                                  : f.def.dataType.toLowerCase().includes("password") ? "password" : "text")}
                                autoFocus={isActive}
                              />}
                            </div>
                          ) : (inlinePhoneBoolean || (fieldEditing === f.index && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && f.isBoolean)) ? (
                            <div className={`flex gap-1.5 ${inlinePhoneBoolean ? "record-phone-bool-group" : ""}`} data-record-field-editor={fieldEditing === f.index && editing ? "" : undefined}>
                              <Button
                                type="button"
                                autoFocus={!isPhone && fieldEditing === f.index && editing && f.value !== "false"}
                                size="sm"
                                className={inlinePhoneBoolean ? "min-h-11 flex-1" : "h-7 [@media(pointer:coarse)]:min-h-10"}
                                variant={f.value === "true" ? "default" : "outline"}
                                disabled={busy}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  if (inlinePhoneBoolean) setBooleanFieldDirectly(f, "true");
                                  else updateField(f.def.dataKey, "true");
                                }}
                              >
                                {tr("common-yes")}
                              </Button>
                              <Button
                                type="button"
                                autoFocus={!isPhone && fieldEditing === f.index && editing && f.value === "false"}
                                size="sm"
                                className={inlinePhoneBoolean ? "min-h-11 flex-1" : "h-7 [@media(pointer:coarse)]:min-h-10"}
                                variant={f.value === "false" ? "default" : "outline"}
                                disabled={busy}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  if (inlinePhoneBoolean) setBooleanFieldDirectly(f, "false");
                                  else updateField(f.def.dataKey, "false");
                                }}
                              >
                                {tr("common-no")}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className={inlinePhoneBoolean ? "min-h-11" : "h-7 [@media(pointer:coarse)]:min-h-10"}
                                disabled={busy}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  if (inlinePhoneBoolean) setBooleanFieldDirectly(f, "");
                                  else updateField(f.def.dataKey, "");
                                }}
                              >
                                {tr("grants-clear")}
                              </Button>
                            </div>
                          ) : (
                            <div className={f.def.isLink || f.def.childReference ? "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5" : "flex min-w-0 items-center"}>
                              <div
                                className="record-field-text min-w-0 flex-1 truncate text-sm"
                                title={f.def.isAccountNumber ? undefined : f.linkDisplay ?? f.displayValue}
                              >
                                {canvasText ?? (f.def.isAccountNumber && f.value ? <AccountNumber value={f.value} /> : form.companyQueries?.[f.def.dataKey] || (f.linkDisplay ?? (isEmptyEditableOnPhone ? <span className="record-field-placeholder text-muted-foreground">{f.def.originalDisplayName}</span> : (f.value === "" && f.displayValue === "—" ? "\u00a0" : f.displayValue))))}
                              </div>
                              {(f.def.isLink || (f.def.childReference && form.id)) && (
                                <Button
                                  type="button"
                                  tabIndex={isActive ? (editing ? -1 : undefined) : -1}
                                  aria-hidden={!isActive && !isPhone && !touch}
                                  aria-label={tr("gui-open")}
                                  title={tr("gui-open")}
                                  variant="outline"
                                  size="icon-sm"
                                  className={`record-field-touch h-6 w-6 shrink-0 p-0 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 ${isActive || isPhone || touch ? "" : "invisible pointer-events-none"}`}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    handleGoToDefinition(f);
                                  }}
                                >
                                  <ExternalLink className="h-[14px] w-[14px]" />
                                </Button>
                              )}
                            </div>
                          )}
                      </div>
                      {/* Phones list every visited field's problem so the whole form can be checked at a glance. */}
                      {(isActive || isPhone) && problem}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          {activeField && activeSummary && (
            <div className="record-field-hint">
              <span className="flex min-w-0 max-w-full items-center gap-2">
                <FieldSummary name={activeField.def.originalDisplayName} summary={activeSummary} script={activeField.def.columnInfo?.script?.script} />
                <FieldDetailsPopover field={activeField.def} fields={form.fields}
                  valuesByKey={fieldValuesByKey} linkDisplayByKey={fieldLinkDisplayByKey} modifiedKeys={modifiedFieldKeys}
                  override={hasVisibleScriptOverride(activeOverride) ? activeOverride : null}
                  resolvedLink={activeField.def.isLink ? form.resolvedLinks?.[activeField.def.dataKey] ?? null : null}
                  newerLink={activeNewerLinkColumn ? newerLinksByColumn[activeNewerLinkColumn] ?? null : null}
                  filterLocked={activeField.filterLocked}
                  carry={form.carry} facts={activeField.facts}
                  onJumpToField={selectFieldByKey}
                  onResetOverride={canResetOverride(activeField) && !busy ? () => resetFieldOverride(activeField.index) : undefined} />
              </span>
              {form.id && pricing.bindings.filter((binding) => priceColumn(binding) === activeField.def.dataKey).map((binding) => <PriceDecisionDetails key={binding.id} pricing={pricing} binding={binding} />)}
            </div>
          )}
          {/* Phones hide the hint box above; the field's Info button and problem icon open the same details here. */}
          <Sheet open={isActive && !!infoField} onOpenChange={(open) => { if (!open) setFieldInfo(null); }}>
            <SheetContent side="bottom" aria-describedby={undefined} className="record-field-info-sheet gap-3 px-4"
              onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}>
              {infoField && (
                <>
                  <SheetHeader className="p-0 pt-2 pr-12">
                    <SheetTitle className="[overflow-wrap:anywhere]">{infoField.def.originalDisplayName}</SheetTitle>
                  </SheetHeader>
                  {infoField.diagnostic && (
                    <div role="status" data-level={infoField.diagnosticLevel}
                      className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm whitespace-pre-wrap [overflow-wrap:anywhere] ${infoField.diagnosticLevel === "warning" ? "border-warning/40 text-warning-text" : "border-destructive/40 text-destructive-text"}`}>
                      {infoField.diagnosticLevel === "warning" ? <TriangleAlert className="mt-0.5 size-4 shrink-0" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" />}
                      <span className="min-w-0">{infoField.diagnostic}</span>
                    </div>
                  )}
                  <FieldSummary name={infoField.def.originalDisplayName} summary={summaryFor(infoField)} script={infoField.def.columnInfo?.script?.script}
                    className="text-sm text-muted-foreground" />
                  <FieldInspectorCard field={infoField.def} fields={form.fields}
                    valuesByKey={fieldValuesByKey} linkDisplayByKey={fieldLinkDisplayByKey} modifiedKeys={modifiedFieldKeys}
                    override={hasVisibleScriptOverride(infoOverride) ? infoOverride : null}
                    resolvedLink={infoField.def.isLink ? form.resolvedLinks?.[infoField.def.dataKey] ?? null : null}
                    newerLink={infoNewerLinkColumn ? newerLinksByColumn[infoNewerLinkColumn] ?? null : null}
                    filterLocked={infoField.filterLocked}
                    carry={form.carry} facts={infoField.facts}
                    onJumpToField={(dataKey) => { setFieldInfo(null); selectFieldByKey(dataKey); }}
                    onResetOverride={canResetOverride(infoField) && !busy ? () => resetFieldOverride(infoField.index) : undefined} />
                  {form.id && pricing.bindings.filter((binding) => priceColumn(binding) === infoField.def.dataKey).map((binding) => (
                    <div key={binding.id} className="text-sm text-muted-foreground"><PriceDecisionDetails pricing={pricing} binding={binding} /></div>
                  ))}
                </>
              )}
            </SheetContent>
          </Sheet>
        </section>

        <aside ref={sidePanelRef} className="record-side" hidden={!panelOpen}>
          {accountingTools}
          <SalesRecordTools form={form} disabled={busy || editing || dirty || gridDirty || viewingSavedVersion}
            onBusyChange={(saving) => { setBusy(saving); ws.updateRecordBuffer(buffer.key, { saving }); }}
            onReload={async () => { announceRecordWrite(); if (!formRef.current?.hasUnsavedChanges && !gridDirty) await loadRecord(formRef.current?.id || undefined); }} />
          {accountingTable?.kind === "posting" && !viewingSavedVersion && <div className="flex flex-wrap justify-end gap-2">
            <PostingTemplateDialog profile={profile} table={table}
              disabled={busy || editing || dirty || gridDirty || !!mutationGuard || !recordAccess.canInsert}
              onApplied={async (id) => { announceRecordWrite(); if (!formRef.current?.hasUnsavedChanges && !gridDirty) { setViewMode("form"); await loadRecord(id ?? (formRef.current?.id || undefined)); } }} />
          </div>}
          {(tableHasLedger || tableHasConversion) && editing && !viewingSavedVersion && <div className="flex justify-end">
            <RecordConversionDialog key={`${form.id}:${form.rowRevision}`} profile={profile} table={table} recordId={form.id}
              disabled={busy || !!mutationGuard || (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert)}
              saveError={error} openRequest={rateChoiceRequest} onSave={handleSave} />
          </div>}
          {pricing.bindings.map((binding) => {
            const priceField = fieldViews.find((f) => f.def.dataKey === priceColumn(binding));
            return priceField && <PriceFieldTools key={binding.id} label={pricing.bindings.length > 1 ? priceField.def.originalDisplayName : undefined} pricing={pricing} binding={binding} row={pricingRow} baseline={pricingBaseline}
              existing={!!form.id} editing={editing && !viewingSavedVersion} disabled={busy || priceField.def.isComputed || priceField.filterLocked}
            />;
          })}
          {form.id && !pricing.bindings.length && (pricing.history.length > 0 || pricing.historyError) && <SavedPricingHistory pricing={pricing} />}
              {tableHasLedger && (
                <aside
                  data-fullscreen={ledgerFullscreen || undefined}
                  className={`record-ledger-panel flex min-h-0 flex-col border-t bg-card ${journalLoading ? "[&>*:not(:first-child)]:opacity-50" : ""}`}
                  aria-label={tr("gui-ledger-2")}
                >
                  <div className="flex min-h-9 flex-wrap items-center gap-2 border-b bg-muted px-4 py-2">
                    <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                      {tr("gui-ledger-2")}
                    </h2>
                    {ledgerFullscreen && (
                      <Input
                        value={ledgerSearch}
                        onChange={(event) => setLedgerSearch(event.target.value)}
                        placeholder={tr("record-ledger-search")}
                        className="h-8 min-w-[14rem] flex-1 sm:max-w-md max-md:order-last max-md:min-w-0 max-md:basis-full"
                        autoFocus
                      />
                    )}
                    <div className="ml-auto flex items-center gap-1.5">
                      {dirty && journalPreview && (
                        <Badge variant="outline" className="text-xs">{tr("record-ledger-saved")}</Badge>
                      )}
                      {ledgerBalanced && (
                        <Badge
                          variant="secondary"
                          className="text-xs text-success-text"
                        >
                          {tr("record-ledger-balanced")}
                        </Badge>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="h-7 w-7 [@media(pointer:coarse)]:size-11"
                        aria-label={ledgerFullscreen ? tr("record-ledger-exit-fullscreen") : tr("record-ledger-fullscreen")}
                        title={ledgerFullscreen ? tr("record-ledger-exit-fullscreen") : tr("record-ledger-fullscreen")}
                        onClick={() => setLedgerFullscreen((open) => !open)}
                      >
                        {ledgerFullscreen ? <Minimize2 /> : <Maximize2 />}
                      </Button>
                    </div>
                  </div>

                  <div className="record-ledger-content min-h-0 flex-1 p-4">
                    {journalLoading && !journalPreview ? (
                      <Placeholder className="text-xs">
                        {tr("gui-loading-journal")}
                      </Placeholder>
                    ) : journalError ? (
                      <ErrorAlert descriptionClassName="break-words text-xs">{journalError}</ErrorAlert>
                    ) : ledgerNotPosted ? (
                      <div className="py-10 text-center">
                        <Badge variant="secondary">{tr("gui-not-posted")}</Badge>
                      </div>
                    ) : !ledgerMatchesCurrent || !journalPreview ? (
                      <Placeholder className="text-xs">
                        {tr("record-ledger-after-save")}
                      </Placeholder>
                    ) : (
                      <div className="space-y-4 text-xs">
                        {(journalPreview.name || journalPreview.periodStart || journalPreview.currency) && (
                          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
                            {journalPreview.name && (
                              <span className="truncate font-medium text-foreground">
                                {journalPreview.name}
                              </span>
                            )}
                            {journalPreview.periodStart && (
                              <span>{journalPreview.periodStart} – {journalPreview.periodEnd}</span>
                            )}
                            {journalPreview.currency && (
                              <span>{journalPreview.currency}</span>
                            )}
                            {journalPreview.closed && (
                              <Badge variant="outline" className="text-xs">{tr("msg-closed")}</Badge>
                            )}
                          </div>
                        )}

                        <LedgerLineTable
                          lines={visibleJournalLines}
                          emptyLabel={normalizedLedgerSearch ? tr("record-ledger-no-search-results") : tr("gui-no-active-lines")}
                        />
                      </div>
                    )}
                  </div>

                  {journalPreview && ledgerMatchesCurrent && !journalError && (
                    <LedgerTotals totalDebit={journalPreview.totalDebit} totalCredit={journalPreview.totalCredit} balance={journalPreview.balance} />
                  )}
                </aside>
              )}
        </aside>
        {/* Phones only, and only while the panel has something to show: switches between the fields and the panel. */}
        <div className="record-side-bar hidden">
          <Button type="button" variant="ghost" size="sm" className="w-full [@media(pointer:coarse)]:min-h-11" aria-expanded={panelOpen} onClick={() => setPanelOpen((open) => !open)}>
            {panelOpen ? <ChevronDown /> : <ChevronUp />}
            <span className="min-w-0 truncate">{panelOpen ? tr("record-panel-hide") : sidePanelSections || tr("record-panel-show")}</span>
          </Button>
        </div>
      </div>

      <RecordCommandBar busy={busy} isPhone={isPhone} phoneNav={phoneNav} mode={barMode} badge={barBadge} status={barStatus} tone={barTone} noticeCount={noticeCount} confirm={barConfirm}
        commands={commands} commandsOpen={isActive && commandsOpen} onCommandsOpenChange={setCommandsOpen} onNotices={() => setNoticesOpen(true)} onRun={runCommand} onRunCommandLine={runCommandLine} />

      <CurrencySourceNotice notice={isActive ? currencyNotice : null} onClose={() => setCurrencyNotice(null)} />
      <Dialog open={isActive && noticesOpen} onOpenChange={setNoticesOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{tr("record-notices-title")}</DialogTitle>
            <DialogDescription className="sr-only">{tr("record-notices-title")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {barError && <ErrorAlert descriptionClassName="whitespace-pre-wrap break-words text-xs">{barError}</ErrorAlert>}
            {pricingNotice && <ErrorAlert>
              {pricingNotice}
              <Button type="button" variant="link" onClick={pricing.refresh}>{tr("msg-refresh")}</Button>
            </ErrorAlert>}
            {fxHelp && <p className="text-sm text-muted-foreground">{tr(fxHelp)}</p>}
      {newerLinkedValues(form).map((link) => (
        <section
          key={link.linkColumn}
          className="rounded-lg border border-warning-text bg-warning-surface text-warning-surface-foreground p-3 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium">{tr("record-link-newer", { link: link.linkColumn })}</h2>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || editing || dirty || viewingSavedVersion || !!mutationGuard || !recordAccess.canUpdate}
              onClick={() => { setNoticesOpen(false); void acceptLinkedVersion(link.linkColumn, link.id, link.version); }}
            >
              {tr("record-link-accept")}
            </Button>
          </div>
          <p className={uiText.hint}>{tr("record-link-snapshot-hint")}</p>
          {/* Phones list the saved and latest values under each other instead of side by side. */}
          <dl className="space-y-2 text-sm md:hidden">
            {link.values.map((value) => (
              <div key={value.column} className="min-w-0 space-y-1 border-t pt-2">
                <dt className="font-medium [overflow-wrap:anywhere]">{value.column}</dt>
                <dd className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5">
                  <span className="text-muted-foreground">{tr("record-link-saved")}</span>
                  <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{value.saved || "—"}</span>
                  <span className="text-muted-foreground">{tr("record-link-latest")}</span>
                  <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{value.latest || "—"}</span>
                </dd>
              </div>
            ))}
          </dl>
          <Table className="max-md:hidden">
            <TableHeader>
              <TableRow>
                <TableHead>{tr("td-column-name")}</TableHead>
                <TableHead>{tr("record-link-saved")}</TableHead>
                <TableHead>{tr("record-link-latest")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {link.values.map((value) => (
                <TableRow key={value.column}>
                  <TableHead scope="row">{value.column}</TableHead>
                  <TableCell className="whitespace-pre-wrap">{value.saved || "—"}</TableCell>
                  <TableCell className="whitespace-pre-wrap">{value.latest || "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      ))}
          </div>
        </DialogContent>
      </Dialog>

      <LinkPicker
        open={isActive && editing && !viewingSavedVersion && linkPickerOpen}
        onOpenChange={setLinkPickerOpen}
        fieldName={linkPickerField}
        targetTable={linkPickerTarget}
        isPhone={isPhone}
        onSelect={(id, displayValues) => {
          const fieldIndex = form?.fields.findIndex((field) => field.dataKey === linkPickerField) ?? -1;
          if (fieldIndex >= 0) updateLinkField(fieldIndex, id, displayValues);
        }}
      />

      <Dialog
        open={isActive && conflictState !== null}
        onOpenChange={(open) => {
          if (!open) setConflictState(null);
        }}
      >
        <DialogContent className="grid max-h-[calc(100dvh-2rem)] max-w-4xl grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
          <DialogHeader>
            <DialogTitle>{tr("gui-review-concurrent-changes")}</DialogTitle>
            <DialogDescription>
              {tr("gui-this-record-changed-on-the-server-after-you-opened-it-c")}
            </DialogDescription>
          </DialogHeader>
          {conflictState && (() => {
            const changedFields = conflictState.review.fields.filter((field) => field.classification !== "unchanged");
            const missingChoices = conflictState.review.divergentFields.some((field) => {
              const choice = conflictState.choices[field.dataKey];
              return choice !== "mine" && choice !== "server";
            });
            return (
              <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-4">
                <div className="min-h-0 space-y-2 overflow-y-auto pr-1">
                  {changedFields.length === 0 ? (
                    <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                      {tr("gui-no-field-level-differences-were-found-the-latest-server")}
                    </div>
                  ) : changedFields.map((field) => (
                    <div key={field.dataKey} className="space-y-2 rounded-md border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-sm font-medium" title={field.displayName}>
                          {field.displayName}
                        </span>
                        <Badge variant={field.classification === "divergent" ? "default" : "outline"}>
                          {conflictClassificationLabel(field.classification)}
                        </Badge>
                      </div>
                      <div className="layout-fields grid gap-2">
                        <div className="min-w-0 rounded bg-muted p-2">
                          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            {tr("gui-your-draft")}
                          </div>
                          <div className="mt-1 break-words whitespace-pre-wrap text-sm">
                            {field.mineValue || "—"}
                          </div>
                        </div>
                        <div className="min-w-0 rounded bg-muted p-2">
                          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            {tr("gui-current-server")}
                          </div>
                          <div className="mt-1 break-words whitespace-pre-wrap text-sm">
                            {field.serverValue || "—"}
                          </div>
                        </div>
                      </div>
                      {field.classification === "divergent" && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 text-xs text-muted-foreground">{tr("gui-keep-2")}</span>
                          <Button
                            size="xs"
                            className="[@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:px-3"
                            variant={conflictState.choices[field.dataKey] === "mine" ? "default" : "outline"}
                            onClick={() => setConflictState((previous) => previous ? { ...previous, choices: { ...previous.choices, [field.dataKey]: "mine" } } : previous)}
                          >
                            {tr("gui-mine")}
                          </Button>
                          <Button
                            size="xs"
                            className="[@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:px-3"
                            variant={conflictState.choices[field.dataKey] === "server" ? "default" : "outline"}
                            onClick={() => setConflictState((previous) => previous ? { ...previous, choices: { ...previous.choices, [field.dataKey]: "server" } } : previous)}
                          >
                            {tr("gui-server")}
                          </Button>
                        </div>
                      )}
                      {field.classification === "server-refreshed" && (
                        <p className={uiText.hint}>
                          {tr("gui-this-value-is-server-owned-and-will-be-refreshed-automa")}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setConflictState(null)}>
                    {tr("gui-keep-editing")}
                  </Button>
                  <Button variant="ghost" onClick={discardConflict}>{tr("gui-use-server-version")}</Button>
                  <Button disabled={missingChoices || busy} onClick={applyConflictChoices}>
                    {tr("gui-apply-choices")}
                  </Button>
                </DialogFooter>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}

type NarrowRequest = { key: string; filter: ActiveRecordFilter; sequence: number };

/** The page stays mounted while the user is elsewhere; `routeActive` is false then and nothing on it reacts to keys. */
export default function RecordPage({ routeActive = true }: { routeActive?: boolean }) {
  const ws = useWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();
  const [openedRecord, setOpenedRecord] = useState<{ key: string; sequence: number } | null>(null);
  const [narrowRequest, setNarrowRequest] = useState<NarrowRequest | null>(null);
  const [bufferFilters, setBufferFilters] = useState<Record<string, ActiveRecordFilter | null>>({});
  const handleFilterChange = useCallback((key: string, filter: ActiveRecordFilter | null) => {
    setBufferFilters((current) => current[key] === filter ? current : { ...current, [key]: filter });
  }, []);
  const searchOpen = routeActive && searchParams.get("search") === "1";
  useKeymapModes(["form_search", "picker", "global"], searchOpen, { text: true });
  const searchModeParam = searchParams.get("search_mode");
  const requestedSearchMode: SearchMode | null = searchModeParam === "tables" || searchModeParam === "data" ? searchModeParam : null;
  const buffers = ws.recordBuffers.filter((buffer) => buffer.profile === "global" || buffer.profile === ws.selectedProfile);
  const activeBuffer = buffers.find((buffer) => buffer.key === ws.activeRecordBufferKey) ?? buffers[0];
  const profile = activeBuffer?.profile ?? ws.selectedProfile;
  const catalogProfile = ws.selectedProfile;

  function setSearchOpen(open: boolean, mode?: SearchMode) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (open) next.set("search", "1"); else next.delete("search");
      if (open && mode) next.set("search_mode", mode); else next.delete("search_mode");
      return next;
    }, { replace: true });
  }

  function handleRecordOpened(kind: SearchOpenKind) {
    setSearchOpen(false);
    if (kind !== "record") return;
    // The opened buffer is known once Tauri has answered.
    void recordBuffersSettled().then(() => {
      const workspace = useWorkspace.getState();
      const key = workspace.activeRecordBufferKey;
      const target = workspace.recordBuffers.find((buffer) => buffer.key === key);
      if (!target || target.dirty || target.saving) return;
      setOpenedRecord((current) => ({ key, sequence: (current?.sequence ?? 0) + 1 }));
      setSearchParams((current) => {
        const next = new URLSearchParams(current);
        next.set("view", "form");
        return next;
      }, { replace: true });
    });
  }

  const noBuffers = buffers.length === 0;
  useEffect(() => {
    if (!routeActive || !noBuffers) return;
    return registerActions({ picker_toggle: () => setSearchOpen(!searchOpen, "tables") });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeActive, noBuffers, searchOpen]);

  function handleNarrow(filter: ActiveRecordFilter) {
    if (!activeBuffer) return;
    setNarrowRequest((current) => ({ key: activeBuffer.key, filter, sequence: (current?.sequence ?? 0) + 1 }));
    setSearchOpen(false);
  }

  return (
    <div className="record-page">
      {noBuffers && ws.buffersPending === 0 && (
        <div className="p-4">
          <Button data-record-search variant="outline" onClick={() => setSearchOpen(!searchOpen)} aria-expanded={searchOpen} aria-controls="record-search">
            <Search />
            {tr("nav-search")}
          </Button>
        </div>
      )}
      {searchOpen && <button type="button" className="record-search-backdrop" aria-label={tr("common-dismiss")} onClick={() => setSearchOpen(false)} />}
      <div id="record-search" className="record-search-panel" hidden={!searchOpen} onKeyDown={(event) => {
        if (actionIn(event.nativeEvent, "general") === "exit" && !event.defaultPrevented && !event.nativeEvent.isComposing && event.keyCode !== 229) {
          event.preventDefault();
          event.stopPropagation();
          setSearchOpen(false);
        }
      }}>
        {/* On phones the panel can cover the whole page, leaving no backdrop to tap. */}
        <div className="pointer-events-none sticky top-0 z-10 flex h-0 justify-end md:hidden">
          <Button type="button" variant="ghost" size="icon" className="pointer-events-auto -mt-1 -mr-1 [@media(pointer:coarse)]:size-11" aria-label={tr("common-dismiss")} title={tr("common-dismiss")} onClick={() => setSearchOpen(false)}>
            <X />
          </Button>
        </div>
        <RecordSearch key={JSON.stringify([catalogProfile, profile])} profile={profile} catalogProfile={catalogProfile} initialTable={activeBuffer?.table ?? ""} requestedMode={requestedSearchMode} open={searchOpen} onRecordOpened={handleRecordOpened}
          narrowTable={activeBuffer?.profile === profile ? activeBuffer.table : ""} onNarrow={handleNarrow} activeFilter={activeBuffer ? bufferFilters[activeBuffer.key] ?? null : null} />
      </div>
      <RecordTabs routeActive={routeActive} renderEditor={(buffer, isActive, onReady, tabSwitcher) => (
        <RecordEditor buffer={buffer} isActive={isActive} onReady={onReady} tabSwitcher={tabSwitcher} searchOpen={searchOpen} openedRecord={openedRecord} narrowRequest={narrowRequest}
          onFilterChange={handleFilterChange} onFind={() => setSearchOpen(!searchOpen, "data")} onFindTables={() => setSearchOpen(!searchOpen, "tables")} />
      )} />
    </div>
  );
}
