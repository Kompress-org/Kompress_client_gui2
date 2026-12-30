import { readRowRevision, requireRowRevision, type RowRevision } from "@/records/lib/rowRevision";
import { recordSearchProfile } from "@/records/lib/searchProfile";
import { RecordFieldsScroll } from "@/records/recordSize/RecordFieldsScroll";
import { saveRecordWithReview } from "@/records/components/OwnerMoveReview";
import { saveEnumPosting } from "@/records/enumPosting/save";
import { reviewEnumPosting } from "@/records/enumPosting/confirm";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { OriginBar } from "@/records/recordOrigin/OriginBar";
import { firstEmptyField, originOf, type RecordOrigin } from "@/records/recordOrigin/origin";
import { DeletionReview, deletionBlockers } from "@/records/components/DeletionReview";
import { CopiedFieldsDialog } from "@/records/components/CopiedFieldsDialog";
import { LinkMode } from "@/tables/lib/linkMode";
import { DeliveryNotice, RecordLifecycle, statusLabel, useRecordStatus } from "@/records/components/RecordLifecycle";
import { restricted } from "@/records/lib/lifecycle";
import { RowTimeline } from "@/records/history/RowTimeline";
import { recordDocumentRoute } from "@/documents/lib/recordDocuments";
import { acceptsOverride, acceptsScriptOverride, hasManualValue, initializeValueOverrides, markManualValue, overrideModeChanged, pendingValueModes, resetValueOverride, overrideWriteData, recordSaveInputs } from "@/records/lib/computedScripts";
import { ModeChanges } from "@/records/components/LedgerChanges";
import { useKeybindingSettings } from "@/shared/keybindings/keybindingSettings";
import { actionIn, useKeymapModes, keysFor, registerActions, notifyGuideSurface, registerCanvasLayer, registerKeymapBlocker, subscribeUnhandledPlainKeys, type Step } from "@/shared/keybindings/keybindings";
import { useFieldModes, type FieldModesScreen } from "@/records/lib/fieldModes";
import { createFieldPresenter } from "@/records/lib/fieldPresentation";
import { usePricingCatalog } from "@/modules/pricing/hooks/usePricingCatalog";
import { RecordButtons } from "@/modules/connect_tables/button/RecordButtons";
import { ReviewButtons } from "@/modules/connect_tables/review/ReviewButtons";
import { useSourceReviews } from "@/modules/connect_tables/review/useSourceReviews";
import { useInvoiceLink } from "@/modules/einvoicing/received/invoiceLink";
import { useRecordPricing } from "@/modules/pricing/hooks/useRecordPricing";
import { isCompanyTable, COMPANY_DIRECTORY_TABLE, hasCompanyDraft, type CompanySelection } from "@/records/lib/companies";
import { PageLayout } from "@/shared/layout/PageLayout";
import { getDateOrder, subscribeDateOrder, formatTemporal, temporalInputType } from "@/shared/temporal/temporal";
import { translate as tr, translateError, translateAccountingDescription, useTranslation } from "@/i18n";
import { lazy, memo, Suspense, type KeyboardEvent as ReactKeyboardEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useShallow } from "zustand/react/shallow";
import { flushSync } from "react-dom";
import { useNavigate } from "react-router-dom";
import { recordsApi, type SearchField } from "@/records/api";
import { tablesApi } from "@/tables/api";
import { eshopApi } from "@/modules/eshop/api";
import { accountingApi } from "@/modules/accounting/api";
import { recordFormApi, type RecordFormResponse, type RecordFormSync } from "@/records/recordForm";
import { sameRow, type RowKey } from "@/records/lib/rowKey";
import { recordEditOwner, rememberSplitField } from "@/records/panes/editing";
import { EditingElsewhere } from "@/records/panes/EditingElsewhere";
import type { KeptEdits, RowDraft } from "@/records/buffers";
import { useCustomEshopAvailability } from "@/modules/eshop/useCustomEshopAvailability";
import { useCarryRulesUpdate, useWorkspace, type InitialCarry, type RecordBuffer, type RecordBufferRequest } from "@/workspace/store";
import { navigationHistoryStore, savedNewEntry } from "@/workspace/navigationHistory";
import { useAuth } from "@/auth/store";
import { Button } from "@/shared/ui/button";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Files, FileText, Plus, Search } from "lucide-react";
import "@/records/styles/mobile-record.css";
import { toast } from "sonner";

import { diagnosticsFor, semanticKindFor, rustChecksVersion, storeDateHint, subscribeRustChecks } from "@/records/lib/semantics";
import { ensureRustChecks } from "@/records/lib/fieldChecks";
import { hiddenPhoneExtension } from "@/records/lib/phoneExtension";
import {
  type FormStateShape,
  syncBaseline,
  recomputeUnsavedChanges,
  setFieldValue,
  beginNewRow,
  applyCarryMappings,
  applyKnownValues,
  hasUserEdits,
  isDerivedFieldValue,
  markAutofilled,
  pendingLinkHydrations,
  applyLinkHydration,
  resolveGoToDefinition,
  isFilterLockedField,
  isSuspendedLookupLink,
  hasUnsavedChangesBeyondFilterLock,
} from "@/records/lib/state";
import { type FormTableScript, clearDependentScriptFields, isStrictScript } from "@/records/lib/scripts";
import { clearLinksOutsideScope } from "@/records/linkScope/linkScope";
import { fieldSummaryInfo } from "@/records/lib/fieldInfo";
import { useComputedScripts } from "@/records/lib/useComputedScripts";
import { useRecordNotices } from "@/records/lib/useRecordNotices";
import { SCRIPT_RECOMPUTE_DELAY } from "@/records/lib/computedScripts";
import { carryFieldsFor, carrySourceValues } from "@/tables/lib/carryMappings";
import { rememberCarryForm } from "@/tables/lib/carryForm";
import { validateFormBeforeSave, type FieldValidation } from "@/records/lib/validation";
import { adjacentRecordNavigation, exactRecordNavigation, exactRecordTarget, navigationBoundsFromResponse, normalizeRecordId, type ExactRecordTarget, type RecordVersion } from "@/records/lib/openExactRecord";
import { applyStaleSaveReview, reviewStaleSave } from "@/records/lib/conflict";
import { adjacentEditableField, firstEditableField } from "@/records/lib/keyboard";
import { isMultilineField } from "@/records/lib/mobileInput";
import { activeRecordFilterFromCarry, normalizeRecordFilterQuery } from "@/records/lib/recordFilter";
import { confirmDiscardUnsavedChanges, discardRecordBuffer, registerRecordBufferDiscardHandler } from "@/shared/utils/unsaved";
import { requestCloseRecordTab } from "@/records/panes/closeTab";
import { useConfirmRecordChanges } from "@/records/components/confirmDatesOutsidePeriod";
import { resetFields } from "@/records/lib/overrideResets";
import { runRecordInteractions } from "@/records/components/runRecordInteractions";
import { hasInteractionRules, type TableInteractionRule } from "@/interactions/types";
import type { MoneyCurrency } from "@/records/lib/interactionColumns";
import { isCanonicalDate } from "@/shared/temporal/temporalCalendar";
import { journalIdFromRecordResponse, normalizeJournalResponse, recordLedgerKey, type JournalPreview, type RecordLedgerIdentity } from "@/modules/accounting/lib/journalPreview";
import type { CurrencySource } from "@/records/lib/moneyLayout";
import { recordMutationGuard } from "@/records/lib/recordArchivePolicy";
import { acceptLinkVersionData, applyLinkedSourceValues, hydrateSavedLinks, mergeHydratedLinks, newerLinkedValues, recordLookupsSuspended, recordResolvedLinks, type HydratedLinkResult } from "@/records/lib/linkVersions";
import { RecordCommandBar, type RecordBarConfirm, type RecordPhoneNav } from "@/records/components/RecordCommandBar";
import type { CommandLineAction } from "@/shared/keybindings/commandLine";
import type { RecordTabSwitcher } from "@/records/components/RecordTabs";
import { fxHelpKey } from "@/modules/exchange_rates/revaluation";
import { AccountingRecordTools } from "@/modules/accounting/components/AccountingRecordTools";
import type { LedgerLine } from "@/modules/accounting/components/LedgerLines";
import { RefreshIcon } from "@/shared/layout/RefreshButton";
import { saveOperation } from "@/records/lib/saveOperation";
import { missingOnRefresh, pendingRecordRefresh, recordRefreshDecision, revisionAfterWrite } from "@/records/lib/recordRefresh";
import { ADJACENT_PREFETCH_DELAY, AdjacentPrefetch, type AdjacentAnchor } from "@/records/lib/adjacentPrefetch";
import { LinkHydrationCache } from "@/records/lib/linkHydrationCache";
import { useCurrencyCodes } from "@/modules/exchange_rates/useCurrencyCodes";
import { useEnabledModules, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { parseRecordCommandError } from "@/records/lib/recordCommandError";
import { PERIOD_OPEN } from "@/modules/accounting/lib/accounting";
import { postingDateIssue, type ProfilePeriodState, type AccountingTable } from "@/modules/accounting/lib/accountingWorkspace";
import { tableCapabilities } from "@/auth/authz";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { fetchTableMetadata, loadOrJoinTableOpen, peekPrefetchedTableOpen, type RecordMetadata } from "@/records/lib/recordPrefetch";
import { useDeferredLoading } from "@/shared/utils/useDeferredLoading";
import { isTextEntry, registerAndroidBackHandler } from "@/shared/utils/mobileViewport";
import type { RecordGridMetadata } from "@/records/components/grid/RecordGridView";
import {
  keyedValues,
  rowCurrencySources,
  snapshotFieldKeys,
  valuesFromRow,
  type ActiveRecordFilter,
  type ConflictState,
  type FieldView,
  type FilterSlot,
  type NavigationMode,
  type RecordViewMode,
} from "@/records/lib/recordEditorHelpers";
import { applyHydratedLink, hydrateLoadedRecord, markChildCounts, navigationBounds } from "@/records/lib/hydrateRecord";
import { buildRecordCommands } from "@/records/lib/recordCommands";
import { duplicateCarryFields, duplicateInputs, duplicateRecordForm, duplicateRequestSource } from "@/records/lib/recordDuplicate";
import { useDuplicateReview } from "@/records/components/DuplicateRecordDialog";
import { recordDisplayLabel } from "@/records/lib/recentRecords";
import { RECORD_PHONE_MEDIA, useRecordLayout } from "@/records/lib/recordLayoutStore";
import type { AccountingPeriodSummary } from "@/records/lib/linkedRowInfo";
import { dataMenuLayout } from "@/records/lib/dataMenu";
import { RecordDataMenu } from "@/records/components/RecordDataMenu";
import { useRecordCursor } from "@/records/useRecordCursor";
import { useRecordFormatting } from "@/records/useRecordFormatting";
import { dataMenuKey, resolveInitialRecordView } from "@/records/lib/recordViewPreference";
import { RecordNavigation, RecordTitle, RecordTopBar, type RecordTopBarProps, RecordViewSwitcher } from "@/records/components/RecordTopBar";
import { RecordRowRail, type RowListMemory } from "@/records/components/RecordRowRail";
import { RecordFilterFields } from "@/records/components/RecordFilterFields";
import { RecordFieldDetails, RecordFormFields } from "@/records/components/RecordFormFields";
import { RecordInspectorPanel, type RecordInspectorHandle } from "@/records/components/RecordInspectorPanel";
import { historyPreviewValue, normalizeHistoryPreview } from "@/records/history/historyPreview";
import { SavedChildren, type SavedChildrenHandle } from "@/records/history/SavedChildren";
import { RecordModals } from "@/records/components/RecordModals";
import { OpenRecordMap, RecordMapNavbarButton, type MapMemory } from "@/records/recordMap/entry";
import { refreshGridMap, type GridCursor, type GridSelection, type MapRequest } from "@/records/recordMap/gridSelection";
import { QrScanRecordDialog } from "@/qr_scan/components/QrScanRecordDialog";
import { useTableQrInputConfig } from "@/qr_scan/lib/useQrTables";

function deriveRecordLabel(form: FormStateShape | null, rawResponse?: any): string {
  if (!form) return "";
  const row = rawResponse?.row ?? rawResponse;
  const rowDisplayValues = row?.row_display_values ?? row?.rowDisplayValues ?? rawResponse?.row_display_values ?? rawResponse?.rowDisplayValues;
  return recordDisplayLabel({
    rowDisplayValues,
    fieldValues: form.fields.map((field, index) => ({
      key: field.dataKey,
      value: form.values[index] ?? "",
      display: form.linkDisplayMap[index] ?? form.values[index] ?? "",
      isComputed: field.isComputed,
      isChild: Boolean(field.childReference),
    })),
  });
}

/** Touch screens, where one tap on a value opens its editor; mice and trackpads keep the read-mode click. */
const coarsePointer = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
const RecordGridView = lazy(() => import("@/records/components/grid/RecordGridView").then((module) => ({ default: module.RecordGridView })));
const RecordMap = lazy(() => import("@/records/recordMap/RecordMap"));

export type RecordEditorProps = {
  buffer: RecordBuffer;
  isActive: boolean;
  isVisible: boolean;
  inSplit: boolean;
  reportReturn: RecordTopBarProps["reportReturn"];
  viewParam: string | null;
  searchOpen: boolean;
  openedRecord: { key: string; sequence: number } | null;
  narrowRequest: { key: string; filter: ActiveRecordFilter; sequence: number } | null;
  onFilterChange: (bufferKey: string, filter: ActiveRecordFilter | null) => void;
  onFind: () => void;
  onFindTables: () => void;
  onReviewCompanies: () => void;
  onReady?: (bufferKey: string) => void;
  /** Opens the sheet listing every tab; phones show it in place of the tab strip. */
  tabSwitcher?: RecordTabSwitcher;
};

type ComparisonProps = {
  profile: string;
  table: string;
  rowId: string;
};

export function RecordEditor(props: RecordEditorProps | { comparison: ComparisonProps }) {
  if ("comparison" in props) return <RecordComparison {...props.comparison} />;
  return <EditableRecord {...props} />;
}

// Reviewing a proposal never opens a writable buffer or replaces a user's draft.
function RecordComparison({ profile, table, rowId }: ComparisonProps) {
  const formatting = useRecordFormatting(profile);
  const [record, setRecord] = useState<ReturnType<typeof normalizeHistoryPreview>>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    void recordsApi.getRecord(profile, table, rowId).then(response => {
      if (!cancelled) setRecord(normalizeHistoryPreview(response));
    }).catch(cause => { if (!cancelled) setError(translateError(cause)); });
    return () => { cancelled = true; };
  }, [profile, table, rowId]);
  return <div className="space-y-3">
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {record && <details>
      <summary className="cursor-pointer text-sm font-medium">{table} · #{rowId}</summary>
      <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2 py-2 text-sm [overflow-wrap:anywhere]">
        {record.fields.map(({ name, value }) => <div key={name} className="contents">
          <dt className="text-muted-foreground">{name}</dt>
          <dd>{formatting.field(table, name, historyPreviewValue(value))}</dd>
        </div>)}
      </dl>
    </details>}
  </div>;
}

const EditableRecord = memo(function EditableRecord({ buffer, isActive, isVisible, inSplit, reportReturn, viewParam, searchOpen, openedRecord, narrowRequest, onFilterChange, onFind, onFindTables, onReviewCompanies, onReady, tabSwitcher }: RecordEditorProps) {
  useKeybindingSettings();
  const dateOrder = useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const ws = useWorkspace(useShallow((state) => ({
    selectedProfile: state.selectedProfile,
    recordDataRevision: state.recordDataRevision,
    schemaRevision: state.schemaRevision,
    updateRecordBuffer: state.updateRecordBuffer,
    bumpRecordDataRevision: state.bumpRecordDataRevision,
    forgetShownRow: state.forgetShownRow,
    keepRecordRow: state.keepRecordRow,
    rememberRecord: state.rememberRecord,
    clearRememberedRecord: state.clearRememberedRecord,
    releaseRecordRow: state.releaseRecordRow,
    openExactRecord: state.openExactRecord,
    openRecordBuffer: state.openRecordBuffer,
    switchRecordBuffer: state.switchRecordBuffer,
  })));
  const session = useWorkspaceSession();
  const auth = useAuth();
  const nav = useNavigate();

  const table = buffer.table;
  const profile = buffer.profile;
  const activeRef = useRef(isActive);
  useLayoutEffect(() => {
    activeRef.current = isActive;
    return () => { activeRef.current = false; };
  }, [isActive]);
  function focused() {
    return activeRef.current && useWorkspace.getState().activeRecordBufferKey === buffer.key;
  }
  const enabledModules = useEnabledModules(profile);
  const metadataProfile = recordSearchProfile(profile, ws.selectedProfile);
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
  const initialPhone = typeof window !== "undefined" && !!window.matchMedia?.(RECORD_PHONE_MEDIA).matches;
  const [isPhone, setIsPhone] = useState(initialPhone);
  const sharedView = useRecordLayout((state) => state.viewMode);
  const sharedViewRevision = useRecordLayout((state) => state.viewRevision);
  const setSharedView = useRecordLayout((state) => state.setPreferredView);
  const initialView = inSplit ? "form" : resolveInitialRecordView({
    searchParam: viewParam,
    stored: sharedView,
  });
  const [viewMode, setViewMode] = useState<RecordViewMode>(initial.version && initialView === "grid" ? "form" : initialView);
  const rowListMemory = useRef<RowListMemory>({ query: "", scope: "", count: 0, scrollTop: 0 });
  const chooseView = useCallback((view: RecordViewMode, updateRoute = true) => {
    setViewMode(view);
    if (!inSplit) {
      setSharedView(view);
      if (updateRoute) nav(`/record?view=${view}`, { replace: true });
    }
  }, [inSplit, nav, setSharedView]);
  const syncedViewRevision = useRef(sharedViewRevision);
  const [gridDirty, setGridDirty] = useState(false);
  const [gridSelection, setGridSelection] = useState<GridSelection>({ id: "" });
  const gridSelectedId = gridSelection.id;
  const gridCursor = useRef<GridCursor | null>(null);
  const [mapRequest, setMapRequest] = useState<MapRequest | null>(null);
  const updateMapCursor = useCallback((cursor: GridCursor | null) => {
    setMapRequest(request => refreshGridMap(request, cursor));
  }, []);
  const mapMemory = useRef<MapMemory>({});
  const mapAvailable = isActive && !searchOpen && !!metadataProfile && (profile === "global" || profile === ws.selectedProfile);
  const mapOpen = !!mapRequest && mapAvailable && mapRequest.grid?.id === (viewMode === "grid" ? gridSelectedId : undefined);
  const readGridDraft = mapOpen && !gridSelection.editing ? mapRequest?.grid?.readDraft : undefined;
  const gridDraft = useMemo(() => readGridDraft?.() ?? null, [readGridDraft]);
  useLayoutEffect(() => {
    if (!mapOpen) { setMapRequest(null); return; }
    return registerKeymapBlocker(() => true);
  }, [mapOpen]);
  const gridHeldRowRef = useRef<RowKey | null>(null);
  const rememberGridHeldRow = useCallback((row: RowKey | null) => { gridHeldRowRef.current = row; }, []);
  const handledSearchOpen = useRef(0);
  useEffect(() => {
    if (!isActive || openedRecord?.key !== buffer.key || handledSearchOpen.current === openedRecord.sequence) return;
    handledSearchOpen.current = openedRecord.sequence;
    if (!gridDirty && !buffer.saving && viewMode === "grid") chooseView("form", false);
  }, [buffer.key, buffer.saving, gridDirty, isActive, openedRecord, chooseView, viewMode]);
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
  const [tableInteractions, setTableInteractions] = useState<TableInteractionRule[]>(initial.metadata?.interactions ?? []);
  const tableInteractionsRef = useRef<TableInteractionRule[]>(tableInteractions);
  tableInteractionsRef.current = tableInteractions;
  const [moneyCurrencies, setMoneyCurrencies] = useState<Record<string, MoneyCurrency>>(initial.metadata?.moneyCurrencies ?? {});
  const moneyCurrenciesRef = useRef<Record<string, MoneyCurrency>>(moneyCurrencies);
  moneyCurrenciesRef.current = moneyCurrencies;
  const [fieldValidations, setFieldValidations] = useState<Array<FieldValidation | null>>(initial.hydrated?.fieldValidations ?? []);
  const fieldValidationsRef = useRef<Array<FieldValidation | null>>([]);
  fieldValidationsRef.current = fieldValidations;

  const { active, visitedFields, setActive, forgetVisitedFields: clearVisitedFields, visitFields } = useRecordCursor(
    form ? `${form.profileName}/${form.tableName}/${form.id}` : "",
  );
  const initialFieldKey = useRef(buffer.initialFieldKey);
  useLayoutEffect(() => {
    if (!form || !initialFieldKey.current) return;
    const index = form.fields.findIndex(field => field.dataKey === initialFieldKey.current);
    initialFieldKey.current = undefined;
    if (index >= 0) {
      clearVisitedFields();
      setActive(index);
    }
  }, [form, clearVisitedFields, setActive]);
  const splitField = viewMode === "grid" ? undefined : form?.fields[active]?.dataKey;
  useLayoutEffect(() => {
    rememberSplitField(buffer.key, splitField);
    return () => rememberSplitField(buffer.key, undefined);
  }, [buffer.key, splitField]);
  const [canvasPosition, setCanvasPosition] = useState<Pick<RecordFormResponse, "mode" | "field" | "cursor" | "selection"> & { rowId: string } | null>(null);
  const recordFieldsRef = useRef<HTMLDivElement>(null);
  const canvasIo = useRef<Promise<unknown>>(Promise.resolve());
  const lastCanvasSync = useRef<string | undefined>(undefined);
  const leftInsert = useRef<{ rowId: string; field: number; cursor: number } | null>(null);
  const insertCaret = useRef<{ field: number; cursor: number } | null>(null);
  const newCanvasRow = useRef(0);
  const [editing, setRecordEditing] = useState(false);
  const qrInputConfig = useTableQrInputConfig(metadataProfile, table, profile);
  const [qrDialogOpen, setQrDialogOpen] = useState(false);
  // A picked link keeps its display and filters by that exact record.
  const [filterEntry, setFilterEntry] = useState<FilterSlot[] | null>(null);
  const [filterActive, setFilterActive] = useState(0);
  const [filterEditing, setFilterEditing] = useState(false);
  const [fieldEditing, setFieldEditing] = useState<number | null>(null);
  const [recordBusy, setBusy] = useState(false);
  const [postingBusy, setPostingBusy] = useState(false);
  const busy = recordBusy || postingBusy;
  const [saveConfirmation, setSaveConfirmation] = useState<"saved" | null>(null);
  useEffect(() => {
    if (!saveConfirmation) return;
    const timer = window.setTimeout(() => setSaveConfirmation(null), 4000);
    return () => window.clearTimeout(timer);
  }, [saveConfirmation]);
  const { error, setError, setSaveError, noticesOpen, setNoticesOpen } = useRecordNotices();
  const [missingRow, setMissingRow] = useState(false);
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
  const [ledgerFullscreen, setLedgerFullscreen] = useState(false);
  const [ledgerSearch, setLedgerSearch] = useState("");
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
  const [blockers, setBlockers] = useState<{ id: string; data: Awaited<ReturnType<typeof deletionBlockers>> }>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [postingReviewOpen, setPostingReviewOpen] = useState(false);
  const postingReviewRef = useRef(false);
  const [commandsOpen, setCommandsOpen] = useState(false);
  const [copiedRecord, setCopiedRecord] = useState<string>();
  // Phones: the field whose details and problems the bottom sheet shows, in place of the desktop hint box.
  const [fieldInfo, setFieldInfo] = useState<number | null>(null);
  // Each pane starts with its inspector collapsed. Single-tab mode keeps the shared preference.
  const sharedPanelOpen = useRecordLayout((state) => state.inspectorOpen);
  const setSharedPanelOpen = useRecordLayout((state) => state.setInspectorOpen);
  const [panePanelOpen, setPanePanelOpen] = useState(false);
  const panelOpen = inSplit ? panePanelOpen : sharedPanelOpen;
  const setPanelOpen = inSplit ? setPanePanelOpen : setSharedPanelOpen;
  const togglePanel = () => setPanelOpen(open => !open);
  useEffect(() => {
    if (!inSplit) setPanePanelOpen(false);
  }, [inSplit]);
  const menuKey = dataMenuKey(auth.serverId, auth.userId, metadataProfile, table);
  const menuPreference = useRecordLayout((state) => state.dataMenus[menuKey]);
  const setDataMenu = useRecordLayout((state) => state.setDataMenu);
  const [dataMenuOpen, setDataMenuOpen] = useState(false);
  useEffect(() => {
    if (!isActive || isPhone || viewMode === "grid" || filterEntry) setDataMenuOpen(false);
  }, [isActive, isPhone, viewMode, filterEntry]);
  const recordFormatting = useRecordFormatting(metadataProfile);
  const targetFormatter = useMemo(
    () => ({
      formatField: recordFormatting.field,
      tableColumns: recordFormatting.columns,
      allowColumn: (table: string, name: string) => {
        const column = recordFormatting.definition(table, name);
        return !!column && !column.field_type?.toLowerCase().includes("password");
      },
    }),
    [recordFormatting.field, recordFormatting.columns, recordFormatting.definition],
  );
  useEffect(() => {
    const query = typeof window === "undefined" ? undefined : window.matchMedia?.(RECORD_PHONE_MEDIA);
    if (!query) return;
    setIsPhone(query.matches);
    const update = () => {
      setIsPhone(query.matches);
      if (query.matches && !isTextEntry(document.activeElement)) setPanelOpen(false);
    };
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [setPanelOpen]);
  const [advanceAfterSave, setAdvanceAfterSave] = useState(false);
  const [retreatAfterRevert, setRetreatAfterRevert] = useState(false);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkPickerField, setLinkPickerField] = useState("");
  const [linkPickerTarget, setLinkPickerTarget] = useState("");
  const [linkPickerQuery, setLinkPickerQuery] = useState("");
  const [viewingSavedVersion, setViewingSavedVersion] = useState(!!initial.hydrated && !!initial.version);
  const [savedVersion, setSavedVersion] = useState<RecordVersion | null>(initial.hydrated ? initial.version ?? null : null);
  const [ownedChildren, setOwnedChildren] = useState(initial.hydrated?.ownedChildren ?? null);
  const savedChildrenRef = useRef<SavedChildrenHandle>(null);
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
  const duplicateLoadRef = useRef<number | null>(null);
  useLayoutEffect(() => () => {
    if (duplicateLoadRef.current === loadGenerationRef.current) {
      loadGenerationRef.current++;
      setBusy(false);
    }
    duplicateLoadRef.current = null;
  }, [isActive, buffer.key, viewMode]);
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
  // Keep the meaning of Enter stable if a phone value grows past the long-text threshold.
  const multilineEditorRef = useRef<{ index: number; multiline: boolean } | null>(null);
  // Tracks a field opened by tapping its row on mobile so Select/CatalogReference dropdowns open in one tap.
  const openedByTapRef = useRef<number | null>(null);
  const activeLabelRef = useRef<HTMLDivElement>(null);
  const runCommandRef = useRef<(id: string) => void>(() => undefined);
  const barConfirmRef = useRef<RecordBarConfirm | null>(null);
  const sidePanelRef = useRef<HTMLElement>(null);
  const inspectorRef = useRef<RecordInspectorHandle>(null);
  // Android Back unwinds this record's state before the app navigates; set during render like `runCommandRef`.
  const androidBackRef = useRef<() => boolean>(() => false);
  useEffect(() => {
    if (!isActive) return;
    return registerAndroidBackHandler(() => androidBackRef.current());
  }, [isActive]);
  // The confirm bar blocks keys through a ref set during render, which nothing else announces.
  useEffect(() => { if (isActive) notifyGuideSurface(); });
  const handledNarrow = useRef(0);

  const recordId = form ? (form.id ? String(form.id) : "") : "";
  const ownerProfile = form?.ownerProfile ?? buffer.ownerProfile ?? profile;
  const owner = useWorkspace(state => viewMode === "grid" ? undefined
    : recordEditOwner(state.recordBuffers, ownerProfile, table, recordId, buffer.key));
  const editedElsewhere = !!owner;
  function ownedElsewhere(id: string) {
    return !!recordEditOwner(useWorkspace.getState().recordBuffers, ownerProfile, table, id, buffer.key);
  }
  const canvasRowId = form ? JSON.stringify([form.profileName, form.tableName, form.id, form.rowRevision, savedVersion, form.id ? 0 : newCanvasRow.current]) : "";
  const pricingLinkKey = JSON.stringify([profile, table, recordId, form?.rowRevision]);
  const pendingPricingLinks = pricingLinks.key === pricingLinkKey ? pricingLinks.values : {};
  const pricingRow = { ...(form ? Object.fromEntries(form.fields.map((field, index) => [field.dataKey, form.values[index] ?? ""])) : {}), ...pendingPricingLinks };
  const pricingBaseline = form ? Object.fromEntries(form.fields.map((field, index) => [field.dataKey, form.baselineValues[index] ?? ""])) : {};
  const pricing = useRecordPricing({ profile, table, recordId, revision: form && form.rowRevision !== "0" ? form.rowRevision : null,
    row: pricingRow, baseline: pricingBaseline, editing: (editing || !!form?.hasUnsavedChanges) && !viewingSavedVersion && !editedElsewhere, enabled: !!form && viewMode !== "grid",
    onAmount: (column, amount) => updateField(column, amount, true) });
  const dirty = !!form?.hasUnsavedChanges || pricing.dirty || Object.keys(pendingPricingLinks).length > 0;
  const userDirty = (form ? hasUserEdits(form) : false) || pricing.dirty || Object.keys(pendingPricingLinks).length > 0;
  const filterDirty = form
    ? (hasUnsavedChangesBeyondFilterLock(form) || pricing.dirty || Object.keys(pendingPricingLinks).length > 0)
    : dirty;
  const duplicateReview = useDuplicateReview(profile, isActive && viewMode !== "grid" && !!form?.duplicateSource);
  const actionId = viewingSavedVersion || viewMode === "grid" ? "" : recordId;
  const reviewIds = useMemo(() => isActive && actionId && !filterEntry ? [actionId] : [],
    [isActive, actionId, filterEntry, recordDataRevision, form?.rowRevision]);
  const reviews = useSourceReviews(profile, table, reviewIds);
  const lifecycle = useRecordStatus(profile, table, actionId, form?.rowRevision ?? "0", recordDataRevision);
  const lifecycleGuard = lifecycle?.row && restricted(lifecycle.row) ? statusLabel(lifecycle.row) : null;
  const mutationGuard = recordMutationGuard({ viewingSavedVersion }) ?? (editedElsewhere ? tr("record-pane-editing-elsewhere") : lifecycleGuard);
  const permissions = tableCapabilities(auth.permissions, profile, table);
  const recordAccess = lifecycleGuard || editedElsewhere ? { ...permissions, canUpdate: false, canDelete: false } : permissions;
  const copiedKey = actionId && lifecycle?.row?.dynamic
    && form?.fields.some(field => field.linkedValue?.mode === LinkMode.Copied || field.linkedValue?.overridable)
    ? JSON.stringify([profile, table, actionId, lifecycle.row.revision]) : undefined;
  const copiedOpen = !!copiedKey && copiedKey === copiedRecord;
  const confirmRecordChanges = useConfirmRecordChanges(profile, JSON.stringify([buffer.key, table, form?.id, form?.rowRevision]), isActive);
  const openCopies = copiedKey ? () => setCopiedRecord(copiedKey) : undefined;
  const { error: computedScriptError, flush: flushComputedScripts } = useComputedScripts(
    form, tableScripts, JSON.stringify([auth.serverId, auth.userId, buffer.key, loadGenerationRef.current, recordDataRevision]),
    !!form && (!form.id || form.hasUnsavedChanges) && isActive && viewMode !== "grid" && !busy && !viewingSavedVersion && !editedElsewhere,
    fieldEditing === null ? 0 : SCRIPT_RECOMPUTE_DELAY, setForm,
  );

  const handleSaveStateChange = useCallback((saving: boolean, saveError: string) => {
    ws.updateRecordBuffer(buffer.key, { saving, saveError });
  }, [buffer.key, ws.updateRecordBuffer]);

  function showSaveError(message: string) {
    setSaveError(message);
    ws.updateRecordBuffer(buffer.key, { saveError: message });
    visitFields(formRef.current?.fields.length ?? 0);
  }

  /** Other buffers reload what this one saved; this one already shows it. */
  function announceRecordWrite() {
    adjacentPrefetchRef.current.clear();
    linkHydrationCacheRef.current.clear();
    session?.invalidateCounts();
    ws.bumpRecordDataRevision();
    lastSeenDataRevisionRef.current = revisionAfterWrite(lastSeenDataRevisionRef.current, useWorkspace.getState().recordDataRevision);
  }

  function forgetVisitedFields() {
    newCanvasRow.current += 1;
    clearVisitedFields();
  }

  // Keep already-mounted record tabs in sync when the user switches view mode on any record.
  useEffect(() => {
    if (syncedViewRevision.current === sharedViewRevision) return;
    syncedViewRevision.current = sharedViewRevision;
    if (inSplit || (viewingSavedVersion && sharedView === "grid")) return;
    if (sharedView === viewMode) return;
    const hasUnsaved = viewMode === "grid" ? gridDirty : userDirty;
    if (hasUnsaved) return;
    if (viewMode === "grid") {
      const current = formRef.current;
      if (current?.id && !current.hasUnsavedChanges) void loadRecord(current.id, true);
      else if (current && !current.id && !current.hasUnsavedChanges) void refreshNavigationTotal();
    }
    setViewMode(sharedView);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedViewRevision, sharedView, inSplit, viewMode, gridDirty, userDirty, viewingSavedVersion]);

  const hasForm = form !== null;
  const currentRecordLabel = useMemo(() => deriveRecordLabel(form), [form]);
  const bufferLabel = recordId && currentRecordLabel ? currentRecordLabel : undefined;
  const wasActive = useRef(isActive);
  useEffect(() => {
    const activated = isActive && !wasActive.current;
    wasActive.current = isActive;
    if (!activated || !focused() || buffer.request || busy) return;
    const selected = viewMode === "grid" ? gridSelectedId : "";
    if (selected || recordId) ws.rememberRecord(profile, table, selected || recordId, savedVersion ?? undefined,
      userDirty || (selected && selected !== recordId) ? undefined : bufferLabel);
  }, [isActive, buffer.request, busy, userDirty, viewMode, gridSelectedId, recordId, savedVersion, bufferLabel, profile, table, ws.rememberRecord]);
  useLayoutEffect(() => {
    ws.updateRecordBuffer(buffer.key, {
      gridSelectedId: viewMode === "grid" ? gridSelectedId : undefined,
      ...(viewMode !== "grid" && {
        ownerProfile,
        dirty: userDirty,
        editingId: (editing || dirty || postingReviewOpen) && recordId ? recordId : undefined,
        gridEditId: undefined,
      }),
      ...(hasForm && {
        id: recordId || undefined,
        version: viewingSavedVersion ? savedVersion ?? undefined : undefined,
        label: bufferLabel,
        newRecord: !recordId,
      }),
    });
  }, [savedVersion, buffer.key, ownerProfile, hasForm, recordId, bufferLabel, viewingSavedVersion, ws.updateRecordBuffer, viewMode, gridSelectedId, editing, dirty, userDirty, postingReviewOpen]);

  // The grid's selected row is the record the form opens on.
  function openGridRecord(id: string) {
    if (!focused()) return;
    chooseView("form");
    navigationHistoryStore.getState().push({ profile, table, recordId: id });
    void loadRecord(id);
  }

  // The grid's New on phones opens a new entry in the form. Loading it as a requested new row,
  // as opening a new entry of this table does, brings back a kept new entry and the current row count.
  function openGridNewRecord() {
    if (!focused()) return;
    if (gridDirty) { setStatusHint(tr("msg-unsaved-changes-save-or-discard-first")); return; }
    if (!recordAccess.canInsert) { setStatusHint(tr("record-permission-insert-required")); return; }
    chooseView("form");
    pendingNewRowRef.current = `${profile}/${table}`;
    pendingCarryRef.current = undefined;
    void loadRecord(undefined);
  }

  async function setRecordView(nextView: RecordViewMode) {
    if (!focused() || buffer.saving) return;
    if (viewingSavedVersion && nextView === "grid") {
      setStatusHint(tr("msg-saved-version-open-current-to-navigate"));
      return;
    }
    if (nextView === viewMode) return;
    if (viewMode === "grid" && gridSelectedId && !gridDirty) {
      openGridRecord(gridSelectedId);
      return;
    }
    const held = gridHeldRowRef.current;
    if (viewMode === "grid" && gridDirty && held) {
      // As in the TUI, the grid's edited row goes on in the form: the grid keeps its edits as it closes, and arriving brings them back.
      chooseView("form");
      if (held.kind === "new") pendingNewRowRef.current = `${profile}/${table}`;
      void loadRecord(held.kind === "record" ? held.id : undefined);
      return;
    }
    const hasUnsaved = viewMode === "grid" ? gridDirty : userDirty;
    if (!await confirmDiscardUnsavedChanges(hasUnsaved) || !focused()) return;
    if (hasUnsaved) discardRecordBuffer(buffer.key);
    if (viewMode !== "grid" && form) {
      clearDraft();
      ws.updateRecordBuffer(buffer.key, { saveError: "" });
      setEditing(false);
      if (form.hasUnsavedChanges) void loadRecord(form.id || undefined);
    } else if (viewMode === "grid" && nextView !== "grid") {
      // Rows saved in the grid show in the form at once; a blank new row stays.
      const current = formRef.current;
      if (current?.id && !current.hasUnsavedChanges) void loadRecord(current.id, true);
      else if (current && !current.id && !current.hasUnsavedChanges) void refreshNavigationTotal();
    }
    chooseView(nextView);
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
      duplicateSource: target.duplicateSource,
      valueOverrides: target.valueOverrides,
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

  function setCommittedRowLedger(response: any, id: string, rowRevision: RowRevision) {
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
    if (!form || viewingSavedVersion) return;
    const references = form.fields.flatMap((field, index) => field.childReference ? [{ ...field.childReference, index }] : []);
    if (!references.length) return;
    let cancelled = false;
    const id = form.id;
    const fields = form.fields;
    const apply = (counts?: Array<{ count?: string; error?: string }>) => {
      if (cancelled) return;
      setForm((current) => {
        if (cancelled || !current || current.id !== id || current.fields !== fields) return current;
        let values = current.values;
        references.forEach((reference, index) => {
          const count = counts?.[index]?.count;
          // A recount keeps the shown count until the new one arrives.
          const nextValue = !id ? "empty" : !counts ? current.values[reference.index] || "…" : count === "0" ? "empty" : count ?? "?";
          if (values[reference.index] === nextValue) return;
          if (values === current.values) values = [...current.values];
          values[reference.index] = nextValue;
        });
        return values === current.values ? current : { ...current, values };
      });
    };
    apply();
    if (id) {
      void recordsApi.countChildRecords(recordSearchProfile(references[0].profile, metadataProfile), references.map((reference) => [reference.table, reference.column, id]))
        .then(apply, () => apply(references.map(() => ({ error: tr("ui-message-c582f93f4ef0") }))));
    }
    return () => { cancelled = true; };
  }, [form?.id, form?.rowRevision, form?.fields, form?.resolvedLinks, childCountRefresh, viewingSavedVersion, metadataProfile]);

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
      if (!fetched.length && !base.lookupsSuspended) return;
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
    let missing = false;
    if (!silent) {
      setMissingRow(false);
      setStatusHint("");
      setBusy(true);
      setError("");
      setConflictState(null);
      setConflictReady(false);
      if (requestedVersion) {
        setFilterEntry(null);
        setFilterEditing(false);
      }
      setEditing(false);
      setFieldEditing(null);
    }
    const shown = formRef.current;
    if (shown && (shown.profileName !== profile || shown.tableName !== table)) {
      setForm(null);
      setAccountingPeriodState(null);
      setTableHasLedger(false);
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
        try {
          return await recordsApi.getRecordForNavigation(profile, table, exactRecordId, mode);
        } catch (cause) {
          const current = formRef.current;
          missing = silent && missingOnRefresh(cause, exactRecordId, current?.id,
            editingRef.current || !!current?.hasUnsavedChanges || !!useWorkspace.getState().recordBuffers.find(b => b.key === buffer.key)?.dirty);
          throw cause;
        }
      };
      const [loaded, metadata, mode] = await Promise.all([
        opened ? opened.loaded : loadSelectedRecord(),
        cachedMetadata ?? opened?.metadata ?? fetchTableMetadata(session, schemaRevisionAtStart, profile, metadataProfile, table, { force: !!options.reloadMetadata }),
        modeForLoad,
      ]);
      if (loadGeneration !== loadGenerationRef.current) return;
      const hydrated = hydrateLoadedRecord(profile, table, metadata, loaded, mode, exactRecordId, requestedVersion, requestedNewRow ? null : opened?.linkRecords ?? {});
      const next = hydrated.form;
      // The same row keeps its counts on screen until they are counted again.
      if (!requestedVersion && !viewingSavedVersion && next.id && shown?.id === next.id && shown.profileName === profile && shown.tableName === table) {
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
            const matched: any = await recordsApi.getFilteredRecord(metadataProfile, table, carriedFilter.query, carriedFilter.fields, 0);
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
              const matched: any = await recordsApi.getFilteredRecord(metadataProfile, table, filter.query, filter.fields, 0);
              if (loadGeneration !== loadGenerationRef.current) return;
              const total = navigationBounds(matched, { current: 1, total: 0 }).total;
              const offset = next.currentPosition > 0 && next.currentPosition <= total ? next.currentPosition - 1 : total - 1;
              const found: any = offset === 0 ? matched : offset > 0 ? await recordsApi.getFilteredRecord(metadataProfile, table, filter.query, filter.fields, offset) : null;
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
        if (carry) {
          applyCarryMappings(next, carry.mappings, carry.sources);
          applyKnownValues(next, carry.known ?? {});
          markAutofilled(next);
        }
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
      // Commit the metadata with the row, after any asynchronous link hydration.
      setNavigationMode(mode);
      setNavigationConfigPath(path);
      if (!cachedMetadata) {
        const upToDate = metadata.complete && schemaRevisionAtStart === useWorkspace.getState().schemaRevision;
        metadataRef.current = upToDate ? metadata : null;
        if (upToDate) lastSeenSchemaRevisionRef.current = schemaRevisionAtStart;
      }
      setAccountingTable(metadata.accountingTable);
      setTableScripts(metadata.scripts);
      setTableInteractions(metadata.interactions);
      setMoneyCurrencies(metadata.moneyCurrencies);
      setCurrencySources(metadata.currencySources);
      setFieldValidations(hydrated.fieldValidations);
      setTableHasLedger(hydrated.tableHasLedger);
      setExactPositionKnown(hydrated.exactPositionKnown);
      currencyGeneration.current += 1;
      seenCurrencySources.current = rowCurrencySources(next, metadata.currencySources);
      setCurrencyNotice(null);
      setForm(next);
      lastSeenDataRevisionRef.current = Math.max(lastSeenDataRevisionRef.current, revisionAtStart);
      setViewingSavedVersion(!!requestedVersion);
      setSavedVersion(requestedVersion ?? null);
      setOwnedChildren(hydrated.ownedChildren);
      if (next.id && !requestedVersion) setCommittedRowLedger(loaded, next.id, next.rowRevision);
      else clearCommittedRowLedger();
      const loadedLabel = deriveRecordLabel(next, loaded);
      if (next.id && focused()) ws.rememberRecord(profile, table, next.id, requestedVersion, loadedLabel);
      if (!keepCursor) {
        forgetVisitedFields();
        setActive(0);
      }
      // The person came to fill in the rest.
      if (carry?.known && recordAccess.canInsert) {
        const first = firstEmptyField(next);
        setActive(first);
        pendingFieldEditorRef.current = first;
        setEditing(true);
      }
    } catch (e: any) {
      if (loadGeneration === loadGenerationRef.current && (!silent || missing)) {
        setMissingRow(missing);
        setForm(null);
        setViewingSavedVersion(false);
        setSavedVersion(null);
        setOwnedChildren(null);
        clearCommittedRowLedger();
        if (focused()) ws.clearRememberedRecord(profile, table);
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
        ? await recordsApi.getFilteredRecord(metadataProfile, table, filter.query, filter.fields, 0)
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
      showSaveError(staleMessage);
      return;
    }
    try {
      const latest: any = await recordsApi.getRecordForNavigation(profile, table, current.id, navigationMode);
      const row = latest?.row ?? latest;
      const latestData: Record<string, unknown> = row?.data ?? latest?.data ?? row ?? {};
      const latestRevision = requireRowRevision(
        latestData.row_revision ?? latestData.rowRevision ?? row?.row_revision ?? row?.rowRevision ?? latest?.row_revision ?? latest?.rowRevision,
      );
      const serverValues = valuesFromRow(current.fields, latestData);
      const server = { fields: current.fields, values: serverValues, valueOverrides: {} };
      initializeValueOverrides(server, tableScriptsRef.current, latest);
      const review = reviewStaleSave({
        fields: current.fields,
        baselineValues: current.baselineValues,
        mineValues: current.values,
        mineOverrides: current.valueOverrides,
        serverOverrides: server.valueOverrides,
        serverValues,
        latestServerRevision: latestRevision,
        quantityLedgerFields: current.quantityLedgerFields,
        serverOwnedFields: current.serverOwnedFields,
        referenceDisplayFields: current.referenceDisplayFields,
        childReferenceFields: current.childReferenceFields,
      });
      setConflictState({ recordId: current.id, review, choices: {}, resolvedLinks: recordResolvedLinks(latest), lookupsSuspended: recordLookupsSuspended(latest) });
      setConflictReady(false);
      setError("");
    } catch (error: any) {
      showSaveError(tr("dynamic-value1-could-not-load-the-latest-server-values-value2", { value1: staleMessage || tr("record-changed-after-load"), value2: translateError(error) }));
    }
  }

  // A hidden buffer never takes the user away from the page they are on.
  useEffect(() => {
    if (!table && isActive) nav("/tables");
  }, [table, isActive, nav]);

  useEffect(() => {
    if (!table) return;
    // Changing the search profile of a shared table must not reload over an open edit.
    if (formRef.current && (editingRef.current || userDirty || gridDirty || buffer.saving)) return;
    // Both StrictMode setups use the target from the same render.
    const request = buffer.request;
    // The tab strip keeps the previous editor visible until this initial load is ready.
    if (request && !isActive && formRef.current) return;
    if (request) {
      handledRequestRef.current = request.sequence;
      ws.updateRecordBuffer(buffer.key, { request: undefined });
    }
    const prefetchedForm = initial.hydrated?.form;
    if (prefetchedForm && loadGenerationRef.current === 0
      && initial.metadata?.key === JSON.stringify([profile, metadataProfile, table])) {
      if (prefetchedForm.id && focused()) ws.rememberRecord(profile, table, prefetchedForm.id, initial.version, deriveRecordLabel(prefetchedForm));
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
    if (!isActive || !request || request.sequence === handledRequestRef.current) return;
    handledRequestRef.current = request.sequence;
    ws.updateRecordBuffer(buffer.key, { request: undefined });
    openRequest(request);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, buffer.request]);

  function openRequest(request: RecordBufferRequest) {
    if (buffer.saving) { setError(tr("record-buffer-wait-for-save")); return; }
    if (viewMode === "grid" && gridDirty && !(request.kind === "record"
      && buffer.kept.some(({ row }) => row.kind === "record" && row.id === request.target.id))) {
      setError(tr("msg-unsaved-changes-save-or-discard-first"));
      return;
    }
    const current = formRef.current;
    if (dirty && !current?.hasUnsavedChanges) { setError(tr("msg-unsaved-changes-save-or-discard-first")); return; }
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
    if (viewMode === "grid") chooseView("form", false);
    pendingNewRowRef.current = request.kind === "new" ? `${profile}/${table}` : "";
    pendingCarryRef.current = request.kind === "new" ? request.initialCarry : undefined;
    void loadRecord(request.kind === "record" ? request.target : undefined, false, { usePrefetch: request.kind === "record" });
  }

  // Saving, discarding or leaving a restored kept row clean drops its hidden tab placeholder.
  useEffect(() => {
    const held = shownKeptRowRef.current;
    if (!held) return;
    if (!form || viewMode === "grid" || viewingSavedVersion || !userDirty || !sameRow(rowOf(form), held)) {
      shownKeptRowRef.current = null;
      ws.forgetShownRow(buffer.key);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, userDirty, viewMode, viewingSavedVersion, buffer.key]);

  // Arriving on a row whose edits were kept brings them back, as in the TUI.
  useEffect(() => {
    if (busy || userDirty || !form || viewingSavedVersion || viewMode === "grid") return;
    const row = rowOf(form);
    const kept = buffer.kept.find((edits) => sameRow(edits.row, row));
    if (kept && restoreDraft(kept)) {
      shownKeptRowRef.current = row;
      ws.releaseRecordRow(buffer.key, row);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, userDirty, form, buffer.kept, viewingSavedVersion, viewMode, editedElsewhere]);

  // Rows saved in any buffer show here without Refresh. Edits are never replaced:
  // a row with edits refreshes only its counts, and a busy form waits until idle.
  const refreshDecision = recordRefreshDecision({
    shown: viewMode !== "grid", editing, fieldEditing: fieldEditing !== null, busy, saving: !!buffer.saving,
    conflict: conflictState !== null, viewingSavedVersion, filterEntry: filterEntry !== null, linkPickerOpen,
    confirmOpen: confirmDelete || postingReviewOpen, shownKeptRow: shownKeptRowRef.current !== null, unsaved: dirty,
  });
  const blankSchemaAttempt = useRef<number | null>(null);
  useEffect(() => {
    if (!isVisible || buffer.request || postingReviewRef.current) return;
    const pending = pendingRecordRefresh(recordDataRevision, lastSeenDataRevisionRef.current, schemaRevision, lastSeenSchemaRevisionRef.current);
    if (!pending) return;
    if (pending === "schema") {
      metadataRef.current = null;
      adjacentPrefetchRef.current.clear();
    }
    const current = formRef.current;
    if (!current) return;
    if (refreshDecision === "childCounts") {
      if (childCountRevisionRef.current === recordDataRevision) return;
      childCountRevisionRef.current = recordDataRevision;
      setChildCountRefresh((count) => count + 1);
      return;
    }
    if (refreshDecision !== "reload") return;
    if (pending === "schema") {
      if (current.id) void loadRecord(exactRecordTarget(profile, table, current.id) ?? current.id, true, { reloadMetadata: true, silent: true });
      else if (blankSchemaAttempt.current !== schemaRevision) {
        // A non-silent load toggles busy. Incomplete metadata must not start a retry loop.
        blankSchemaAttempt.current = schemaRevision;
        pendingNewRowRef.current = `${profile}/${table}`;
        pendingCarryRef.current = undefined;
        void loadRecord(undefined, true, { reloadMetadata: true });
      }
      return;
    }
    const filter = recordFilterRef.current;
    // The other pane's write can reorder the matches. Keep this pane on the same record.
    if (filter && current.id && current.currentPosition > 0 && !inSplit) void loadFilteredRecord(filter, current.currentPosition - 1, false, { silent: true });
    else if (current.id) void loadRecord(exactRecordTarget(profile, table, current.id) ?? current.id, true, { silent: true, afterWrite: inSplit && !!filter });
    // A blank new row stays; only its place among the rows moves.
    else void refreshNavigationTotal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible, inSplit, buffer.request, recordDataRevision, schemaRevision, refreshDecision, postingReviewOpen]);

  // Resting on a saved row fetches the rows before and after it, so Previous and Next show at once.
  const adjacentScope = { profile, table, navigationMode, dataRevision: recordDataRevision };
  const prefetchAdjacent = isActive && viewMode !== "grid" && !!form?.id && !editing && !busy && !viewingSavedVersion && !recordFilter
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
  const shopOpening = useRef<{ session: typeof session; profile: string; table: string } | null>(null);
  useEffect(() => {
    if (!isVisible || !eshopAvailable || !session?.isCurrent() || !table || !profile) return;
    const opened = shopOpening.current;
    if (opened?.session === session && opened.profile === profile && opened.table === table) return;
    shopOpening.current = { session, profile, table };
    void eshopApi.eshopRefreshTable(profile, table).then((result) => {
      if (session.isCurrent() && result.bound && result.received > 0) ws.bumpRecordDataRevision();
    }).catch(() => {});
  }, [isVisible, eshopAvailable, session, profile, table, ws.bumpRecordDataRevision]);

  const rustCheckRevision = useSyncExternalStore(subscribeRustChecks, rustChecksVersion);
  useEffect(() => {
    if (!form) return;
    ensureRustChecks(form.fields.map((field, idx) => ({ dataType: field.dataType, value: form.values[idx] ?? "" })), auth.phoneCountry).catch(() => {});
  }, [form, auth.phoneCountry]);

  /** An empty extension of an empty number stays hidden even when it would be focused, so moves skip it. */
  function extensionHiddenWhenActive(index: number) {
    return !!form && hiddenPhoneExtension(form.fields, form.values, index, index, semanticKindFor);
  }

  const { language } = useTranslation();
  const pricingTables = pricingCatalog.tables.length ? pricingCatalog.tables : undefined;
  const accountingDateColumn = accountingTable?.accountingDateColumn;
  const presentField = useMemo(() => createFieldPresenter({
    fieldValidations, timezone: auth.timezone, phoneCountry: auth.phoneCountry,
    accountingPeriod, accountingDateColumn, pricingTables, currencyCodes,
  }), [fieldValidations, auth.timezone, auth.phoneCountry, accountingPeriod, accountingDateColumn,
    pricingTables, currencyCodes, language, dateOrder, rustCheckRevision]);

  const fieldViews: FieldView[] = useMemo(() => {
    if (!form) return [];
    const computedSet = new Set(tableScripts.filter(isStrictScript).map((s) => s.targetColumn));
    return form.fields.map((def, idx) => {
      const value = def.fixedCurrency ?? form.values[idx] ?? "";
      // Overrides, baselines and locks can change even when this field's text stays the same.
      const modified = !def.fixedCurrency && (!!form.companyQueries?.[def.dataKey]
        || overrideModeChanged(form.valueOverrides?.[def.dataKey])
        || !isDerivedFieldValue(form, idx) && value !== (form.baselineValues[idx] ?? ""));
      return presentField(def, idx, value, form.linkDisplayMap[idx], {
        modified,
        filterLocked: isFilterLockedField(form, idx) || isSuspendedLookupLink(form, idx),
        isComputedScript: computedSet.has(def.dataKey),
      });
    });
  }, [form, tableScripts, presentField]);

  // A row's currency follows the source its link field points at.
  const currencySourceKey = form ? currencySources.map((source) => form.values[form.fields.findIndex((field) => field.dataKey === source.link)] ?? "").join("\u0000") : "";
  useEffect(() => {
    const current = formRef.current;
    if (!current || !editing || editedElsewhere || viewingSavedVersion || currencySources.length === 0) return;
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
  }, [currencySourceKey, currencySources, editing, editedElsewhere, viewingSavedVersion, profile, table, form?.id, form?.rowRevision]);

  useEffect(() => { setCurrencyNotice(null); }, [profile, table, form?.id, form?.rowRevision]);

  const currentLedgerIdentity = { profile, table, recordId, rowRevision: form?.rowRevision ?? "0" };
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
  })) ?? [];

  function beginFieldEdit(field: FieldView | undefined) {
    const current = formRef.current;
    if (!focused() || !editing || viewingSavedVersion || !current || ownedElsewhere(current.id) || !field || field.def.isComputed || field.filterLocked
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
    if (!isActive || !editing || index === null || !fieldViews[index]) return;
    pendingFieldEditorRef.current = null;
    beginFieldEdit(fieldViews[index]);
  }, [isActive, editing, fieldViews]);

  useLayoutEffect(() => {
    const caret = insertCaret.current;
    if (!isActive || !editing || !caret || fieldEditing !== caret.field) return;
    const input = insertInput();
    if (input && input.selectionStart !== null) {
      const offset = [...input.value].slice(0, caret.cursor).join("").length;
      input.setSelectionRange(offset, offset);
    }
    insertCaret.current = null;
  }, [isActive, editing, fieldEditing]);

  function enterEditMode(caret?: { field: number; cursor: number }) {
    if (!focused() || !form || viewingSavedVersion || ownedElsewhere(form.id)) return false;
    if (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert) {
      setError(form.id ? tr("record-permission-update-required") : tr("record-permission-insert-required"));
      return false;
    }
    const editable = fieldViews.map(({ def, filterLocked }) => ({ computed: def.isComputed, filterLocked }));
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
    if (!focused() || editing || busy || viewingSavedVersion || !current || ownedElsewhere(current.id) || field.def.isComputed || field.filterLocked || field.def.childReference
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
    if (!focused() || busy || viewingSavedVersion || !current || ownedElsewhere(current.id) || field.def.isComputed || field.filterLocked || field.def.childReference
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
    if (!focused()) return;
    const element = document.activeElement;
    if (isTextEntry(element) && window.matchMedia?.("(pointer: coarse)").matches && activeLabelRef.current?.closest(".record-fields-scroll")?.contains(element)) return;
    activeLabelRef.current?.scrollIntoView({ block: "nearest" });
  }, [active, filterActive]);

  useEffect(() => {
    if (!isActive || !narrowRequest || narrowRequest.key !== buffer.key || handledNarrow.current === narrowRequest.sequence || !form) return;
    handledNarrow.current = narrowRequest.sequence;
    if (viewMode === "grid") {
      if (gridDirty || buffer.saving) return;
      chooseView("form");
    }
    void applyRecordFilter(narrowRequest.filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buffer.key, form, isActive, isPhone, narrowRequest, viewMode]);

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
    if (!isActive || !confirmDelete) return;
    const dismissConfirmation = (event: KeyboardEvent) => {
      if (actionIn(event, "general") !== "exit") return;
      event.preventDefault();
      setConfirmDelete(false);
    };
    window.addEventListener("keydown", dismissConfirmation);
    return () => window.removeEventListener("keydown", dismissConfirmation);
  }, [confirmDelete, isActive]);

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
    if (mapOpen) return;
    const run = (id: string) => () => {
      runCommandRef.current(id);
    };
    const handlers: Record<string, () => void> = {};
    if (!confirmDelete) {
      handlers.enter_command_mode = () => setCommandsOpen(true);
      handlers.refresh = run("refresh");
      if (dirty && !busy) handlers.save = run("save");
      if (viewMode !== "grid" && !filterEntry) handlers.toggle_filter = run("filter");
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
  }, [isActive, editing, dirty, busy, viewMode, confirmDelete, filterEntry, mapOpen]);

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
    modes: isActive && !mapOpen, keys: isActive && !mapOpen && viewMode !== "grid" && !confirmDelete,
    extraModes: filterEntry ? ["form_search"] : [],
    selecting: !filterEntry && viewMode !== "grid" && canvasMode === "sel",
  });

  const canvasEnabled = isActive && !mapOpen && viewMode !== "grid" && !editing && !filterEntry && !searchOpen && fieldViews.length > 0
    && !confirmDelete && !commandsOpen && !noticesOpen && !copiedOpen && !conflictState;
  const canvasSync: RecordFormSync | null = form && {
    rowId: canvasRowId,
    fields: fieldViews.map((field) => ({
      name: field.def.originalDisplayName, dataKey: field.def.dataKey, dataType: field.def.dataType,
      scriptComputed: field.isComputedScript, locked: field.filterLocked, readOnly: editedElsewhere || field.def.isComputed,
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
      if (event.isComposing || editing || barConfirmRef.current || viewMode === "grid" || viewingSavedVersion) return;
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
  }, [editing, fieldEditing, busy, dirty, active, fieldViews, isActive, viewingSavedVersion, recordAccess.canUpdate, recordAccess.canInsert]);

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

  function updateField(dataKey: string, value: string, pin = false) {
    if (!editing || !form) return;
    updateFields(form, [{ index: form.fields.findIndex((field) => field.dataKey === dataKey), value, pin }]);
  }

  function updateFields(form: FormStateShape, changes: { index: number; value: string; pin?: boolean }[]) {
    if (busy || !changes.length || mutationGuard || ownedElsewhere(form.id) || (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert)) return;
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
    for (const { index, value, pin } of changes) {
      const field = next.fields[index];
      if (!field || isSuspendedLookupLink(form, index)) continue;
      const dataKey = field.dataKey;
      if (pendingPricingLinks[dataKey] && pendingPricingLinks[dataKey].id !== value) {
        setPricingLinks((before) => ({ ...before, values: Object.fromEntries(Object.entries(before.values).filter(([key]) => key !== dataKey)) }));
      }
      if (next.values[index] === value && !pin) continue;
      const companyLink = field.companySource?.linkColumn;
      if (companyLink && pendingPricingLinks[companyLink]) {
        setPricingLinks(before => ({ ...before, values: Object.fromEntries(Object.entries(before.values).filter(([key]) => key !== companyLink)) }));
      }
      const before = next.values[index];
      setFieldValue(next, index, value, true);
      markManualValue(next, index);
      // A mode-only edit does not trigger a new preview of dependent formulas.
      if (next.values[index] !== before) {
        clearDependentScriptFields(next, index, tableScriptsRef.current);
        if (field.isLink) clearLinksOutsideScope(next, index, tableScriptsRef.current);
      }
      written = true;
    }
    if (!written) return;
    // Re-derive dirty after clearing dependents (cleared values are not dirty)
    recomputeUnsavedChanges(next);
    setConflictReady(false);
    setForm(next);
    if (pendingLinkHydrations(next).length) hydrateFormLinksAsync(next);
  }

  function updateLinkField(fieldIndex: number, id: string, displayValues: string[], company?: CompanySelection) {
    if (busy || mutationGuard || ownedElsewhere(recordId)) return;
    const linkColumn = form?.fields[fieldIndex]?.dataKey;
    if (linkColumn && pendingPricingLinks[linkColumn]) {
      setPricingLinks((before) => ({ ...before, values: Object.fromEntries(Object.entries(before.values).filter(([key]) => key !== linkColumn)) }));
    }
    if (!editing || !form || isSuspendedLookupLink(form, fieldIndex)) return;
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
    if (!company && next.values[fieldIndex] === id && !acceptsOverride(next.fields[fieldIndex])) {
      setForm(next);
      return;
    }
    setFieldValue(next, fieldIndex, id, true);
    if (company && linkColumn && next.values[fieldIndex] === id) {
      const { version, details } = company;
      const data = Object.fromEntries(Object.entries(details).map(([key, value]) => [key, String(value)]));
      const parts = (next.fields[fieldIndex].linkDisplayColumns ?? ["name"]).map(column => data[column] ?? "");
      next.resolvedLinks = { ...next.resolvedLinks, [linkColumn]: {
        id, status: 0, saved: { version, data, row_display_values: parts },
      } };
      next.hydratedLinkData = { ...next.hydratedLinkData, [linkColumn]: { id, data } };
      applyLinkHydration(next, fieldIndex, parts);
      applyLinkedSourceValues(next, linkColumn, data, true);
      setPricingLinks({ key: pricingLinkKey, values: { ...pendingPricingLinks, [linkColumn]: { id, version } } });
    }
    markManualValue(next, fieldIndex);
    if (!id) applyLinkHydration(next, fieldIndex, displayValues);
    clearDependentScriptFields(next, fieldIndex, tableScriptsRef.current);
    if (next.values[fieldIndex] !== form.values[fieldIndex]) {
      clearLinksOutsideScope(next, fieldIndex, tableScriptsRef.current);
    }
    recomputeUnsavedChanges(next);
    setConflictReady(false);
    setForm(next);
    hydrateFormLinksAsync(next);
  }

  /** Puts kept edits back on the row. Edits of columns that no longer exist are named, never dropped quietly. */
  function restoreDraft({ row, draft }: KeptEdits): boolean {
    if (row.kind === "record" && ownedElsewhere(row.id)) return false;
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
    next.valueOverrides = draft.valueOverrides;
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
    next.duplicateSource = row.kind === "new" ? draft.duplicateSource : undefined;
    next.hydratedLinkData = Object.fromEntries(Object.entries(current.hydratedLinkData ?? {}).filter(([key, entry]) => {
      const index = next.fields.findIndex((field) => field.dataKey === key);
      return index >= 0 && normalizeRecordId((next.values[index] ?? "").trim()) === entry.id;
    }));
    recomputeUnsavedChanges(next);
    // Keep ownership continuous as releaseRecordRow removes the kept entry synchronously.
    if (next.id && next.hasUnsavedChanges) ws.updateRecordBuffer(buffer.key, { editingId: next.id });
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
      valueOverrides: applied.valueOverrides,
      baselineValues: [...applied.baselineValues],
      rowRevision: applied.rowRevision,
      resolvedLinks: state.resolvedLinks,
      lookupsSuspended: state.lookupsSuspended,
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

  async function postOption({ def, index, value }: FieldView, option: string | null, beforeWrite: () => void) {
    if (!focused() || !form?.id || !def.enumPosting || busy || viewingSavedVersion || ownedElsewhere(form.id) || option === value) return;
    setPostingBusy(true);
    setError("");
    setSaveConfirmation(null);
    ws.updateRecordBuffer(buffer.key, { saving: true, saveError: "" });
    try {
      const saved = await saveEnumPosting(recordsApi, saveRecordWithReview, profile, table, form.id, form.rowRevision,
        { column: def.dataKey, state: value, beforeWrite }, def.enumPosting, option, auth.timezone);
      if (!saved) return;
      announceRecordWrite();
      if (formRef.current?.fields !== form.fields || formRef.current.id !== form.id) return;
      const { record, revision } = saved;
      setForm(current => {
        if (!current || current.fields !== form.fields || current.id !== form.id) return current;
        const values = [...current.values];
        const baselineValues = [...current.baselineValues];
        values[index] = baselineValues[index] = record.data[def.dataKey];
        return { ...current, values, baselineValues, rowRevision: revision };
      });
      setCommittedRowLedger(record, form.id, revision);
      pricing.carryToRevision(revision);
      setPricingLinks({ key: JSON.stringify([profile, table, form.id, revision]), values: pendingPricingLinks });
    } catch (error) {
      showSaveError(`${def.originalDisplayName}: ${translateError(error)}`);
    } finally {
      setPostingBusy(false);
      ws.updateRecordBuffer(buffer.key, { saving: false });
    }
  }

  // Keep the approval valid during its own write, but stop for competing operations.
  const guardPosting = useActionGuard(session, auth.timezone, auth.permissions, buffer.key, isActive, viewMode,
    recordBusy, viewingSavedVersion, profile, table, form?.id, form?.rowRevision, form?.fields);
  function requestPostOption(field: FieldView, option: string | null) {
    if (!isActive || !form?.id || busy || viewingSavedVersion || ownedElsewhere(form.id)) return;
    void guardPosting(async isCurrent => {
      const { def, index, value } = field;
      let generation = loadGenerationRef.current;
      const sameField = () => isCurrent() && !ownedElsewhere(form.id) && session?.isCurrent() === true && generation === loadGenerationRef.current
        && formRef.current?.id === form.id && formRef.current.rowRevision === form.rowRevision
        && formRef.current.fields[index] === def && (formRef.current.values[index] ?? "") === value;
      try {
        await reviewEnumPosting({
          profile, table, id: form.id, posting: def.enumPosting, value, option, permissions: auth.permissions, timezone: auth.timezone,
          schemaRevision: lastSeenSchemaRevisionRef.current, currentSchemaRevision: () => useWorkspace.getState().schemaRevision,
        }, sameField, open => {
          if (open) generation = ++loadGenerationRef.current;
          postingReviewRef.current = open;
          setPostingReviewOpen(open);
        }, beforeWrite => postOption(field, option, beforeWrite));
      } catch (error) {
        if (isCurrent()) showSaveError(translateError(error));
        else toast.error(translateError(error));
      }
    });
  }

  async function acceptLinkedVersion(linkColumn: string, id: string, version: string) {
    if (!focused() || !form?.id || busy || editing || form.hasUnsavedChanges || viewingSavedVersion || mutationGuard || !recordAccess.canUpdate || ownedElsewhere(form.id)) return;
    if (!newerLinkedValues(form).some((link) => link.linkColumn === linkColumn && link.id === id && link.version === version)) return;
    if (pricing.setupLoading || pricing.setupError) { showSaveError(pricing.setupError || tr("pricing-wait-for-preview")); return; }
    const field = form.fields.find(candidate => candidate.dataKey === linkColumn);
    const manualLink = field && acceptsScriptOverride(field);
    if (pricing.bindings.some((binding) => binding.fields.some((field) => (field.via_column_name ?? field.column_name) === linkColumn))) {
      const next = { ...form, values: [...form.values], linkDisplayMap: { ...form.linkDisplayMap }, resolvedLinks: { ...form.resolvedLinks } };
      const link = next.resolvedLinks[linkColumn];
      if (link?.newer && String(link.newer.version) === version) {
        next.resolvedLinks[linkColumn] = { ...link, saved: link.newer, newer: null, status: 0 };
        next.hydratedLinkData = { ...next.hydratedLinkData, [linkColumn]: { id: String(link.id), data: { ...link.newer.data } } };
        applyLinkedSourceValues(next, linkColumn, link.newer.data, true);
        hydrateSavedLinks(next);
      }
      if (field && manualLink) markManualValue(next, form.fields.indexOf(field));
      next.hasUnsavedChanges = true;
      setPricingLinks({ key: pricingLinkKey, values: { ...pendingPricingLinks, [linkColumn]: { id, version } } });
      setForm(next);
      return;
    }
    setBusy(true);
    setError("");
    ws.updateRecordBuffer(buffer.key, { saving: true, saveError: "" });
    try {
      const data = manualLink ? { [linkColumn]: { mode: "manual", value: { id, version } } } : acceptLinkVersionData(linkColumn, id, version);
      if (!await saveRecordWithReview(profile, table, form.fields, form.id, data, form.rowRevision)) return;
      announceRecordWrite();
      await loadRecord(form.id, false, { afterWrite: true });
    } catch (error) {
      showSaveError(translateError(error));
    } finally {
      setBusy(false);
      ws.updateRecordBuffer(buffer.key, { saving: false });
    }
  }

  async function handleSave() {
    if (!focused() || !form || !profile || !table || busy || ownedElsewhere(form.id)) return;
    // Freeze edits from the first async validation through the write. A reset
    // can change only the mode and would be lost when the saved row reloads.
    setBusy(true);
    try {
      return await saveForm(form);
    } catch (error) {
      showSaveError(translateError(error));
    } finally {
      setBusy(false);
    }
  }

  async function saveForm(form: FormStateShape): Promise<boolean | void> {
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
    const saveValues = form.values;
    // 1) Server-driven validation first — mirrors `validate_form_before_save` (validation.rs)
    const validationError = validateFormBeforeSave(
      form.fields.map((f) => ({ dataKey: f.dataKey, dataType: f.dataType })),
      saveValues,
      fieldValidationsRef.current.map((validation, index) => isDerivedFieldValue(form, index) ? null : validation),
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
      await ensureRustChecks(form.fields.map((field, idx) => ({ dataType: field.dataType, value: saveValues[idx] ?? "" })), auth.phoneCountry);
    } catch (error) {
      showSaveError(translateError(error));
      return;
    }
    for (let i = 0; i < form.fields.length; i++) {
      if (isDerivedFieldValue(form, i)) continue;
      const kind = semanticKindFor(form.fields[i].dataType);
      if (kind === "decimal") {
        const raw = saveValues[i] ?? "";
        if (raw.trim() !== "") {
          const failure = await accountingApi.decimalParse(raw).then(() => null, (error: unknown) => ({ error }));
          if (failure) {
            showSaveError(tr("dynamic-invalid-value-for-originaldisplayname-error", { originalDisplayName: form.fields[i].originalDisplayName, error: translateError(failure.error) }));
            setActive(i);
            return;
          }
        }
      } else {
        const diags = diagnosticsFor(kind, saveValues[i] ?? "");
        const err = diags.find((d) => d.level === "error");
        if (err) {
          showSaveError(tr("dynamic-invalid-value-for-originaldisplayname-message", { originalDisplayName: form.fields[i].originalDisplayName, message: translateError(err.message) }));
          setActive(i);
          return;
        }
      }
    }
    // Save-warning rules run before the save (skip on profile-impact retries).
    if (hasInteractionRules(tableInteractionsRef.current)) {
      const valueOf = (dataKey: string) => {
        const index = form.fields.findIndex((field) => field.dataKey === dataKey);
        return index >= 0 ? (saveValues[index] ?? "") : "";
      };
      const baselineOf = (dataKey: string) => {
        const index = form.fields.findIndex((field) => field.dataKey === dataKey);
        return index >= 0 ? (form.baselineValues[index] ?? "") : "";
      };
      let interactionResult;
      try {
        interactionResult = await runRecordInteractions({
          rules: tableInteractionsRef.current,
          tableName: table,
          isNewRow: !form.id,
          fields: form.fields,
          moneyCurrencies: moneyCurrenciesRef.current,
          valueOf,
          baselineOf: form.id ? baselineOf : undefined,
        });
      } catch (error) {
        showSaveError(translateError(error));
        return;
      }
      if (interactionResult.status === "cancel") {
        if (interactionResult.focusColumn) {
          const focusIndex = form.fields.findIndex((field) => field.dataKey === interactionResult.focusColumn);
          if (focusIndex >= 0) setActive(focusIndex);
        }
        return;
      }
    }
    // A changed date outside the accounting period is allowed once the user confirms it.
    // The retry that saves for other profiles follows a save that was confirmed already.
    // Global tables have no accounting period, and a posting date outside it is a hard error.
    const resets = resetFields(table, form.id, pendingValueModes(form.fields, form.valueOverrides ?? {}));
    const checkDates = !form.isGlobal && profile !== "global";
    if (checkDates || resets.length > 1) {
      const postingDateColumn = accountingTable?.kind === "posting" ? accountingTable.accountingDateColumn : undefined;
      const dates = !checkDates ? [] : form.fields.flatMap((field, index) => {
        const value = saveValues[index] ?? "";
        return semanticKindFor(field.dataType) === "jiff-date" && isCanonicalDate(value) && value !== form.baselineValues[index] && !field.isComputed
          && !field.childReference && field.dataKey !== postingDateColumn
          && !form.referenceDisplayFields.has(index) && !form.childReferenceFields.has(index)
          && !form.serverOwnedFields.has(index) && !form.quantityLedgerFields.has(index)
          && (!acceptsOverride(field) || form.valueOverrides?.[field.dataKey]?.intent === "manual")
          ? [{ index, label: field.displayName, value }]
          : [];
      });
      let declined: number | "cancel" | null;
      try {
        declined = await confirmRecordChanges(dates, resets);
      } catch (error) {
        showSaveError(translateError(error));
        return;
      }
      if (declined !== null) { if (declined !== "cancel") setActive(dates[declined].index); return; }
    }
    if (ownedElsewhere(form.id)) { showSaveError(tr("record-pane-editing-elsewhere")); return; }
    setError("");
    const origin = originOf(form, buffer.origin);
    ws.updateRecordBuffer(buffer.key, { saving: true, saveError: "" });
    try {
      const data = recordSaveInputs(form, form.baselineValues, (idx) =>
        form.quantityLedgerFields.has(idx) || form.serverOwnedFields.has(idx) || form.referenceDisplayFields.has(idx));
      Object.assign(data, pendingPricingLinks);
      let savedRecordId = form.id;
      const pricingChoices = pricing.choicesForSave();
      if (form.id) {
        const result = await saveRecordWithReview(
          profile, table, form.fields, form.id, overrideWriteData(data, form), form.rowRevision, null, pricingChoices,
        );
        if (!result) return;
        setForm((current) => {
          if (current?.id !== form.id) return current;
          const next = { ...current };
          initializeValueOverrides(next, tableScriptsRef.current, result);
          return next;
        });
      } else {
        const createOperation = saveOperation(form.createOperation);
        const keyed: FormStateShape = { ...form, createOperation };
        setForm(keyed);
        let res: any;
        if (form.duplicateSource) {
          if (pricingChoices !== null || Object.keys(pendingPricingLinks).some(name =>
            !isCompanyTable(form.fields.find(field => field.dataKey === name)?.linkTargetTable))) {
            showSaveError(tr("record-duplicate-pricing"));
            return;
          }
          const inputs = duplicateInputs(form, data);
          const source = duplicateRequestSource(form.duplicateSource);
          const choice = await duplicateReview.review(options => recordsApi.previewDuplicate(profile, table, source, inputs, options));
          if (!choice) return;
          res = await recordsApi.confirmDuplicate(profile, table, source, inputs, choice.options, {
            preview_token: choice.preview.preview_token, operation: createOperation,
          });
          if (!normalizeRecordId(res.inserted_id)) throw new Error(tr("msg-the-server-returned-an-invalid-inserted-row-id"));
        } else {
          const writes = overrideWriteData(data, form);
          res = await recordsApi.createRecord(profile, table, writes, pricingChoices, createOperation);
        }
        const insertedId = res.inserted_id ?? res.insertedId ?? res.id ?? 0;
        if (insertedId !== undefined && insertedId !== null && String(insertedId).trim() !== "" && String(insertedId) !== "0") {
          const insertedRecordId = normalizeRecordId(insertedId);
          if (!insertedRecordId) throw new Error(tr("msg-the-server-returned-an-invalid-inserted-row-id"));
          savedRecordId = insertedRecordId;
          const next: FormStateShape = { ...form, id: insertedRecordId, rowRevision: readRowRevision(res.row_revision ?? res.rowRevision), createOperation: undefined, duplicateSource: undefined };
          initializeValueOverrides(next, tableScriptsRef.current, res);
          next.quantityLedgerFields = new Set(form.quantityLedgerFields);
          next.serverOwnedFields = new Set(form.serverOwnedFields);
          next.referenceDisplayFields = new Set(form.referenceDisplayFields);
          next.childReferenceFields = new Set(form.childReferenceFields);
          next.stickyValues = { ...form.stickyValues };
          next.lastRowValues = { ...form.lastRowValues };
          next.linkDisplayMap = { ...form.linkDisplayMap };
          next.values = [...saveValues];
          next.baselineValues = [...form.baselineValues];
          syncBaseline(next);
          setForm(next);
          if (focused()) {
            if (buffer.way) savedNewEntry(profile, table, next.id);
            ws.rememberRecord(profile, table, next.id, undefined, deriveRecordLabel(next, res));
          }
        }
      }
      announceRecordWrite();
      clearDraft();
      await loadRecord(savedRecordId || undefined, true, { afterWrite: true });
      setEditing(false);
      setSaveConfirmation("saved");
      toast.success(tr("gui-saved"));
      if (origin) return backToOrigin(origin);
      return true;
    } catch (e: any) {
      const details = parseRecordCommandError(e);
      if (details?.kind === "row-stale") {
        ws.updateRecordBuffer(buffer.key, { saveError: tr("record-changed-after-load") });
        await openConflictReview(tr("record-changed-after-load"));
        return;
      }
      const msg = e instanceof Error && e.message.startsWith("pricing-") ? tr(e.message) : translateError(e);
      showSaveError(msg);
    } finally {
      ws.updateRecordBuffer(buffer.key, { saving: false });
    }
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
      const response: any = await recordsApi.getFilteredRecord(metadataProfile, table, filter.query, filter.fields, offset);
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
        id: target, rowRevision: readRowRevision(data.row_revision ?? data.rowRevision ?? row?.row_revision),
        currentPosition: bounds.current, totalCount: bounds.total,
        activeFilter: { freeQuery: filter.query, lockedValues: { ...(filter.lockedValues ?? {}) } },
        createOperation: undefined,
        duplicateSource: undefined,
      };
      // The same row keeps its counts on screen until they are counted again.
      if (!viewingSavedVersion && form.id === target) next.childReferenceFields.forEach((index) => { next.values[index] = form.values[index]; });
      next.resolvedLinks = recordResolvedLinks(response);
      next.lookupsSuspended = recordLookupsSuspended(response);
      next.hydratedLinkData = {};
      initializeValueOverrides(next, tableScriptsRef.current, response);
      syncBaseline(next);
      markChildCounts(next);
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
      const filteredLabel = deriveRecordLabel(next, response);
      if (focused()) {
        ws.rememberRecord(profile, table, target, undefined, filteredLabel);
        if (!silent) navigationHistoryStore.getState().push({ profile, table, recordId: target, label: filteredLabel });
      }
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
            rowRevision: readRowRevision(data.row_revision ?? data.rowRevision ?? row?.row_revision),
            totalCount: lastBounds.total,
            currentPosition: lastBounds.current,
            createOperation: undefined,
            duplicateSource: undefined,
          };
          next.resolvedLinks = recordResolvedLinks(last);
          next.lookupsSuspended = recordLookupsSuspended(last);
          next.hydratedLinkData = {};
          initializeValueOverrides(next, tableScriptsRef.current, last);
          syncBaseline(next);
          markChildCounts(next);
          await hydrateLinks(next);
          recomputeUnsavedChanges(next);
          currencyGeneration.current += 1;
          seenCurrencySources.current = rowCurrencySources(next, currencySources);
          setCurrencyNotice(null);
          setForm(next);
          setViewingSavedVersion(false);
          setCommittedRowLedger(last, next.id, next.rowRevision);
          const lastLabel = deriveRecordLabel(next, last);
          if (focused()) {
            ws.rememberRecord(profile, table, next.id, undefined, lastLabel);
            navigationHistoryStore.getState().push({ profile, table, recordId: next.id, label: lastLabel });
          }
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
        rowRevision: readRowRevision(data.row_revision ?? data.rowRevision),
        totalCount: bounds.total,
        currentPosition: bounds.current,
        createOperation: undefined,
        duplicateSource: undefined,
      };
      next.resolvedLinks = recordResolvedLinks(r);
      next.lookupsSuspended = recordLookupsSuspended(r);
      next.hydratedLinkData = {};
      initializeValueOverrides(next, tableScriptsRef.current, r);
      syncBaseline(next);
      markChildCounts(next, form);
      await hydrateLinks(next);
      if (loadGeneration !== loadGenerationRef.current) return;
      recomputeUnsavedChanges(next);
      currencyGeneration.current += 1;
      seenCurrencySources.current = rowCurrencySources(next, currencySources);
      setCurrencyNotice(null);
      setForm(next);
      setViewingSavedVersion(false);
      setCommittedRowLedger(r, next.id, next.rowRevision);
      const nextLabel = deriveRecordLabel(next, r);
      if (focused()) {
        ws.rememberRecord(profile, table, next.id, undefined, nextLabel);
        navigationHistoryStore.getState().push({ profile, table, recordId: next.id, label: nextLabel });
      }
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

  async function reviewDelete() {
    if (!recordId || busy || editing || dirty || mutationGuard || !recordAccess.canDelete) return;
    const generation = loadGenerationRef.current;
    setBusy(true);
    try {
      const data = await deletionBlockers(profile, table, recordId);
      if (!focused() || generation !== loadGenerationRef.current || recordId !== formRef.current?.id || ownedElsewhere(recordId)) return;
      if (data.restricted || data.groups.length) setBlockers({ id: recordId, data });
      else setConfirmDelete(true);
    } catch (cause) { setError(translateError(cause)); }
    finally { setBusy(false); }
  }

  async function handleDelete() {
    if (!recordId) return;
    setConfirmDelete(false);
    if (!focused() || ownedElsewhere(recordId)) return;
    if (!recordAccess.canDelete) { setError(tr("record-permission-delete-required")); return; }
    if (form?.hasUnsavedChanges) {
      setError(tr("msg-unsaved-changes-save-or-discard-before-deleting-this-re"));
      return;
    }
    if (mutationGuard) { setError(mutationGuard); return; }
    setActionBusy(true);
    try {
      await recordsApi.deleteRecord(profile, table, recordId, form?.rowRevision ?? "0");
      announceRecordWrite();
      await loadRecord();
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setActionBusy(false);
    }
  }

  function openExactRecordNow(target: ExactRecordTarget) {
    if (!ws.openExactRecord(target.profile, target.table, target.id, target.version)) setError(tr("msg-cannot-open-the-selected-record"));
  }

  function openRecordDocument() {
    const id = viewMode === "grid" ? gridSelectedId : recordId;
    void leaveRecord(recordDocumentRoute(profile, table, id, viewingSavedVersion ? savedVersion : null));
  }

  async function leaveRecord(path: string | number | (() => void)) {
    if (!await confirmDiscardUnsavedChanges()) return;
    if (typeof path === "function") return path();
    if (typeof path === "number") nav(path); else nav(path);
  }

  function backToOrigin({ path }: RecordOrigin) {
    ws.updateRecordBuffer(buffer.key, { origin: undefined });
    if (focused()) nav(path, { replace: true });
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

  async function handleDuplicate() {
    let current = formRef.current;
    if (!isActive || !current?.id || viewingSavedVersion || busy || editing || dirty) return;
    if (duplicateLoadRef.current === loadGenerationRef.current) return;
    if (typeof lifecycle?.row?.dynamic !== "boolean" || current.id !== actionId) {
      setError(lifecycle?.error || tr("msg-working"));
      return;
    }
    if (!recordAccess.canInsert) { setError(tr("record-permission-insert-required")); return; }
    if (buffer.kept.some((kept) => kept.row.kind === "new")) {
      setError(tr("record-duplicate-new-draft"));
      return;
    }
    const needsLast = Object.values(duplicateCarryFields(current)).some((mapping) => mapping.rule === "increment");
    const generation = needsLast ? ++loadGenerationRef.current : loadGenerationRef.current;
    let next: FormStateShape;
    try {
      let lastRow: Record<string, string> = {};
      if (needsLast) {
        duplicateLoadRef.current = generation;
        setBusy(true);
        setError("");
        const last = await recordsApi.getLastRecord(profile, table, navigationMode);
        // Link names and child counts can arrive meanwhile. They replace the form of the same record.
        const latest = formRef.current;
        if (generation !== loadGenerationRef.current || editingRef.current || !latest || latest.hasUnsavedChanges
          || latest.id !== current.id || latest.rowRevision !== current.rowRevision) return;
        current = latest;
        const row = last?.row ?? last?.data ?? last;
        lastRow = row?.data ?? row ?? {};
      }
      next = duplicateRecordForm(current, lifecycle.row.dynamic, lastRow);
    } catch (e) {
      if (generation === loadGenerationRef.current && formRef.current?.id === current.id) setError(translateError(e));
      return;
    } finally {
      if (duplicateLoadRef.current === generation) {
        duplicateLoadRef.current = null;
        if (generation === loadGenerationRef.current) setBusy(false);
      }
    }
    setSaveConfirmation(null);
    pricing.reset();
    setPricingLinks({ key: "", values: {} });
    clearCommittedRowLedger();
    currencyGeneration.current += 1;
    seenCurrencySources.current = rowCurrencySources(next, currencySources);
    setCurrencyNotice(null);
    setForm(next);
    setViewingSavedVersion(false);
    setSavedVersion(null);
    const firstEditable = firstEditableField(
      next.fields.map((field, index) => ({ computed: field.isComputed, filterLocked: isFilterLockedField(next, index) })),
    ) ?? 0;
    forgetVisitedFields();
    setActive(firstEditable);
    pendingFieldEditorRef.current = firstEditable;
    setEditing(true);
    if (pendingLinkHydrations(next).length) hydrateFormLinksAsync(next);
    toast.info(tr("record-duplicated-notice"));
  }

  function handleApplyQrValues(valuesByColumn: Record<string, string>): boolean {
    const current = formRef.current;
    if (!current || viewingSavedVersion || busy) return false;
    if (!recordAccess.canInsert) { setError(tr("record-permission-insert-required")); return false; }
    const fillingCurrentNewDraft = editing && !current.id;
    if (!fillingCurrentNewDraft && current.hasUnsavedChanges && !keepDraft(current)) {
      setError(tr("msg-unsaved-changes-save-or-discard-first"));
      return false;
    }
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
    if (!fillingCurrentNewDraft) {
      setSaveConfirmation(null);
      pricing.reset();
      setPricingLinks({ key: "", values: {} });
      beginNewRow(next);
    }
    for (const [columnName, rawValue] of Object.entries(valuesByColumn)) {
      const idx = next.fields.findIndex((field) => field.dataKey === columnName);
      if (idx < 0 || next.fields[idx].isComputed || isFilterLockedField(next, idx)) continue;
      next.values[idx] = rawValue;
      markManualValue(next, idx);
      clearDependentScriptFields(next, idx, tableScriptsRef.current);
    }
    recomputeUnsavedChanges(next);
    if (!fillingCurrentNewDraft) {
      clearCommittedRowLedger();
      currencyGeneration.current += 1;
      setCurrencyNotice(null);
      setViewingSavedVersion(false);
      setSavedVersion(null);
      const firstEditable = firstEditableField(
        next.fields.map((field, index) => ({ computed: field.isComputed, filterLocked: isFilterLockedField(next, index) })),
      ) ?? 0;
      forgetVisitedFields();
      setActive(firstEditable);
      pendingFieldEditorRef.current = firstEditable;
      setEditing(true);
    }
    seenCurrencySources.current = rowCurrencySources(next, currencySources);
    setForm(next);
    toast.success(tr("qr-scan-applied-toast"));
    return true;
  }

  function enterEditAtField(index: number) {
    const current = formRef.current;
    if (!current || viewingSavedVersion || busy || editing) return;
    enterEditMode({ field: index, cursor: (current.values[index] ?? "").length });
  }

  function selectRowFromRail(id: string) {
    if (!focused() || !id || busy) return;
    const current = formRef.current;
    if (current?.id === id && !viewingSavedVersion) return;
    if (!keepDraftBeforeLeaving()) return;
    navigationHistoryStore.getState().push({ profile, table, recordId: id });
    void loadRecord(id);
  }

  const followLink = useInvoiceLink(session, buffer, isActive);
  function handleGoToDefinition(view: FieldView) {
    if (!form) return;
    const field = form.fields[view.index];
    if (field && isCompanyTable(field.linkTargetTable) && (!form.values[view.index] || form.companyQueries?.[field.dataKey])) {
      ws.openRecordBuffer(profile, COMPANY_DIRECTORY_TABLE, true);
      return;
    }
    if (field?.childReference && form.id) {
      const child = field.childReference;
      if (viewingSavedVersion) {
        if (form.values[view.index]) savedChildrenRef.current?.showGroup(child);
        else setStatusHint(tr("record-history-children-unavailable"));
        return;
      }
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
      void followLink(t, target.recordId, () => requestExactRecord(p, t, target.recordId));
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
    rowRevision={form?.rowRevision ?? "0"}
    refreshKey={accountingRefresh + recordDataRevision}
    disabled={busy || editing || dirty || gridDirty || viewingSavedVersion || editedElsewhere}
    onBusyChange={(saving) => { setBusy(saving); ws.updateRecordBuffer(buffer.key, { saving }); }}
    onReload={async (id) => { announceRecordWrite(); if (!formRef.current?.hasUnsavedChanges && !gridDirty) { if (viewMode === "grid" && focused()) chooseView("form", false); await loadRecord(id ?? (formRef.current?.id || undefined)); } }}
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
    void requestCloseRecordTab(buffer.key);
  }

  const commands = buildRecordCommands({
    viewMode,
    gridDirty,
    dirty,
    userDirty,
    filterDirty,
    editing,
    busy,
    isPhone,
    viewingSavedVersion,
    conflictReady,
    recordId,
    form,
    filterEntry,
    recordFilter,
    recordAccess,
    editedElsewhere,
    previousRecordDisabled,
    nextRecordDisabled,
    hasSidePanel: true,
    panelOpen,
    activeField: fieldViews[active],
    refreshIcon: <RefreshIcon busy={busy} />,
    newIcon: <Plus className="size-4" />,
    actions: {
      onFind,
      onFindTables,
      onPrint: openRecordDocument,
      onNextTab: () => ws.switchRecordBuffer(true),
      onPreviousTab: () => ws.switchRecordBuffer(false),
      onCloseTab: closeCurrentTab,
      onSwitchToForm: () => void setRecordView("form"),
      onSwitchToGrid: () => void setRecordView("grid"),
      onSubmitFilter: submitFilterEntry,
      onCancelFilter: cancelFilterEntry,
      onMoveFilter: moveFilterEditor,
      onEdit: enterEditMode,
      onRefresh: refreshRecord,
      onDone: leaveEditMode,
      onSave: () => { setConflictReady(false); void handleSave(); },
      onSaveNext: () => void saveAndNext(),
      onDiscard: () => void discardInline(),
      onDiscardPrevious: () => void discardInline(true),
      onNew: startNewRecord,
      onToggleFilter: toggleRecordFilter,
      onGoToDefinition: handleGoToDefinition,
      onPrevious: () => moveKeepingDraft(-1),
      onNext: () => moveKeepingDraft(1),
      onFirst: () => void jumpToEdge("first"),
      onLast: () => void jumpToEdge("last"),
      onMoveField: moveFieldEditor,
      onTogglePanel: togglePanel,
      onDelete: () => void reviewDelete(),
    },
  });
  function runCommand(id: string) {
    if (!focused()) return;
    const command = commands.find((candidate) => candidate.id === id);
    if (!command) { setStatusHint(tr("msg-command-not-available-here")); return; }
    if (command.blocked) { setStatusHint(command.blocked); return; }
    setStatusHint("");
    setError("");
    command.run();
  }

  function runCommandLine(action: CommandLineAction) {
    if (!focused()) return;
    switch (action.kind) {
      case "save": runCommand("save"); return;
      case "save_and_next_entry": runCommand("saveNext"); return;
      case "revert": runCommand("discard"); return;
      case "revert_and_previous_entry": runCommand("discardPrevious"); return;
      case "delete_entry": runCommand("delete"); return;
      case "print": openRecordDocument(); return;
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
          navigationHistoryStore.getState().push({ profile, table, recordId: action.id });
          void loadRecord(action.id);
        }
        return;
    }
  }
  runCommandRef.current = runCommand;
  androidBackRef.current = () => {
    if (mapOpen) { setMapRequest(null); return true; }
    if (barConfirmRef.current) { barConfirmRef.current.onKeep(); return true; }
    if (tableHasLedger && ledgerFullscreen) { setLedgerFullscreen(false); return true; }
    if (isPhone && panelOpen && (sidePanelRef.current?.childElementCount ?? 0) > 0) { setPanelOpen(false); return true; }
    if (filterEntry) { cancelFilterEntry(); return true; }
    if (editing && viewMode !== "grid") { runCommand("done"); return true; }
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

  const recordTitle = (text: string) => <RecordTitle text={text} isPhone={isPhone} tabSwitcher={tabSwitcher} />;
  function setActionBusy(saving: boolean) {
    setBusy(saving);
    ws.updateRecordBuffer(buffer.key, { saving });
  }
  async function reloadAfterAction(id?: string) {
    announceRecordWrite();
    await loadRecord(id, true, { afterWrite: true });
  }
  const lifecycleMenu = !viewingSavedVersion && !filterEntry && <RecordLifecycle
    key={JSON.stringify([profile, table, actionId])} profile={profile} table={table} id={actionId}
    status={lifecycle?.row} statusError={lifecycle?.error}
    onCopiedFields={openCopies}
    canCorrect={viewMode !== "grid" && !!form?.quantityLedgerFields.size && recordAccess.canUpdate}
    canUpdate={permissions.canUpdate && !editedElsewhere} disabled={busy || dirty || gridDirty || (!!recordId && editing)}
    onBusy={setActionBusy}
    onOpen={id => { ws.openExactRecord(profile, table, id); }}
    onChange={reloadAfterAction}
  />;
  const timeline = !!recordId && !filterEntry && viewMode !== "grid" && <RowTimeline
    profile={profile} table={table} recordId={recordId}
    initialVersion={viewingSavedVersion && savedVersion ? String(savedVersion) : undefined}
    disabled={busy || dirty || gridDirty || editing}
    canRestore={!viewingSavedVersion && !!lifecycle?.row?.dynamic && recordAccess.canUpdate}
    onRestored={id => { announceRecordWrite(); void loadRecord(id, true, { afterWrite: true }); }}
  />;
  const documentsButton = (!viewingSavedVersion || table === "doc_runs") && enabledModules.some((id) => id === "documents_text" || id === "documents_typst") && (
    <Button
      type="button" variant="ghost" size={isPhone ? "icon" : "sm"}
      className={isPhone ? "size-10 shrink-0" : "h-7"}
      title={tr("nav-documents")} aria-label={tr("nav-documents")}
      disabled={busy || (viewMode === "grid" ? !gridSelectedId || gridDirty : !recordId || dirty)}
      onClick={openRecordDocument}
    >
      <Files />
      {!isPhone && tr("nav-documents")}
    </Button>
  );

  const mapGrid = viewMode === "grid";
  const mapForm = mapGrid ? gridDraft : form;
  // Dialog focus ends a cell edit. Until then, even an existing draft lacks the latest keystrokes.
  const editingCell = mapGrid && !!gridSelection.editing;
  const mapDisabled = busy || !!buffer.saving || (mapGrid ? !!gridSelection.loading || (!gridSelectedId && !gridSelection.hasDraft) : !mapForm);
  const openMap = (field?: string, returnTo?: HTMLElement) => {
    if (!focused() || !mapAvailable || mapDisabled || filterEntry) return;
    const grid = mapGrid ? gridCursor.current ?? undefined : undefined;
    if (mapGrid && (!grid || grid.id !== gridSelectedId)) return;
    const activeElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const editor = editing && activeElement && recordFieldsRef.current?.contains(activeElement) ? activeElement : null;
    mapMemory.current = { values: true, formulas: field ? true : mapMemory.current.formulas ?? false };
    setMapRequest({
      field: field ?? (grid ? grid.field : splitField),
      grid,
      returnTo: editor ?? returnTo ?? activeElement,
    });
  };
  const mapNavbarButton = mapAvailable && !filterEntry && <RecordMapNavbarButton disabled={mapDisabled} />;
  const canNavigateMap = !mapGrid && !editing && !dirty && !!form?.id && !viewingSavedVersion && !busy;
  const recordMap = mapOpen && mapRequest && (
    <Suspense fallback={<LoadingStatus className="p-6" label={tr("app-loading")} />}>
      <RecordMap
        key={JSON.stringify([auth.serverId, auth.userId, metadataProfile, table, ownerProfile])}
        profile={ownerProfile} metadataProfile={metadataProfile} table={table} memory={mapMemory.current}
        id={mapGrid ? gridSelectedId : recordId} version={mapGrid ? undefined : savedVersion ?? undefined}
        form={editingCell ? null : mapForm} gridDirty={editingCell}
        focus={mapRequest.field} revision={recordDataRevision} schemaRevision={schemaRevision}
        onPrevious={canNavigateMap && !previousRecordDisabled ? () => moveKeepingDraft(-1) : undefined}
        onNext={canNavigateMap && !nextRecordDisabled && form && form.currentPosition < form.totalCount ? () => moveKeepingDraft(1) : undefined}
        onClose={() => setMapRequest(null)} returnTo={mapRequest.returnTo}
      />
    </Suspense>
  );

  if (viewMode === "grid") {
    // The grid starts from the metadata the form already has, when both read the same profile.
    const cached = metadataRef.current;
    const gridMetadata: RecordGridMetadata | undefined = cached?.key === JSON.stringify([profile, metadataProfile, table]) && metadataProfile === profile
      ? { profile, table, schemaRevision: lastSeenSchemaRevisionRef.current, structure: cached.structure, details: cached.details, scripts: cached.scripts, rawValidations: cached.rawValidations, columnInfo: cached.columnInfo, interactions: cached.interactions, moneyCurrencies: cached.moneyCurrencies }
      : undefined;
    const checkingGridAccess = busy || (accountingTable?.kind === "posting" && accountingPeriodState === null);
    return (
      <OpenRecordMap.Provider value={openMap}>
      {mapNavbarButton}
      {recordMap}
      <div className="record-shell" data-mode={gridDirty ? "unsaved" : "read"} data-grid="">
        <div className="record-topline border-b bg-card">
          {recordTitle(table)}
          {carrySettings}
          {isPhone ? (
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {lifecycleMenu}
              {documentsButton}
              <Button type="button" variant="outline" size="sm" className="h-10 shrink-0" onClick={() => runCommand("view")}>
                <FileText className="size-4" />
                {tr("record-view-form")}
              </Button>
              <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0" aria-label={tr("record-command-find")} title={tr("record-command-find")} onClick={() => runCommand("find")}>
                <Search className="size-4" />
              </Button>
            </div>
          ) : (
            <div className="ml-auto flex shrink-0 items-center gap-1.5">
              {lifecycleMenu}
              {documentsButton}
              <Button type="button" variant="ghost" size="sm" className="h-7" onClick={() => runCommand("find")}>
                <Search className="size-3.5" />
                {tr("record-command-find")}
              </Button>
              <RecordViewSwitcher viewMode={viewMode} disabled={busy} onSelectView={(next) => void setRecordView(next)} />
            </div>
          )}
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
            isActive={isActive && !mapOpen}
            isVisible={isVisible}
            onSelectedRecordChange={setGridSelection}
            mapCursor={gridCursor}
            onMapCursorChange={mapOpen ? updateMapCursor : undefined}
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
      </OpenRecordMap.Provider>
    );
  }

  if (!form) {
    return (
      <div className="record-shell" data-mode="read" data-grid="">
        {isPhone && tabSwitcher && <div className="record-topline">{recordTitle(table)}</div>}
        <div className="record-grid-pane space-y-4 p-4">
          {lifecycleMenu}
          {accountingTools}
          {carrySettings}
          {showLoadingPlaceholder && (
            <div className="text-sm text-muted-foreground">{busy ? tr("msg-loading-form") : tr("msg-no-record-loaded")}</div>
          )}
          {error && (
            <ErrorAlert descriptionClassName="whitespace-pre-wrap break-words text-xs">{error}</ErrorAlert>
          )}
          {missingRow && (
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void loadRecord()}>
              {tr("record-tab-open-table")}
            </Button>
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
  const barMode = confirmDelete ? "confirm" : (filterEntry ? filterEditing : editing) ? "edit" : dirty ? "unsaved" : "read";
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
    : editedElsewhere ? ""
    : (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert) ? (form.id ? tr("record-permission-update-required") : tr("record-permission-insert-required"))
    : !form.id ? (form.totalCount === 0 ? tr("record-no-rows") : tr("record-new-row-hint"))
    : "";
  const barTone = barError ? "error" : statusHint || (conflictReady && !viewingSavedVersion) ? "warning" : saveConfirmation ? "good" : "plain";
  const barBadge = barMode === "edit" ? tr("record-badge-edit") : barMode === "unsaved" ? tr("record-badge-unsaved") : viewingSavedVersion ? tr("record-badge-saved-version") : tr("record-badge-read");
  const barConfirm = isActive && confirmDelete && !viewingSavedVersion ? {
    text: `${tr("msg-delete-record")}${recordId} ${tr("msg-permanently")} ${tr("gui-this-cannot-be-undone")}`,
    yesLabel: tr("td-tab-delete"),
    keepLabel: tr("gui-keep"),
    onYes: () => void handleDelete(),
    onKeep: () => setConfirmDelete(false),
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
  const summaryFor = (field: FieldView) => {
    const override = form.valueOverrides?.[field.def.dataKey];
    const linkColumn = field.def.isLink ? field.def.dataKey : field.def.linkedValue?.linkColumn;
    return fieldSummaryInfo(field.def, {
      override: hasManualValue(override) ? override : null,
      resolvedLink: field.def.isLink ? form.resolvedLinks?.[field.def.dataKey] : null,
      hasNewerLink: !!linkColumn && staleLinkColumns.has(linkColumn),
      filterLocked: field.filterLocked,
    });
  };
  const canResetOverride = (f: FieldView) => hasManualValue(form.valueOverrides?.[f.def.dataKey])
    && !viewingSavedVersion && (form.id ? recordAccess.canUpdate : recordAccess.canInsert) && !f.filterLocked;
  const resetFieldOverride = (index: number) => {
    if (!focused() || busy || ownedElsewhere(recordId)) return;
    const column = form.fields[index].dataKey;
    if (pendingPricingLinks[column]) {
      setPricingLinks(before => ({ ...before, values: Object.fromEntries(Object.entries(before.values).filter(([key]) => key !== column)) }));
    }
    setForm((current) => {
      if (!current) return current;
      const next = { ...current, values: [...current.values] };
      resetValueOverride(next, index);
      if (next.values[index] !== current.values[index]) clearDependentScriptFields(next, index, tableScriptsRef.current);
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
  const rawUiHelper = recordFormatting.uiHelper(form.tableName)
    ?? metadataRef.current?.details?.tables?.find((item: any) => item?.name === form.tableName)?.ui_helper;
  const dataMenu = dataMenuLayout(rawUiHelper, menuPreference, (next) => setDataMenu(menuKey, next));
  const accountingPeriodSummary: AccountingPeriodSummary | null = accountingPeriod ? {
    id: accountingPeriod.id,
    start: accountingPeriod.period_start,
    end: accountingPeriod.period_end,
    status: accountingPeriod.status === PERIOD_OPEN ? "open" : "closed",
  } : null;
  const touch = coarsePointer();
  if (fieldEditing === null) multilineEditorRef.current = null;
  const multilineEditor = (f: FieldView) => {
    const current = multilineEditorRef.current;
    if (current?.index === f.index) return current.multiline;
    const multiline = isPhone && isMultilineField(f.def, f.value);
    multilineEditorRef.current = { index: f.index, multiline };
    return multiline;
  };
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
    tr("record-inspector-tab-documents"),
    tr("record-inspector-tab-history"),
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

  const desktopForm = !isPhone && !filterEntry;
  const displayedFields = fieldViews.filter((field) => !hiddenPhoneExtension(form.fields, form.values, field.index, active, semanticKindFor));
  const fieldPosition = displayedFields.findIndex((field) => field.index === active) + 1;

  function openInspector(tab: "ledger" | "documents") {
    inspectorRef.current?.selectTab(tab);
    setPanelOpen(true);
  }

  const origin = filterEntry || viewingSavedVersion ? undefined : originOf(form, buffer.origin);
  const originBar = origin && <OriginBar origin={origin} />;
  const deliveryNotice = !filterEntry && lifecycle?.row && <DeliveryNotice status={lifecycle.row} />;
  const topBar = (
    <RecordTopBar
      onReviewCompanies={onReviewCompanies}
      profile={profile}
      table={table}
      titleText={titleText}
      recordLabel={currentRecordLabel}
      savedVersion={savedVersion}
      desktopTools={isActive ? tabSwitcher?.desktopTools ?? null : null}
      commands={commands}
      onOpenCommands={() => setCommandsOpen(true)}
      onOpenDataMenu={() => setDataMenuOpen(true)}
      onOpenDocuments={() => openInspector("documents")}
      onPreviewLedger={tableHasLedger ? () => openInspector("ledger") : undefined}
      isPhone={isPhone}
      viewMode={viewMode}
      tabSwitcher={tabSwitcher}
      carrySettings={carrySettings}
      documentsButton={<>{lifecycleMenu}{timeline}{documentsButton}</>}
      reportReturn={reportReturn}
      accountingContext={accountingContext}
      accountingPeriodId={accountingPeriod?.id}
      filterEntryActive={Boolean(filterEntry)}
      busy={busy}
      editing={editing}
      dirty={dirty}
      viewingSavedVersion={viewingSavedVersion}
      conflictReady={conflictReady}
      recordAccess={recordAccess}
      panelOpen={panelOpen}
      filterDirty={filterDirty}
      recordFilter={viewingSavedVersion ? null : recordFilter}
      form={form}
      fieldViews={fieldViews}
      activeField={activeField}
      fieldValuesByKey={fieldValuesByKey}
      fieldLinkDisplayByKey={fieldLinkDisplayByKey}
      modifiedFieldKeys={modifiedFieldKeys}
      newerLinksByColumn={newerLinksByColumn}
      canResetOverride={canResetOverride}
      onResetOverride={resetFieldOverride}
      onSelectField={selectFieldAt}
      onLeaveRecord={(path) => { void leaveRecord(path); }}
      onRunCommand={runCommand}
      onSelectView={(next) => { void setRecordView(next); }}
      onTogglePanel={togglePanel}
      onDuplicate={handleDuplicate}
      onScanQr={qrInputConfig.enabled && recordAccess.canInsert ? () => setQrDialogOpen(true) : undefined}
      onOpenDataEntrySettings={() => { void leaveRecord(`/table-settings/data-entry?${new URLSearchParams({ profile, table })}`); }}
      onClearFilterEntry={clearFilterEntry}
      onCancelFilterEntry={cancelFilterEntry}
      onClearRecordFilter={clearRecordFilter}
    />
  );
  const fieldDetails = (
    <RecordFieldDetails
      isActive={isActive}
      isPhone={isPhone}
      busy={busy}
      form={form}
      fieldViews={fieldViews}
      active={active}
      fieldInfo={fieldInfo}
      showActiveDiagnostic={visitedFields.has(active)}
      newerLinksByColumn={newerLinksByColumn}
      fieldValuesByKey={fieldValuesByKey}
      fieldLinkDisplayByKey={fieldLinkDisplayByKey}
      modifiedFieldKeys={modifiedFieldKeys}
      pricing={pricing}
      summaryFor={summaryFor}
      canResetOverride={canResetOverride}
      onResetOverride={resetFieldOverride}
      onSetFieldInfo={setFieldInfo}
      onSelectFieldByKey={selectFieldByKey}
      dataMenu={desktopForm ? dataMenu : undefined}
      targetFormatter={targetFormatter}
      accountingPeriod={accountingPeriodSummary}
      accountingDateColumn={accountingTable?.accountingDateColumn}
    />
  );

  const rowsPanel = isActive && !isPhone ? tabSwitcher?.rowsPanel : undefined;
  const wide = (filterEntry ? filterEntry.length : fieldViews.length) > 24;
  return (
    <OpenRecordMap.Provider value={openMap}>
    {mapNavbarButton}
    {recordMap}
    <div
      className="record-shell"
      data-mode={barMode}
      data-desktop-form={desktopForm || undefined}
      data-side={panelOpen || undefined}
      data-rail={rowsPanel?.position === "docked" || undefined}
      data-wide={wide || undefined}
    >
      {!desktopForm && topBar}
      {!desktopForm && deliveryNotice}
      {!desktopForm && originBar}
      {duplicateReview.dialog}
      {isActive && blockers && blockers.id === recordId && !viewingSavedVersion &&
        <DeletionReview profile={profile} table={table} id={recordId} initial={blockers.data}
          onClose={() => setBlockers(undefined)} onOpen={(child, id) => { ws.openExactRecord(profile, child, id); }} />}
      {form.id && form.lookupsSuspended && !viewingSavedVersion && !filterEntry && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-4 py-1 text-sm">
          <span>{tr("record-lookup-paused")}</span>
        </div>
      )}
      {isActive && tableHasLedger && ledgerFullscreen && (
        <button
          type="button"
          className="fixed inset-0 z-50"
          aria-label={tr("record-ledger-exit-fullscreen")}
          onClick={() => setLedgerFullscreen(false)}
        />
      )}

      <div className="record-body" data-ledger-fullscreen={(isActive && ledgerFullscreen) || undefined}>
        {rowsPanel && (
          <RecordRowRail
            panel={rowsPanel}
            memory={rowListMemory}
            bufferKey={buffer.key}
            profile={profile}
            searchProfile={metadataProfile}
            table={table}
            currentRecordId={recordId}
            currentDirty={userDirty}
            kept={buffer.kept}
            recordFilter={recordFilter}
            recordDataRevision={recordDataRevision}
            disabled={busy}
            onSelectRow={selectRowFromRail}
          />
        )}
        <section className="record-fields-pane">
          {desktopForm && topBar}
          {desktopForm && deliveryNotice}
          {desktopForm && originBar}
          {owner && !filterEntry && <EditingElsewhere owner={owner} id={recordId} />}
          {reviews.some(review => review.states.has(actionId)) && <div className="flex shrink-0 flex-wrap gap-2 border-b px-4 py-2">
            <ReviewButtons reviews={reviews} source={actionId} disabled={busy || editedElsewhere} onOpen={nav} onLeave={leaveRecord} />
          </div>}
          {isActive && actionId && !filterEntry && form.id === actionId && form.rowRevision !== "0" &&
            <RecordButtons profile={profile} table={table} id={actionId} revision={form.rowRevision} epoch={recordDataRevision}
              disabled={busy || dirty || editing || !!mutationGuard || !!conflictState || !lifecycle?.row || !!buffer.request
                || schemaRevision !== lastSeenSchemaRevisionRef.current}
              onBusy={setActionBusy} onDone={async current => {
                if (!session?.isCurrent()) return;
                if (current) await reloadAfterAction(actionId);
                else ws.bumpRecordDataRevision();
              }} />}
          {dirty && (form.id || form.duplicateSource) && !filterEntry && !viewingSavedVersion &&
            <ModeChanges changes={pendingValueModes(form.fields, form.valueOverrides ?? {})} />}
          <RecordFieldsScroll>
            {filterEntry ? (
              <RecordFilterFields
                profile={profile}
                fields={form.fields}
                filterEntry={filterEntry}
                filterActive={filterActive}
                filterEditing={filterEditing}
                isPhone={isPhone}
                touch={touch}
                busy={busy}
                activeLabelRef={activeLabelRef}
                onSetFilterActive={setFilterActive}
                onSetFilterEditing={setFilterEditing}
                onUpdateSlot={updateFilterSlot}
              />
            ) : (
              <RecordFormFields
                tabActive={isActive}
                editedElsewhere={editedElsewhere}
                profile={profile}
                bufferKey={buffer.key}
                authServerId={auth.serverId}
                authUserId={auth.userId}
                isPhone={isPhone}
                touch={touch}
                coarsePointer={coarsePointer}
                busy={busy}
                editing={editing}
                viewingSavedVersion={viewingSavedVersion}
                recordAccess={recordAccess}
                form={form}
                fieldViews={displayedFields}
                wide={wide}
                fieldValidations={fieldValidations}
                visitedFields={visitedFields}
                active={active}
                fieldEditing={fieldEditing}
                staleLinkColumns={staleLinkColumns}
                selection={selection}
                cursor={cursor}
                firstSelectedField={firstSelectedField}
                lastSelectedField={lastSelectedField}
                firstSelectedCursor={firstSelectedCursor}
                lastSelectedCursor={lastSelectedCursor}
                pricingCatalog={pricingCatalog}
                recordFieldsRef={recordFieldsRef}
                activeLabelRef={activeLabelRef}
                openedByTapRef={openedByTapRef}
                multilineEditor={multilineEditor}
                canResetOverride={canResetOverride}
                onResetOverride={resetFieldOverride}
                onSetActive={setActive}
                onSetStatusHint={setStatusHint}
                onOpenFieldInfo={openFieldInfo}
                onBeginFieldEdit={beginFieldEdit}
                onFinishFieldEdit={finishFieldEdit}
                onEditFieldByTouch={editFieldByTouch}
                onSetBooleanFieldDirectly={setBooleanFieldDirectly}
                onPostOption={requestPostOption}
                onFieldChoiceKeyDown={fieldChoiceKeyDown}
                onUpdateField={updateField}
                onFillTodayWord={fillTodayWord}
                onUpdateCompanyQuery={(dataKey, query) => {
                  if (busy || mutationGuard || ownedElsewhere(recordId)) return;
                  updateField(dataKey, "");
                  setForm((current) => {
                    if (!current) return current;
                    const companyQueries = { ...current.companyQueries };
                    if (query) companyQueries[dataKey] = query;
                    else delete companyQueries[dataKey];
                    const next = { ...current, companyQueries };
                    recomputeUnsavedChanges(next);
                    return next;
                  });
                }}
                onUpdateLinkField={updateLinkField}
                onOpenCompanyCreate={() => ws.openRecordBuffer(profile, COMPANY_DIRECTORY_TABLE, true)}
                onOpenLinkPicker={(dataKey, targetTable, query) => {
                  setLinkPickerField(dataKey);
                  setLinkPickerTarget(targetTable);
                  setLinkPickerQuery(query ?? "");
                  setLinkPickerOpen(true);
                }}
                onGoToDefinition={handleGoToDefinition}
                onEnterEditAtField={enterEditAtField}
              />
            )}
            {viewingSavedVersion && (
              <SavedChildren
                key={JSON.stringify([profile, table, form.id, savedVersion])}
                ref={savedChildrenRef}
                profile={profile}
                groups={ownedChildren}
              />
            )}
          </RecordFieldsScroll>
          {!desktopForm && fieldDetails}
        </section>

        <RecordInspectorPanel
          profile={profile}
          table={table}
          form={form}
          fieldViews={fieldViews}
          panelOpen={panelOpen}
          ref={inspectorRef}
          isPhone={isPhone}
          sidePanelRef={sidePanelRef}
          sidePanelSections={sidePanelSections}
          accountingTools={accountingTools}
          accountingContext={accountingContext}
          accountingTable={accountingTable}
          busy={busy || editedElsewhere}
          editing={editing}
          dirty={dirty}
          gridDirty={gridDirty}
          viewingSavedVersion={viewingSavedVersion}
          mutationGuard={mutationGuard}
          recordAccess={recordAccess}
          recordDataRevision={recordDataRevision}
          tableHasLedger={tableHasLedger}
          pricing={pricing}
          pricingRow={pricingRow}
          pricingBaseline={pricingBaseline}
          ledgerFullscreen={isActive && ledgerFullscreen}
          ledgerSearch={ledgerSearch}
          normalizedLedgerSearch={normalizedLedgerSearch}
          journalLoading={journalLoading}
          journalError={journalError}
          journalPreview={journalPreview}
          ledgerNotPosted={ledgerNotPosted}
          ledgerMatchesCurrent={ledgerMatchesCurrent}
          ledgerBalanced={ledgerBalanced}
          visibleJournalLines={visibleJournalLines}
          onSetPanelOpen={setPanelOpen}
          onSetLedgerFullscreen={setLedgerFullscreen}
          onSetLedgerSearch={setLedgerSearch}
          onSalesBusyChange={(saving) => { setBusy(saving); ws.updateRecordBuffer(buffer.key, { saving }); }}
          onSalesReload={async () => { announceRecordWrite(); if (!formRef.current?.hasUnsavedChanges && !gridDirty) await loadRecord(formRef.current?.id || undefined); }}
          onPostingApplied={async (id) => { announceRecordWrite(); if (!formRef.current?.hasUnsavedChanges && !gridDirty) await loadRecord(id ?? (formRef.current?.id || undefined)); }}
          onOpenVersion={(target) => openExactRecordNow(target)}
          onOpenRoute={(path) => { void leaveRecord(path); }}
        />
      </div>

      {desktopForm && (dataMenu.pins.length > 0 || dataMenuOpen) && (
        <RecordDataMenu
          liveProfile={isActive && !viewingSavedVersion && (!actionId || (lifecycle?.row && !lifecycleGuard)) ? metadataProfile : undefined}
          form={form}
          fieldViews={fieldViews}
          formatter={targetFormatter}
          dataMenu={dataMenu}
          open={isActive && dataMenuOpen}
          onOpenChange={setDataMenuOpen}
          onSelectField={selectFieldByKey}
        />
      )}
      <RecordCommandBar
        busy={busy}
        isPhone={isPhone}
        compactDesktop={desktopForm}
        fieldDetails={desktopForm ? fieldDetails : undefined}
        navigation={desktopForm ? (
          <RecordNavigation
            fieldPosition={fieldPosition && !editing && !dirty
              ? tr("record-field-position", { position: fieldPosition, count: displayedFields.length })
              : undefined}
            viewMode={viewMode}
            busy={busy}
            editing={editing}
            viewingSavedVersion={viewingSavedVersion}
            form={form}
            recordFilter={viewingSavedVersion ? null : recordFilter}
            tablePosition={tablePosition}
            positionText={positionText}
            filterPositionText={filterPositionText}
            previousRecordDisabled={previousRecordDisabled}
            nextRecordDisabled={nextRecordDisabled}
            onRunCommand={runCommand}
            onSelectView={(next) => { void setRecordView(next); }}
            onJumpToRow={(target) => runCommandLine({ kind: "jump_to_row", id: target })}
          />
        ) : undefined}
        phoneNav={phoneNav}
        mode={barMode}
        badge={barBadge}
        status={barStatus}
        tone={barTone}
        noticeCount={noticeCount}
        confirm={barConfirm}
        commands={commands}
        commandsOpen={isActive && commandsOpen}
        onCommandsOpenChange={setCommandsOpen}
        onNotices={() => setNoticesOpen(true)}
        onRun={runCommand}
        onRunCommandLine={runCommandLine}
      />

      {isActive && copiedOpen && lifecycle?.row && <CopiedFieldsDialog
        key={copiedKey} profile={profile} table={table} id={actionId} revision={lifecycle.row.revision}
        readOnly={!recordAccess.canUpdate}
        onBusy={setActionBusy} onChange={reloadAfterAction} onClose={() => setCopiedRecord(undefined)}
      />}
      <RecordModals
        onCopiedFields={openCopies}
        isActive={isActive}
        isPhone={isPhone}
        editing={editing}
        dirty={dirty}
        busy={busy}
        viewingSavedVersion={viewingSavedVersion}
        mutationGuard={mutationGuard}
        canUpdate={recordAccess.canUpdate}
        form={form}
        currencyNotice={currencyNotice}
        onCloseCurrencyNotice={() => setCurrencyNotice(null)}
        noticesOpen={noticesOpen}
        onNoticesOpenChange={setNoticesOpen}
        barError={barError}
        pricingNotice={pricingNotice}
        pricingLoading={pricing.setupLoading || pricing.previewLoading}
        onRefreshPricing={pricing.refresh}
        fxHelp={fxHelp}
        onAcceptLinkedVersion={(linkColumn, id, version) => { void acceptLinkedVersion(linkColumn, id, version); }}
        linkPickerOpen={linkPickerOpen}
        onLinkPickerOpenChange={setLinkPickerOpen}
        linkPickerProfile={profile}
        linkPickerField={linkPickerField}
        linkPickerTarget={linkPickerTarget}
        linkPickerQuery={linkPickerQuery}
        onSelectLink={(id, displayValues) => {
          const fieldIndex = form?.fields.findIndex((field) => field.dataKey === linkPickerField) ?? -1;
          if (fieldIndex >= 0) updateLinkField(fieldIndex, id, displayValues);
        }}
        conflictState={conflictState}
        onSetConflictState={setConflictState}
        onDiscardConflict={discardConflict}
        onApplyConflictChoices={applyConflictChoices}
      />
      {qrInputConfig.enabled && (
        <QrScanRecordDialog
          open={isActive && qrDialogOpen}
          onOpenChange={setQrDialogOpen}
          profile={profile}
          metadataProfile={metadataProfile}
          table={table}
          qrConfig={qrInputConfig}
          draft={editing && form && !form.id ? form : null}
          onApplyValues={handleApplyQrValues}
        />
      )}
    </div>
    </OpenRecordMap.Provider>
  );
});
