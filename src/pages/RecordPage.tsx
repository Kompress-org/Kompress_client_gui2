import { CompanyInput } from "@/components/records/CompanyInput";
import { allowedFieldValues } from "@/lib/forms/fieldChoices";
import { catalogReferenceChoices } from "@/lib/forms/catalogReferences";
import { CatalogReferenceInput } from "@/components/records/CatalogReferenceInput";
import { usePricingCatalog } from "@/hooks/usePricingCatalog";
import { useRecordPricing } from "@/hooks/useRecordPricing";
import { PriceFieldTools, SavedPricingHistory } from "@/components/records/PriceFieldTools";
import { priceColumn } from "@/lib/forms/pricingState";
import { companyDirectory, manualCompanies, hasCompanyDraft } from "@/lib/forms/companies";
import { PageLayout } from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDateOrder, subscribeDateOrder, formatFieldValue, temporalInputType, formatTemporal } from "@/lib/temporal";
import { translate as tr, translateError, translateAccountingDescription } from "@/i18n";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "@/api/tauri";
import { useCustomEshopAvailability } from "@/features/eshop/useCustomEshopAvailability";
import { useAuth, useWorkspace, type RecordBuffer } from "@/stores/app";
import { LinkPicker } from "@/components/picker/LinkPicker";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowLeft, ArrowRight, Search, TriangleAlert, CircleAlert, ExternalLink, Maximize2, Minimize2 } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";

import { diagnosticsFor, semanticKindFor, dataFactsFor, parseDecimalExact } from "@/lib/forms/semantics";
import {
  type FieldDefinition,
  type FormStateShape,
  createEmptyFormState,
  syncBaseline,
  recomputeUnsavedChanges,
  setFieldValue,
  beginNewRow,
  applyCarryMappings,
  nextRowFromCommitted,
  pendingLinkHydrations,
  applyLinkHydration,
  resolveGoToDefinition,
  isFilterLockedField,
} from "@/lib/forms/state";
import { type FormTableScript, formScriptsFromResponse, clearDependentScriptFields } from "@/lib/forms/scripts";
import { carrySourceValues, type CarryTransfers } from "@/lib/forms/carryMappings";
import { rememberCarryForm } from "@/lib/forms/carryForm";
import { buildFormValidationSet, validateFieldValue, validateFormBeforeSave, getValidationWarning, type FieldValidation } from "@/lib/forms/validation";
import { adjacentRecordNavigation, exactRecordNavigation, exactRecordTarget, navigationBoundsFromResponse, normalizeRecordId, normalizeRecordVersion, type ExactRecordTarget } from "@/lib/forms/openExactRecord";
import { applyStaleSaveReview, reviewStaleSave, type ConflictChoice, type StaleSaveReview } from "@/lib/forms/conflict";
import { adjacentEditableField, firstEditableField, recordKeyboardIntent } from "@/lib/forms/keyboard";
import { normalizeRecordFilterQuery } from "@/lib/forms/recordFilter";
import { confirmDiscardUnsavedChanges, discardRecordBuffer, registerRecordBufferDiscardHandler, registerRecordBufferPersistHandler } from "@/lib/unsaved";
import { journalIdFromRecordResponse, normalizeJournalResponse, recordLedgerKey, type JournalPreview, type RecordLedgerIdentity } from "@/lib/forms/journalPreview";
import { RecordConversionDialog } from "@/components/modules/RecordConversionDialog";
import type { CurrencyConversionOptions } from "@/lib/currencyConversion";
import { DRAFT_SNAPSHOT_VERSION, isNewRecordDraftId, listNewRecordDraftSnapshots, newRecordDraftId, readDraftSnapshot, removeDraftSnapshot, writeDraftSnapshot, type DraftSnapshot, type DraftSnapshotIdentity } from "@/lib/forms/draftSnapshot";
import { archiveGuard, recordMutationGuard } from "@/lib/forms/recordArchivePolicy";
import { buildRecordFieldDefinitions } from "@/lib/forms/recordFields";
import { acceptLinkVersionData, applyLinkedSourceValues, hydrateSavedLinks, newerLinkedValues, recordResolvedLinks } from "@/lib/forms/linkVersions";
import { RecordTabs } from "@/components/records/RecordTabs";
import { RecordSearch, type SearchOpenKind } from "@/components/records/RecordSearch";
import { AccountPathInput } from "@/components/records/AccountPathInput";
import { revaluationChoices } from "@/lib/forms/revaluation";
import { RecordLinkInput } from "@/components/records/RecordLinkInput";
import { SalesRecordTools } from "@/features/sales/SalesRecordTools";
import { AccountingRecordTools } from "@/components/records/AccountingRecordTools";
import { displayAccountPath, storeAccountPath } from "@/lib/forms/accountPathEncoding";
import { PERIOD_OPEN } from "@/lib/accounting";
import { accountingTables, postingDateIssue, type ProfilePeriodState, type AccountingTable } from "@/lib/accountingWorkspace";
import { tableCapabilities } from "@/lib/authz";
import { uiText } from "@/lib/uiText";
import { uiTable } from "@/lib/uiTable";
import { Placeholder } from "@/components/layout/Placeholder";
import { LoadingStatus } from "@/components/layout/LoadingStatus";

const RecordGridView = lazy(() => import("@/components/records/grid/RecordGridView").then((module) => ({ default: module.RecordGridView })));

// ── local field view (derived from FormStateShape + display helpers) ───────
type FieldView = {
  index: number;
  def: FieldDefinition;
  value: string;
  displayValue: string;
  diagnostic: string;
  diagnosticLevel: "error" | "warning" | "";
  details: string;
  facts: Array<[string, string]>;
  modified: boolean;
  isBoolean: boolean;
  linkDisplay?: string;
  filterLocked: boolean;
  isComputedScript: boolean;
  choices: string[] | null;
};

type NavigationMode = "id" | "position";
type RecordViewMode = "form" | "grid";
type ActiveRecordFilter = { query: string };

type RecordCommandError = {
  kind?: string;
  code?: string;
  message?: string;
};

type ConflictState = {
  recordId: string;
  review: StaleSaveReview;
  choices: Partial<Record<string, ConflictChoice>>;
  resolvedLinks: FormStateShape["resolvedLinks"];
};

function snapshotFieldKeys(form: FormStateShape): string[] {
  return form.fields.flatMap((field, index) => (
    field.isComputed || field.dataKey.startsWith("__") || form.quantityLedgerFields.has(index)
      || form.serverOwnedFields.has(index) || form.referenceDisplayFields.has(index) || form.childReferenceFields.has(index)
      ? [] : [field.dataKey]
  ));
}

function keyedValues(form: FormStateShape, source: readonly string[], keys: readonly string[]): Record<string, string> {
  const allowed = new Set(keys);
  return Object.fromEntries(form.fields.flatMap((field, index) => allowed.has(field.dataKey) ? [[field.dataKey, source[index] ?? ""]] : []));
}

function parseRecordCommandError(error: unknown): RecordCommandError | null {
  const object = typeof error === "object" && error !== null ? error as Record<string, unknown> : null;
  if (object && typeof object.kind === "string") return object as RecordCommandError;
  const raw = typeof error === "string" ? error : typeof object?.message === "string" ? object.message : "";
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return typeof parsed === "object" && parsed !== null ? parsed as RecordCommandError : null;
  } catch {
    return null;
  }
}

function valuesFromRow(fields: readonly FieldDefinition[], data: Record<string, unknown>): string[] {
  return fields.map((field) => field.dataKey.startsWith("__") ? "" : data[field.dataKey] == null ? "" : String(data[field.dataKey]));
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

type RecordEditorProps = {
  buffer: RecordBuffer;
  isActive: boolean;
  openedRecord: { key: string; sequence: number } | null;
};

function RecordEditor({ buffer, isActive, openedRecord }: RecordEditorProps) {
  const dateOrder = useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const ws = useWorkspace();
  const auth = useAuth();
  const nav = useNavigate();
  const location = useLocation();
  const reportReturn = location.state?.reportReturn;
  const [searchParams] = useSearchParams();

  const table = buffer.table;
  const profile = buffer.profile;
  const newDraftRecordId = newRecordDraftId(buffer.draftId);
  const initialView = searchParams.get("view") === "grid" ? "grid" : "form";
  const [viewMode, setViewMode] = useState<RecordViewMode>(initialView);
  const [gridDirty, setGridDirty] = useState(false);
  const handledSearchOpen = useRef(0);
  useEffect(() => {
    if (!isActive || openedRecord?.key !== buffer.key || handledSearchOpen.current === openedRecord.sequence) return;
    handledSearchOpen.current = openedRecord.sequence;
    if (!gridDirty && !buffer.saving) setViewMode("form");
  }, [buffer.key, buffer.saving, gridDirty, isActive, openedRecord]);
  const [navigationMode, setNavigationMode] = useState<NavigationMode>("id");
  const [navigationConfigPath, setNavigationConfigPath] = useState("");

  const [form, setForm] = useState<FormStateShape | null>(null);
  const [pricingLinks, setPricingLinks] = useState<{ key: string; values: Record<string, { id: string; version: string }> }>({ key: "", values: {} });
  const pricingCatalog = usePricingCatalog(profile, !!form?.fields.some((field) => field.catalogReference));
  useEffect(() => {
    const update = (event: Event) => {
      const detail = (event as CustomEvent<{ profile: string; table: string; transfers: CarryTransfers }>).detail;
      setForm((current) => current && current.ownerProfile === detail.profile && current.tableName === detail.table
        ? { ...current, carryRules: {}, carryTransfers: detail.transfers } : current);
    };
    window.addEventListener("carry-rules-saved", update);
    return () => window.removeEventListener("carry-rules-saved", update);
  }, []);
  useEffect(() => {
    if (form && isActive) rememberCarryForm(auth.serverId, auth.userId, form);
  }, [auth.serverId, auth.userId, form, isActive]);
  const [tableScripts, setTableScripts] = useState<FormTableScript[]>([]);
  const tableScriptsRef = useRef<FormTableScript[]>([]);
  tableScriptsRef.current = tableScripts;
  const [fieldValidations, setFieldValidations] = useState<Array<FieldValidation | null>>([]);
  const fieldValidationsRef = useRef<Array<FieldValidation | null>>([]);
  fieldValidationsRef.current = fieldValidations;

  const [active, setActive] = useState(0);
  const [editing, setEditing] = useState(false);
  const [fieldEditing, setFieldEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveConfirmation, setSaveConfirmation] = useState<"saved" | "new" | null>(null);
  useEffect(() => {
    if (!saveConfirmation) return;
    const timer = window.setTimeout(() => setSaveConfirmation(null), 4000);
    return () => window.clearTimeout(timer);
  }, [saveConfirmation]);
  const [error, setError] = useState("");
  const [filterQ, setFilterQ] = useState("");
  const [recordFilter, setRecordFilter] = useState<ActiveRecordFilter | null>(null);
  const [committedLedger, setCommittedLedger] = useState<RecordLedgerIdentity | null>(null);
  const [journalPreview, setJournalPreview] = useState<JournalPreview | null>(null);
  const [journalLoading, setJournalLoading] = useState(false);
  const [journalError, setJournalError] = useState("");
  const [evidenceOpening, setEvidenceOpening] = useState(false);
  const [ledgerFullscreen, setLedgerFullscreen] = useState(false);
  const [ledgerSearch, setLedgerSearch] = useState("");
  const [tableHasLedger, setTableHasLedger] = useState(false);
  const [accountingTable, setAccountingTable] = useState<AccountingTable>();
  const [accountingPeriodState, setAccountingPeriodState] = useState<ProfilePeriodState | null>(null);
  const accountingPeriod = accountingPeriodState?.kind === "configured" ? accountingPeriodState.period : undefined;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkPickerField, setLinkPickerField] = useState("");
  const [linkPickerTarget, setLinkPickerTarget] = useState("");
  const [viewingArchived, setViewingArchived] = useState(false);
  const [archivedVersion, setArchivedVersion] = useState<number | null>(null);
  const [exactPositionKnown, setExactPositionKnown] = useState(true);
  const [conflictState, setConflictState] = useState<ConflictState | null>(null);
  const [conflictReady, setConflictReady] = useState(false);
  const [recoverableDrafts, setRecoverableDrafts] = useState<DraftSnapshot[]>([]);

  const formRef = useRef<FormStateShape | null>(null);
  formRef.current = form;
  const loadGenerationRef = useRef(0);
  const journalRequestRef = useRef(0);
  const pendingNewRowRef = useRef("");
  const pendingFieldEditorRef = useRef<number | null>(null);
  const fieldEditBaselineRef = useRef<{
    index: number;
    companyQueries: Record<string, string>;
    values: string[];
    stickyValues: Record<string, string>;
    linkDisplayMap: Record<number, string>;
  } | null>(null);

  const recordId = form ? (form.id ? String(form.id) : "") : "";
  const pricingLinkKey = JSON.stringify([profile, table, recordId, form?.rowRevision]);
  const pendingPricingLinks = pricingLinks.key === pricingLinkKey ? pricingLinks.values : {};
  const pricingRow = { ...(form ? Object.fromEntries(form.fields.map((field, index) => [field.dataKey, form.values[index] ?? ""])) : {}), ...pendingPricingLinks };
  const pricingBaseline = form ? Object.fromEntries(form.fields.map((field, index) => [field.dataKey, form.baselineValues[index] ?? ""])) : {};
  const pricing = useRecordPricing({ profile, table, recordId, revision: form?.rowRevision ? String(form.rowRevision) : null,
    row: pricingRow, baseline: pricingBaseline, editing: editing && !viewingArchived, enabled: !!form && viewMode === "form",
    onAmount: (column, amount) => updateField(column, amount) });
  const dirty = !!form?.hasUnsavedChanges || pricing.dirty || Object.keys(pendingPricingLinks).length > 0;
  const mutationGuard = recordMutationGuard({ viewingArchived });
  const archiveBlockedReason = archiveGuard({ viewingArchived, dirty });
  const recordAccess = tableCapabilities(auth.permissions, profile, table);

  const handleSaveStateChange = useCallback((saving: boolean, saveError: string) => {
    ws.updateRecordBuffer(buffer.key, { saving, saveError });
  }, [buffer.key, ws.updateRecordBuffer]);

  function showSaveError(message: string) {
    setError(message);
    ws.updateRecordBuffer(buffer.key, { saveError: message });
  }

  useEffect(() => {
    ws.updateRecordBuffer(buffer.key, { dirty: viewMode === "grid" ? gridDirty : dirty });
  }, [buffer.key, dirty, gridDirty, viewMode, ws.updateRecordBuffer]);

  useEffect(() => {
    if (!form) return;
    ws.updateRecordBuffer(buffer.key, {
      id: recordId || undefined,
      version: viewingArchived ? archivedVersion ?? undefined : undefined,
      newRecord: !recordId,
    });
  }, [archivedVersion, buffer.key, form, recordId, viewingArchived, ws.updateRecordBuffer]);

  async function setRecordView(nextView: RecordViewMode) {
    if (nextView === viewMode) return;
    const hasUnsaved = viewMode === "grid" ? gridDirty : dirty;
    if (!await confirmDiscardUnsavedChanges(hasUnsaved)) return;
    if (hasUnsaved) discardRecordBuffer(buffer.key);
    if (viewMode === "form" && form) {
      clearDraft(form);
      ws.updateRecordBuffer(buffer.key, { saveError: "" });
      setEditing(false);
      if (form.hasUnsavedChanges) void loadRecord(form.id || undefined);
    }
    setViewMode(nextView);
    nav(`/record?view=${nextView}`, { replace: true });
  }

  function draftIdentity(target: FormStateShape): DraftSnapshotIdentity {
    return { serverId: auth.serverId, user: auth.userId, profile: target.profileName, table: target.tableName, recordId: target.id || newDraftRecordId };
  }

  function persistDraft(target: FormStateShape): boolean {
    if (!target.hasUnsavedChanges || !auth.serverId || !auth.userId) return false;
    const keys = snapshotFieldKeys(target);
    return writeDraftSnapshot(localStorage, {
      version: DRAFT_SNAPSHOT_VERSION,
      ...draftIdentity(target),
      fieldKeys: keys,
      companyQueries: target.companyQueries,
      values: keyedValues(target, target.values, keys),
      baselineValues: keyedValues(target, target.baselineValues, keys),
      rowRevision: target.rowRevision,
      stickyValues: Object.fromEntries(Object.entries(target.stickyValues).filter(([key, value]) => keys.includes(key) && typeof value === "string")),
      lastRowValues: Object.fromEntries(Object.entries(target.lastRowValues).filter(([key, value]) => keys.includes(key) && typeof value === "string")),
    });
  }

  function clearDraft(target: FormStateShape) {
    pricing.reset();
    setPricingLinks({ key: "", values: {} });
    removeDraftSnapshot(localStorage, draftIdentity(target));
    setRecoverableDrafts((previous) => previous.filter((draft) => draft.recordId !== (target.id || newDraftRecordId)));
  }

  function setCommittedRowLedger(response: any, id: string, rowRevision: number) {
    journalRequestRef.current += 1;
    setCommittedLedger({ profile, table, recordId: id, rowRevision, journalId: journalIdFromRecordResponse(response) });
    setJournalPreview(null);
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

  useEffect(() => {
    if (!isActive) return;
    document.documentElement.setAttribute("data-dirty", dirty ? "true" : "false");
    return () => document.documentElement.setAttribute("data-dirty", "false");
  }, [dirty, isActive]);

  useEffect(() => {
    if (!form?.hasUnsavedChanges || !auth.serverId || !auth.userId) return;
    const timer = window.setTimeout(() => {
      const saved = persistDraft(form);
      if (saved) toast.info(tr("ui-draft-saved-locally"));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [auth.serverId, auth.userId, buffer.draftId, form]);

  useEffect(() => registerRecordBufferPersistHandler(buffer.key, () => {
    const current = formRef.current;
    if (current) persistDraft(current);
  }), [auth.serverId, auth.userId, buffer.draftId, buffer.key]);

  useEffect(() => registerRecordBufferDiscardHandler(buffer.key, () => {
    const current = formRef.current;
    if (current?.hasUnsavedChanges && auth.serverId && auth.userId) {
      removeDraftSnapshot(localStorage, draftIdentity(current));
      setRecoverableDrafts([]);
    }
  }), [auth.serverId, auth.userId, buffer.draftId, buffer.key]);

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
          values[reference.index] = !id ? "empty" : !counts ? "…" : count === "0" ? "empty" : count ?? "?";
        });
        return { ...current, values };
      });
    };
    apply();
    if (id) {
      void api.countChildRecords(form.profileName, references.map((reference) => [reference.table, reference.column, id]))
        .then(apply, () => apply(references.map(() => ({ error: tr("ui-message-c582f93f4ef0") }))));
    }
    return () => { cancelled = true; };
  }, [form?.id, form?.rowRevision, form?.fields, form?.resolvedLinks]);

  async function hydrateLinks(next: FormStateShape) {
    hydrateSavedLinks(next);
    const pendings = pendingLinkHydrations(next);
    for (const p of pendings) {
      try {
        const res: any = await api.getRecord(profile, p.tableName, p.id);
        const data: Record<string, string> = res.row?.data ?? res.data ?? {};
        const configuredColumns = next.fields[p.fieldIndex].linkDisplayColumns ?? [];
        const parts: string[] = res.row_display_values ?? res.rowDisplayValues
          ?? configuredColumns.map((column) => String(data[column] ?? ""));
        applyLinkHydration(next, p.fieldIndex, parts.length ? parts : [p.id]);
        applyLinkedSourceValues(next, next.fields[p.fieldIndex].dataKey, data);
      } catch {
        // leave as bare id — same as TUI fallback
      }
    }
    recomputeUnsavedChanges(next);
  }

  async function loadRecord(exact?: string | ExactRecordTarget) {
    setSaveConfirmation(null);
    if (!profile || !table) return;
    const target = typeof exact === "string" ? exactRecordTarget(profile, table, exact) : exact;
    const exactRecordId = target?.id;
    const requestedVersion = target?.version;
    const loadGeneration = ++loadGenerationRef.current;
    setRecordFilter(null);
    setFilterQ("");
    setBusy(true);
    setError("");
    setConflictState(null);
    setConflictReady(false);
    setViewingArchived(false);
    setArchivedVersion(null);
    setForm(null);
    setAccountingPeriodState(null);
    setTableHasLedger(false);
    setLedgerFullscreen(false);
    setLedgerSearch("");
    clearCommittedRowLedger();
    try {
      const loadSelectedRecord = async () => {
        if (requestedVersion) return api.getRecordVersion(profile, table, exactRecordId!, requestedVersion);
        if (!exactRecordId) return api.getLastRecord(profile, table, navigationMode);
        return api.getRecordForNavigation(profile, table, exactRecordId, navigationMode);
      };
      const [loaded, structure, details, scriptsRes, validationRes] = await Promise.all([
        loadSelectedRecord(),
        api.getTableStructure(profile, table).catch(() => ({ columns: [] }) as any),
        api.getProfileDetails(profile).catch(() => null as any),
        api.getTableScripts(profile, table).catch(() => ({ scripts: [] }) as any),
        api.getTableValidation(profile, table).catch(() => ({ fields: [] }) as any),
      ]);
      if (loadGeneration !== loadGenerationRef.current) return;
      const nextAccountingTable = accountingTables(details, profile).find((candidate) => candidate.name === table);
      setAccountingTable(nextAccountingTable);
      const scripts = formScriptsFromResponse(scriptsRes);
      setTableScripts(scripts);
      // Build validation set — mirrors `UiService::load_table_view` + `build_form_validation_set`
      // Fetch raw validations first to shape defs, then build per-field map once defs are known.
      const rawValidations: FieldValidation[] = (validationRes.fields ?? validationRes.validations ?? []) as any[];
      const row = loaded.row ?? loaded.data ?? loaded;
      const data: Record<string, string> = row?.data ?? row ?? {};
      const cols: any[] = structure.columns ?? structure.table_structure?.columns ?? [];
      const defs = buildRecordFieldDefinitions(cols, details, table, scripts);
      // Build per-field validation map and store for pre-save checks
      const validationSet = buildFormValidationSet(defs.map((d) => ({ dataKey: d.dataKey, dataType: d.dataType })), rawValidations);
      setFieldValidations(validationSet.perField);

      const next = createEmptyFormState(profile, table, defs);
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
          if (def.linkedValue || beh?.generated_from?.includes(".")) next.serverOwnedFields.add(idx);
        });
        // reference displays are the __link_display_* sets already marked isComputed
        defs.forEach((def, idx) => {
          if (def.dataKey.startsWith("__link_display_")) next.referenceDisplayFields.add(idx);
        });
        // child references from catalog depends_on — reverse FKs showing count
        const catalogTables: any[] = (details?.tables ?? []);
        // fallback: try profile_tree via catalog fetch if details lacks depends_on
        const dependsOn: any[] = detailForBookkeeping?.depends_on ?? detailForBookkeeping?.dependsOn ?? [];
        void dependsOn;
        // child refs are view-only counts; scan defs for __child_ convention if present
        defs.forEach((def, idx) => {
          if (def.dataKey.startsWith("__child_")) next.childReferenceFields.add(idx);
        });
      } catch {}
      const tableDetail = (details?.tables ?? []).find((t: any) => t.name === table);
      const metadataHasLedger = (tableDetail?.columns ?? []).some((column: any) => {
        const fieldType = String(column.field_type ?? column.fieldType ?? "").trim().toUpperCase();
        return fieldType === "ACCOUNTING" || fieldType === "ACCOUNTING_TRANSFER";
      });
      const accountingBehavior = Object.values(tableDetail?.column_behaviors ?? {}).some((behavior: any) =>
        ["accounting", "accounting_transfer"].includes(String(behavior.generated_from ?? "").toLowerCase()));
      setTableHasLedger(metadataHasLedger || accountingBehavior || journalIdFromRecordResponse(loaded) !== null);
      if (tableDetail?.global) {
        next.isGlobal = true;
        next.ownerProfile = tableDetail.profile_name ?? tableDetail.profileName ?? profile;
      }
      // carry is configured on Tables → Settings only — just load; no inline editing here
      next.carryTransfers = await api.getCarryRules(`${next.ownerProfile}/${table}`);
      if (loadGeneration !== loadGenerationRef.current) return;

      for (let i = 0; i < defs.length; i++) {
        const dk = defs[i].dataKey;
        if (dk.startsWith("__link_display_") || dk.startsWith("__child_")) continue;
        // Computed script targets are hydrated from dependency cache server-side; keep placeholder until server recomputes
        next.values[i] = data[dk] != null ? String(data[dk]) : "";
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
      if (exactRecordId && !requestedVersion) {
        const exactBounds = exactRecordNavigation(
          next.id || exactRecordId,
          navigationMode,
          loaded.navigation ?? loaded.row?.navigation,
          bounds.total,
        );
        next.totalCount = exactBounds.total;
        next.currentPosition = exactBounds.current;
        setExactPositionKnown(exactBounds.positionKnown);
      } else if (!requestedVersion) {
        next.totalCount = bounds.total;
        next.currentPosition = bounds.current;
        setExactPositionKnown(true);
      } else {
        next.totalCount = 0;
        next.currentPosition = 0;
        setExactPositionKnown(false);
      }
      const requestedNewRow = pendingNewRowRef.current === `${profile}/${table}`;
      if (requestedNewRow) {
        pendingNewRowRef.current = "";
        if (buffer.initialCarry) next.activeFilter = buffer.initialCarry.filter;
        beginNewRow(next);
        if (buffer.initialCarry) applyCarryMappings(next, buffer.initialCarry.mappings, buffer.initialCarry.sources);
        clearCommittedRowLedger();
        setEditing(recordAccess.canInsert);
      } else if (!next.id) {
        beginNewRow(next);
        setEditing(recordAccess.canInsert && nextAccountingTable?.kind !== "transfer");
      } else {
        next.resolvedLinks = recordResolvedLinks(loaded);
        syncBaseline(next);
        await hydrateLinks(next);
        if (loadGeneration !== loadGenerationRef.current) return;
        recomputeUnsavedChanges(next);
        setEditing(false);
      }
      const keys = snapshotFieldKeys(next);
      const identities: DraftSnapshotIdentity[] = auth.userId && next.id
        ? [{ serverId: auth.serverId, user: auth.userId, profile, table, recordId: next.id }]
        : [];
      const existingDrafts = identities.flatMap((identity) => {
        const draft = readDraftSnapshot(localStorage, identity, keys);
        return draft ? [draft] : [];
      });
      const newDrafts = auth.userId
        ? listNewRecordDraftSnapshots(localStorage, { serverId: auth.serverId, user: auth.userId, profile, table }, keys)
        : [];
      setRecoverableDrafts(requestedVersion ? [] : [...existingDrafts, ...newDrafts]);
      setForm(next);
      setViewingArchived(!!requestedVersion);
      setArchivedVersion(requestedVersion ?? null);
      if (next.id && !requestedVersion) setCommittedRowLedger(loaded, next.id, next.rowRevision);
      if (next.id && requestedVersion) ws.rememberRecord(profile, table, next.id, requestedVersion);
      else if (next.id) ws.rememberRecord(profile, table, next.id);
      setActive(0);
    } catch (e: any) {
      if (loadGeneration === loadGenerationRef.current) {
        ws.clearRememberedRecord(profile, table);
        setError(translateError(e));
      }
    } finally {
      if (loadGeneration === loadGenerationRef.current) setBusy(false);
    }
  }

  async function openConflictReview(staleMessage: string) {
    const current = formRef.current;
    if (!current?.id || !profile || !table) {
      setError(staleMessage);
      return;
    }
    try {
      const latest: any = await api.getRecordForNavigation(profile, table, current.id, navigationMode);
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

  useEffect(() => {
    if (!table) { nav("/tables"); return; }
    const path = `${profile}/${table}`;
    let cancelled = false;
    setNavigationConfigPath("");
    api.getRecordNavigation(path)
      .then((config) => {
        if (cancelled) return;
        setNavigationMode(config.effective);
        setNavigationConfigPath(path);
      })
      .catch((error: any) => {
        if (cancelled) return;
        setError(translateError(error));
        setNavigationMode("id");
        setNavigationConfigPath(path);
      });
    return () => { cancelled = true; };
  }, [table, profile, nav]);

  useEffect(() => {
    if (!table || navigationConfigPath !== `${profile}/${table}`) return;
    // Capture the target from this render. React StrictMode may run this
    // effect setup twice; both setups must load the same row, never one exact
    // row followed by the table's last row.
    if (buffer.newRecord) pendingNewRowRef.current = `${profile}/${table}`;
    const initialTarget = buffer.id
      ? exactRecordTarget(profile, table, buffer.id, buffer.version)
      : undefined;
    loadRecord(initialTarget ?? undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, profile, navigationMode, navigationConfigPath]);

  // A table bound to the eshop first receives the shop's changes, so editing
  // starts from current data. Saving is still guarded by the shop's version.
  const eshopAvailable = useCustomEshopAvailability();
  useEffect(() => {
    if (!eshopAvailable || !table || !profile) return;
    let cancelled = false;
    void api.eshopRefreshTable(profile, table).then((result) => {
      const current = formRef.current;
      if (cancelled || !result.bound || result.received === 0 || current?.hasUnsavedChanges) return;
      void loadRecord(current?.id ? exactRecordTarget(profile, table, current.id) ?? undefined : undefined);
    }).catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eshopAvailable, profile, table]);

  const fieldViews: FieldView[] = useMemo(() => {
    if (!form) return [];
    const computedSet = new Set(tableScripts.filter((s) => s.clientEvaluable).map((s) => s.targetColumn));
    return form.fields.map((def, idx) => {
      const value = form.values[idx] ?? "";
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
      const modified = !!form.companyQueries?.[def.dataKey] || !form.referenceDisplayFields.has(idx) && !form.childReferenceFields.has(idx) && value !== (form.baselineValues[idx] ?? "");
      const isBoolean = def.dataType.toLowerCase().includes("bool");
      return {
        index: idx,
        def,
        value,
        displayValue: def.catalogReference && value
          ? catalogReferenceChoices(pricingCatalog.tables, def.catalogReference).find((choice) => choice.value === value)?.label ?? tr("pricing-selection-unavailable")
          : formatFieldValue(displayAccountPath(value, def.accountPathEncoding), def.dataType) || "—",
        diagnostic,
        diagnosticLevel,
        details: tr("record-field-details", { type: def.dataType, link: def.isLink ? ` → ${def.linkTargetTable}` : "", auto: def.isComputed ? tr("record-field-auto-suffix") : "", validated: validation ? tr("record-field-validated-suffix") : "" }),
        facts,
        modified,
        isBoolean,
        linkDisplay: form.linkDisplayMap[idx] === undefined ? undefined : form.linkDisplayMap[idx].split(" · ").map((part, index) => formatFieldValue(part, def.linkDisplayTypes?.[index] ?? "text")).join(" · "),
        filterLocked: isFilterLockedField(form, idx),
        isComputedScript: computedSet.has(def.dataKey),
        choices: allowedFieldValues(validation),
      };
    });
  }, [form, tableScripts, fieldValidations, auth.timezone, auth.phoneCountry, accountingPeriod, accountingTable, dateOrder, pricingCatalog.tables]);

  const currentLedgerIdentity = { profile, table, recordId, rowRevision: form?.rowRevision ?? 0 };
  const currentLedgerKey = recordLedgerKey(currentLedgerIdentity);
  const committedLedgerKey = committedLedger ? recordLedgerKey(committedLedger) : "";
  const ledgerMatchesCurrent = !!recordId && committedLedger !== null && committedLedgerKey === currentLedgerKey;
  const ledgerNotPosted = ledgerMatchesCurrent && !committedLedger?.journalId;

  useEffect(() => {
    if (!ledgerMatchesCurrent || !committedLedger?.journalId) return;
    const request = ++journalRequestRef.current;
    const requestedKey = committedLedgerKey;
    setJournalPreview(null);
    setJournalError("");
    setJournalLoading(true);
    void api.getJournal(profile, committedLedger.journalId).then((response) => {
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
      const target = await api.resolveConversionEvidenceTarget(profile, tableDefinitionId, evidenceId);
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
  const visibleJournalLines = journalPreview?.lines.filter((line) => !normalizedLedgerSearch || [
    line.account,
    line.description,
    line.amount,
    line.originalAmount,
    line.originalCurrency,
  ].some((value) => value.toLocaleLowerCase().includes(normalizedLedgerSearch))) ?? [];

  function beginFieldEdit(field: FieldView | undefined) {
    const current = formRef.current;
    if (!editing || viewingArchived || !current || !field || field.def.isComputed || field.filterLocked
      || (current.id ? !recordAccess.canUpdate : !recordAccess.canInsert)) return;
    if (fieldEditing === field.index) return;
    fieldEditBaselineRef.current = {
      index: field.index,
      companyQueries: { ...current.companyQueries },
      values: [...current.values],
      stickyValues: { ...current.stickyValues },
      linkDisplayMap: { ...current.linkDisplayMap },
    };
    setActive(field.index);
    setFieldEditing(field.index);
  }

  function finishFieldEdit() {
    fieldEditBaselineRef.current = null;
    setFieldEditing(null);
  }

  useEffect(() => {
    const index = pendingFieldEditorRef.current;
    if (!editing || index === null || !fieldViews[index]) return;
    pendingFieldEditorRef.current = null;
    beginFieldEdit(fieldViews[index]);
  }, [editing, fieldViews]);

  function enterEditMode() {
    if (!form || viewingArchived) return;
    if (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert) {
      setError(form.id ? tr("record-permission-update-required") : tr("record-permission-insert-required"));
      return;
    }
    const index = firstEditableField(
      form.fields.map((field, fieldIndex) => ({ computed: field.isComputed, filterLocked: isFilterLockedField(form, fieldIndex) })),
    );
    if (index !== null) {
      setActive(index);
      pendingFieldEditorRef.current = index;
    }
    setEditing(true);
  }

  function cancelFieldEdit() {
    const current = formRef.current;
    const baseline = fieldEditBaselineRef.current;
    if (!current || !baseline || baseline.index !== fieldEditing) {
      finishFieldEdit();
      return;
    }
    const next: FormStateShape = {
      ...current,
      values: [...baseline.values],
      companyQueries: { ...baseline.companyQueries },
      baselineValues: [...current.baselineValues],
      stickyValues: { ...baseline.stickyValues },
      lastRowValues: { ...current.lastRowValues },
      linkDisplayMap: { ...baseline.linkDisplayMap },
      carryRules: { ...current.carryRules },
      quantityLedgerFields: new Set(current.quantityLedgerFields),
      serverOwnedFields: new Set(current.serverOwnedFields),
      referenceDisplayFields: new Set(current.referenceDisplayFields),
      childReferenceFields: new Set(current.childReferenceFields),
    };
    recomputeUnsavedChanges(next);
    setForm(next);
    setConflictReady(false);
    finishFieldEdit();
  }

  useEffect(() => {
    if (editing) return;
    fieldEditBaselineRef.current = null;
    setFieldEditing(null);
  }, [editing]);

  useEffect(() => {
    if (!isActive || (!confirmDelete && !confirmArchive)) return;
    const dismissConfirmation = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setConfirmDelete(false);
      setConfirmArchive(false);
    };
    window.addEventListener("keydown", dismissConfirmation);
    return () => window.removeEventListener("keydown", dismissConfirmation);
  }, [confirmDelete, confirmArchive, isActive]);

  useEffect(() => {
    if (!isActive || editing) return;
    const handler = async (event: KeyboardEvent) => {
      if (!form || fieldViews.length === 0) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-record-search]")) return;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActive((previous) => Math.min(previous + 1, fieldViews.length - 1));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setActive((previous) => Math.max(previous - 1, 0));
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [editing, form, fieldViews, isActive]);

  useEffect(() => {
    if (!isActive) return;
    const handler = async (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof Element && target.closest("[data-record-search]")) return;
      const inFieldEditor = target instanceof Element && target.closest("[data-record-field-editor]");
      const inDialog = target instanceof Element && target.closest("[role='dialog']");
      if (inDialog) return;

      if (editing && fieldEditing !== null && event.key === "Escape" && inFieldEditor) {
        event.preventDefault();
        event.stopPropagation();
        cancelFieldEdit();
        return;
      }

      if (editing && fieldEditing !== null && event.key === "Enter" && inFieldEditor && !(target instanceof HTMLTextAreaElement)) {
        event.preventDefault();
        finishFieldEdit();
        return;
      }

      if (editing && fieldEditing !== null && !busy && event.key === "Tab" && !event.altKey && !event.ctrlKey && !event.metaKey && inFieldEditor) {
        const next = adjacentEditableField(
          active,
          fieldViews.map((field) => ({ computed: field.def.isComputed, filterLocked: field.filterLocked })),
          event.shiftKey ? -1 : 1,
        );
        if (next !== null) {
          event.preventDefault();
          finishFieldEdit();
          beginFieldEdit(fieldViews[next]);
        }
        return;
      }

      if (editing && fieldEditing === null && !busy && event.key === "Enter" && !event.altKey && !event.ctrlKey && !event.metaKey) {
        const element = target as HTMLElement | null;
        if (!element || (element.tagName !== "INPUT" && element.tagName !== "TEXTAREA" && !element.isContentEditable)) {
          event.preventDefault();
          beginFieldEdit(fieldViews[active]);
          return;
        }
      }

      const intent = recordKeyboardIntent(event, { editing, busy, dirty });
      if (!intent) return;
      event.preventDefault();
      if (intent === "save") {
        void handleSave();
      } else if (await confirmDiscardUnsavedChanges(dirty)) {
        const current = formRef.current;
        if (current) clearDraft(current);
        ws.updateRecordBuffer(buffer.key, { saveError: "" });
        setEditing(false);
        if (dirty) void loadRecord();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
    // The state dependencies refresh the handler with the current save/load closures.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, fieldEditing, busy, dirty, active, fieldViews, isActive]);

  function updateField(dataKey: string, value: string) {
    if (!editing || !form || mutationGuard || (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert)) return;
    const idx = form.fields.findIndex((f) => f.dataKey === dataKey);
    if (idx < 0) return;
    if (pendingPricingLinks[dataKey] && pendingPricingLinks[dataKey].id !== value) {
      setPricingLinks((before) => ({ ...before, values: Object.fromEntries(Object.entries(before.values).filter(([key]) => key !== dataKey)) }));
    }
    const next: FormStateShape = {
      ...form,
      values: [...form.values],
      baselineValues: [...form.baselineValues],
      stickyValues: { ...form.stickyValues },
      lastRowValues: { ...form.lastRowValues },
      linkDisplayMap: { ...form.linkDisplayMap },
      carryRules: { ...form.carryRules },
      quantityLedgerFields: new Set(form.quantityLedgerFields),
      serverOwnedFields: new Set(form.serverOwnedFields),
      referenceDisplayFields: new Set(form.referenceDisplayFields),
      childReferenceFields: new Set(form.childReferenceFields),
    };
    setFieldValue(next, idx, value, true);
    // Clear transitive Steel dependents — mirrors client/src/pages/forms/scripts.rs::clear_dependent_script_fields
    clearDependentScriptFields(next, idx, tableScriptsRef.current);
    // Re-derive dirty after clearing dependents (cleared values are not dirty)
    recomputeUnsavedChanges(next);
    setConflictReady(false);
    setForm(next);
  }

  function updateLinkField(fieldIndex: number, id: string, displayValues: string[]) {
    const linkColumn = form?.fields[fieldIndex]?.dataKey;
    if (linkColumn && pendingPricingLinks[linkColumn]) {
      setPricingLinks((before) => ({ ...before, values: Object.fromEntries(Object.entries(before.values).filter(([key]) => key !== linkColumn)) }));
    }
    if (!editing || !form || mutationGuard) return;
    const next: FormStateShape = {
      ...form,
      values: [...form.values],
      baselineValues: [...form.baselineValues],
      stickyValues: { ...form.stickyValues },
      lastRowValues: { ...form.lastRowValues },
      linkDisplayMap: { ...form.linkDisplayMap },
      carryRules: { ...form.carryRules },
      quantityLedgerFields: new Set(form.quantityLedgerFields),
      serverOwnedFields: new Set(form.serverOwnedFields),
      referenceDisplayFields: new Set(form.referenceDisplayFields),
      childReferenceFields: new Set(form.childReferenceFields),
    };
    next.companyQueries = { ...next.companyQueries };
    delete next.companyQueries[next.fields[fieldIndex].dataKey];
    setFieldValue(next, fieldIndex, id, true);
    if (!id) applyLinkHydration(next, fieldIndex, displayValues);
    clearDependentScriptFields(next, fieldIndex, tableScriptsRef.current);
    recomputeUnsavedChanges(next);
    setConflictReady(false);
    setForm(next);
    void hydrateLinks(next).then(() => setForm((previous) => previous === next
      ? { ...next, values: [...next.values], linkDisplayMap: { ...next.linkDisplayMap } }
      : previous));
  }

  function restoreDraft(draft: DraftSnapshot) {
    if (mutationGuard) { setError(mutationGuard); return; }
    const current = formRef.current;
    if (!current || draft.profile !== profile || draft.table !== table) return;
    if (isNewRecordDraftId(draft.recordId) ? !recordAccess.canInsert : !recordAccess.canUpdate) {
      setError(isNewRecordDraftId(draft.recordId) ? tr("record-permission-insert-required") : tr("record-permission-update-required"));
      return;
    }
    if (draft.serverId !== auth.serverId || draft.user !== auth.userId || (!isNewRecordDraftId(draft.recordId) && current.id !== draft.recordId)) return;
    const next: FormStateShape = {
      ...current, values: [...current.values], baselineValues: [...current.baselineValues],
      stickyValues: { ...draft.stickyValues }, lastRowValues: { ...draft.lastRowValues }, linkDisplayMap: {},
      carryRules: { ...current.carryRules }, quantityLedgerFields: new Set(current.quantityLedgerFields),
      serverOwnedFields: new Set(current.serverOwnedFields), referenceDisplayFields: new Set(current.referenceDisplayFields),
      childReferenceFields: new Set(current.childReferenceFields),
    };
    if (isNewRecordDraftId(draft.recordId)) beginNewRow(next);
    const keys = new Set(snapshotFieldKeys(next));
    next.fields.forEach((field, index) => {
      if (!keys.has(field.dataKey)) return;
      next.values[index] = draft.values[field.dataKey];
      next.baselineValues[index] = draft.baselineValues[field.dataKey];
    });
    next.id = isNewRecordDraftId(draft.recordId) ? "" : draft.recordId;
    next.rowRevision = draft.rowRevision;
    next.companyQueries = { ...draft.companyQueries };
    recomputeUnsavedChanges(next);
    setForm(next);
    setEditing(true);
    if (isNewRecordDraftId(draft.recordId) && draft.recordId !== newDraftRecordId) {
      writeDraftSnapshot(localStorage, { ...draft, recordId: newDraftRecordId });
      removeDraftSnapshot(localStorage, draft);
    }
    setRecoverableDrafts((previous) => previous.filter((item) => item.recordId !== draft.recordId));
    void hydrateLinks(next).then(() => setForm((previous) => previous === next ? { ...next, values: [...next.values], linkDisplayMap: { ...next.linkDisplayMap } } : previous));
  }

  function discardRecoverableDraft(draft: DraftSnapshot) {
    removeDraftSnapshot(localStorage, draft);
    setRecoverableDrafts((previous) => previous.filter((item) => item.recordId !== draft.recordId));
  }

  async function discardInline() {
    const current = formRef.current;
    if (!current) return;
    if (!await confirmDiscardUnsavedChanges(dirty)) return;
    clearDraft(current);
    ws.updateRecordBuffer(buffer.key, { saveError: "" });
    setEditing(false);
    if (current.hasUnsavedChanges) void loadRecord(current.id || undefined);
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
      carryRules: { ...current.carryRules },
      quantityLedgerFields: new Set(current.quantityLedgerFields),
      serverOwnedFields: new Set(current.serverOwnedFields),
      referenceDisplayFields: new Set(current.referenceDisplayFields),
      childReferenceFields: new Set(current.childReferenceFields),
    };
    recomputeUnsavedChanges(next);
    setForm(next);
    setEditing(next.hasUnsavedChanges);
    setConflictState(null);
    setConflictReady(next.hasUnsavedChanges);
    setError("");
    toast.info(next.hasUnsavedChanges ? tr("ui-conflict-reviewed-save-again-to-retry") : tr("ui-server-version-is-current"));
    void hydrateLinks(next).then(() => {
      if (formRef.current?.id !== next.id || formRef.current?.rowRevision !== next.rowRevision) return;
      recomputeUnsavedChanges(next);
      setForm((previous) => previous?.id === next.id && previous.rowRevision === next.rowRevision
        ? { ...previous, values: [...next.values], linkDisplayMap: { ...next.linkDisplayMap }, hasUnsavedChanges: next.hasUnsavedChanges }
        : previous);
    });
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
    if (!form?.id || busy || editing || form.hasUnsavedChanges || viewingArchived || mutationGuard || !recordAccess.canUpdate) return;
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
      setEditing(true);
      return;
    }
    setBusy(true);
    setError("");
    ws.updateRecordBuffer(buffer.key, { saving: true, saveError: "" });
    try {
      await api.updateRecord(profile, table, form.id, acceptLinkVersionData(linkColumn, id, version), form.rowRevision);
      await loadRecord(form.id);
    } catch (error) {
      showSaveError(translateError(error));
    } finally {
      setBusy(false);
      ws.updateRecordBuffer(buffer.key, { saving: false });
    }
  }

  async function handleSave(conversionOptions: CurrencyConversionOptions | null = null, expectedAffectedProfiles: string[] | null = null) {
    if (!form || !profile || !table || busy) return;
    if (hasCompanyDraft(form.companyQueries)) { showSaveError(tr("companies-accept-required")); return; }
    const andNext = !form.id;
    setSaveConfirmation(null);
    if (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert) {
      showSaveError(form.id ? tr("record-permission-update-required") : tr("record-permission-insert-required"));
      return;
    }
    if (mutationGuard) { showSaveError(mutationGuard); return; }
    if (accountingTable?.kind === "posting" || accountingTable?.kind === "transfer") {
      if (!accountingPeriod) { showSaveError(tr(accountingPeriodState?.kind === "conflict" ? "accounting-period-conflict" : "accounting-dates-required")); return; }
      if (accountingPeriod.status !== PERIOD_OPEN) { showSaveError(tr("accounting-closed-for-posting")); return; }
      const dateIndex = form.fields.findIndex((field) => field.dataKey === accountingTable.accountingDateColumn);
      if (dateIndex >= 0 && postingDateIssue(form.values[dateIndex] ?? "", accountingPeriod)) {
        setActive(dateIndex);
        showSaveError(tr("accounting-posting-date-required", { start: formatTemporal(accountingPeriod.period_start), end: formatTemporal(accountingPeriod.period_end) }));
        return;
      }
    }
    // 1) Server-driven validation first — mirrors `validate_form_before_save` (validation.rs)
    const validationError = validateFormBeforeSave(
      form.fields.map((f) => ({ dataKey: f.dataKey, dataType: f.dataType })),
      form.values,
      fieldValidationsRef.current.map((validation, index) => form.fields[index]?.linkedValue ? null : validation),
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
    for (let i = 0; i < form.fields.length; i++) {
      if (form.referenceDisplayFields.has(i) || form.childReferenceFields.has(i)) continue;
      if (form.serverOwnedFields.has(i) || form.quantityLedgerFields.has(i)) continue;
      // Skip computed Steel targets — server recomputes them (mirrors FormState::canonical_row_data filter)
      const dk = form.fields[i].dataKey;
      if (tableScriptsRef.current.some((s) => s.clientEvaluable && s.targetColumn === dk)) continue;
      const kind = semanticKindFor(form.fields[i].dataType);
      if (kind === "decimal") {
        const raw = form.values[i] ?? "";
        if (raw.trim() !== "") {
          const r = parseDecimalExact(raw);
          if (!r.ok) {
            showSaveError(tr("dynamic-invalid-value-for-originaldisplayname-error", { originalDisplayName: form.fields[i].originalDisplayName, error: translateError(r.error) }));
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
    try {
      const data: Record<string, unknown> = {};
      form.fields.forEach((f, idx) => {
        if (f.dataKey.startsWith("__link_display_") || f.dataKey.startsWith("__child_")) return;
        if (form.quantityLedgerFields.has(idx) || form.serverOwnedFields.has(idx)) return;
        // Computed Steel targets are not sent — server derives them
        if (tableScriptsRef.current.some((s) => s.clientEvaluable && s.targetColumn === f.dataKey)) return;
        data[f.dataKey] = form.values[idx] ?? "";
      });
      Object.assign(data, pendingPricingLinks);
      let savedRecordId = form.id;
      let committedForm = form;
      const pricingChoices = pricing.choicesForSave();
      if (form.id) {
        await api.updateRecord(profile, table, form.id, data, form.rowRevision, conversionOptions, expectedAffectedProfiles, pricingChoices);
      } else {
        const res: any = await api.createRecord(profile, table, data, conversionOptions, pricingChoices);
        const insertedId = res.inserted_id ?? res.insertedId ?? res.id ?? 0;
        if (insertedId !== undefined && insertedId !== null && String(insertedId).trim() !== "" && String(insertedId) !== "0") {
          const insertedRecordId = normalizeRecordId(insertedId);
          if (!insertedRecordId) throw new Error(tr("msg-the-server-returned-an-invalid-inserted-row-id"));
          savedRecordId = insertedRecordId;
          const next: FormStateShape = { ...form, id: insertedRecordId, rowRevision: Number(res.row_revision ?? res.rowRevision ?? 0) } as any;
          next.quantityLedgerFields = new Set(form.quantityLedgerFields);
          next.serverOwnedFields = new Set(form.serverOwnedFields);
          next.referenceDisplayFields = new Set(form.referenceDisplayFields);
          next.childReferenceFields = new Set(form.childReferenceFields);
          next.stickyValues = { ...form.stickyValues };
          next.lastRowValues = { ...form.lastRowValues };
          next.linkDisplayMap = { ...form.linkDisplayMap };
          next.carryRules = { ...form.carryRules };
          next.values = [...form.values];
          next.baselineValues = [...form.baselineValues];
          syncBaseline(next);
          committedForm = next;
          setForm(next);
          ws.rememberRecord(profile, table, next.id);
        }
      }
      clearDraft(form);
      if (andNext) {
        setFieldEditing(null);
        const next = nextRowFromCommitted(committedForm);
        clearCommittedRowLedger();
        setForm(next);
        setViewingArchived(false);
        setActive(firstEditableField(
          fieldViews.map((field) => ({ computed: field.def.isComputed, filterLocked: field.filterLocked })),
        ) ?? 0);
        setEditing(true);
      } else {
        await loadRecord(savedRecordId || undefined);
      }
      setEditing(andNext);
      setSaveConfirmation(andNext ? "new" : "saved");
      toast.success(tr("gui-saved"));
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
      setBusy(false);
      ws.updateRecordBuffer(buffer.key, { saving: false });
    }
  }

  async function loadFilteredRecord(query: string, offset: number) {
    setSaveConfirmation(null);
    if (!form || !profile || !table) return;
    const loadGeneration = ++loadGenerationRef.current;
    setBusy(true);
    setError("");
    try {
      const response: any = await api.getFilteredRecord(profile, table, query, offset);
      if (loadGeneration !== loadGenerationRef.current) return;
      const row = response?.row ?? response;
      const data: Record<string, string> = row?.data ?? response?.data ?? row ?? {};
      if (!data || Object.keys(data).length === 0) {
        setError(tr("dynamic-filtered-row-target-is-no-longer-available-refresh-the-", { target: offset + 1 }));
        return;
      }
      const target = normalizeRecordId(data.id ?? row?.id);
      if (!target) throw new Error("Filtered row has no record ID");
      const bounds = navigationBounds(response, { current: offset + 1, total: 0 });
      const next: FormStateShape = {
        ...form,
        values: form.fields.map((field) => field.dataKey.startsWith("__") ? "" : data[field.dataKey] == null ? "" : String(data[field.dataKey])),
        baselineValues: [...form.baselineValues], stickyValues: { ...form.stickyValues }, lastRowValues: { ...form.lastRowValues },
        linkDisplayMap: {}, carryRules: { ...form.carryRules }, quantityLedgerFields: new Set(form.quantityLedgerFields),
        serverOwnedFields: new Set(form.serverOwnedFields), referenceDisplayFields: new Set(form.referenceDisplayFields), childReferenceFields: new Set(form.childReferenceFields),
        id: target, rowRevision: Number(data.row_revision ?? data.rowRevision ?? row?.row_revision ?? 0),
        currentPosition: bounds.current, totalCount: bounds.total,
        activeFilter: { freeQuery: query, lockedValues: {} },
      };
      next.resolvedLinks = recordResolvedLinks(response);
      syncBaseline(next);
      await hydrateLinks(next);
      if (loadGeneration !== loadGenerationRef.current) return;
      recomputeUnsavedChanges(next);
      setForm(next);
      setRecordFilter({ query });
      setFilterQ(query);
      setViewingArchived(false);
      setCommittedRowLedger(response, next.id, next.rowRevision);
      ws.rememberRecord(profile, table, target);
      setActive(0);
      setEditing(false);
    } catch (e: any) { if (loadGeneration === loadGenerationRef.current) setError(translateError(e)); }
    finally { if (loadGeneration === loadGenerationRef.current) setBusy(false); }
  }

  async function handlePrevNext(dir: -1 | 1) {
    setSaveConfirmation(null);
    if (!form || !profile || !table) return;
    if (viewingArchived) { setError(tr("msg-archived-versions-are-read-only-and-cannot-use-record-n")); return; }
    if (form.hasUnsavedChanges) { setError(tr("msg-unsaved-changes-save-or-discard-first")); return; }
    if (recordFilter) {
      const offset = form.id ? form.currentPosition - 1 + dir : dir < 0 ? form.totalCount - 1 : 0;
      if (offset < 0 || offset >= form.totalCount) return;
      await loadFilteredRecord(recordFilter.query, offset);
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
          const last: any = await api.getLastRecord(profile, table, navigationMode);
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
            carryRules: { ...form.carryRules },
            quantityLedgerFields: new Set(form.quantityLedgerFields),
            serverOwnedFields: new Set(form.serverOwnedFields),
            referenceDisplayFields: new Set(form.referenceDisplayFields),
            childReferenceFields: new Set(form.childReferenceFields),
            id,
            rowRevision: Number(data.row_revision ?? data.rowRevision ?? row?.row_revision ?? 0),
            totalCount: lastBounds.total,
            currentPosition: lastBounds.current,
          };
          next.resolvedLinks = recordResolvedLinks(last);
          syncBaseline(next);
          await hydrateLinks(next);
          recomputeUnsavedChanges(next);
          setForm(next);
          setViewingArchived(false);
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
    setBusy(true);
    setError("");
    try {
      const r: any = await api.getAdjacentRecord(profile, table, form.id, dir, navigationMode, form.currentPosition);
      const data: Record<string, string> = r.row?.data ?? r.data ?? {};
      if (!data || Object.keys(data).length === 0) {
        if (dir > 0) {
          const bounds = navigationBounds(r, { current: form.currentPosition, total: form.totalCount });
          const next: FormStateShape = {
            ...form,
            values: [...form.values],
            baselineValues: [...form.baselineValues],
            stickyValues: { ...form.stickyValues },
            lastRowValues: { ...form.lastRowValues },
            linkDisplayMap: { ...form.linkDisplayMap },
            carryRules: { ...form.carryRules },
            quantityLedgerFields: new Set(form.quantityLedgerFields),
            serverOwnedFields: new Set(form.serverOwnedFields),
            referenceDisplayFields: new Set(form.referenceDisplayFields),
            childReferenceFields: new Set(form.childReferenceFields),
            totalCount: bounds.total,
            currentPosition: bounds.current,
          };
          beginNewRow(next);
          clearCommittedRowLedger();
          setForm(next);
          setViewingArchived(false);
          setEditing(true);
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
        carryRules: { ...form.carryRules },
        quantityLedgerFields: new Set(form.quantityLedgerFields),
        serverOwnedFields: new Set(form.serverOwnedFields),
        referenceDisplayFields: new Set(form.referenceDisplayFields),
        childReferenceFields: new Set(form.childReferenceFields),
        id: nextId,
        rowRevision: Number(data.row_revision ?? data.rowRevision ?? 0),
        totalCount: bounds.total,
        currentPosition: bounds.current,
      };
      next.resolvedLinks = recordResolvedLinks(r);
      syncBaseline(next);
      await hydrateLinks(next);
      recomputeUnsavedChanges(next);
      setForm(next);
      setViewingArchived(false);
      setCommittedRowLedger(r, next.id, next.rowRevision);
      ws.rememberRecord(profile, table, next.id);
      setActive(0);
      setEditing(false);
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  async function applyRecordFilter() {
    const query = normalizeRecordFilterQuery(filterQ);
    if (!query || !profile || !table || !form) return;
    if (form.hasUnsavedChanges) { setError(tr("msg-unsaved-changes-save-or-discard-before-changing-the-fil")); return; }
    await loadFilteredRecord(query, 0);
  }

  function clearRecordFilter() {
    if (!form || form.hasUnsavedChanges) { setError(tr("msg-unsaved-changes-save-or-discard-before-clearing-the-fil")); return; }
    setRecordFilter(null);
    setFilterQ("");
    void loadRecord(form.id || undefined);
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
      await api.deleteRecord(profile, table, recordId, form?.rowRevision ?? 0);
      setConfirmDelete(false);
      await loadRecord();
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive() {
    if (!recordId) return;
    if (!recordAccess.canArchive) { setConfirmArchive(false); setError(tr("record-permission-archive-required")); return; }
    const blocked = archiveGuard({ viewingArchived, dirty: !!form?.hasUnsavedChanges });
    if (blocked) { setConfirmArchive(false); setError(blocked); return; }
    setBusy(true);
    try {
      const response: any = await api.archiveRecord(profile, table, recordId, form?.rowRevision ?? 0);
      setConfirmArchive(false);
      setViewingArchived(true);
      setArchivedVersion(normalizeRecordVersion(response?.archived_version ?? response?.archivedVersion));
      setEditing(false);
      setLinkPickerOpen(false);
      setConfirmDelete(false);
      setConflictState(null);
      setConflictReady(false);
      toast.success(tr("gui-archived"));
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
    if (formRef.current?.hasUnsavedChanges) clearDraft(formRef.current);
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

  function startNewRow(current: FormStateShape) {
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
      carryRules: { ...current.carryRules },
      quantityLedgerFields: new Set(current.quantityLedgerFields),
      serverOwnedFields: new Set(current.serverOwnedFields),
      referenceDisplayFields: new Set(current.referenceDisplayFields),
      childReferenceFields: new Set(current.childReferenceFields),
    };
    beginNewRow(next);
    clearCommittedRowLedger();
    setForm(next);
    setViewingArchived(false);
    const firstEditable = firstEditableField(
      next.fields.map((field, index) => ({ computed: field.isComputed, filterLocked: isFilterLockedField(next, index) })),
    ) ?? 0;
    setActive(firstEditable);
    pendingFieldEditorRef.current = firstEditable;
    setEditing(true);
  }

  function handleGoToDefinition(view: FieldView) {
    if (!form) return;
    const field = form.fields[view.index];
    const directory = companyDirectory(field?.linkTargetTable);
    if (field && directory !== undefined && (!form.values[view.index] || form.companyQueries?.[field.dataKey])) {
      ws.openRecordBuffer(profile, manualCompanies(directory), true);
      return;
    }
    if (field?.childReference && form.id) {
      const child = field.childReference;
      const mappings = form.carryTransfers?.[`child:${child.table}/${child.column}`] ?? {};
      try {
        ws.openRecordBuffer(profile, child.table, true, {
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
      const mappings = form.carryTransfers?.[`link:${t}/${field.dataKey}`] ?? {};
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
    disabled={busy || editing || dirty || gridDirty || viewingArchived}
    onBusyChange={(saving) => { setBusy(saving); ws.updateRecordBuffer(buffer.key, { saving }); }}
    onReload={async (id) => { if (!formRef.current?.hasUnsavedChanges && !gridDirty) { setViewMode("form"); await loadRecord(id ?? (formRef.current?.id || undefined)); } }}
    onProfilePeriod={setAccountingPeriodState}
    onNewOpening={() => { const current = formRef.current; if (current && !current.hasUnsavedChanges && !gridDirty) { setViewMode("form"); startNewRow(current); } }}
    onReturn={leaveRecord}
  />;

  if (!table) {
    return (
      <PageLayout>
        <div className="text-sm text-muted-foreground">{tr("msg-no-table-selected")}<Button variant="link" onClick={() => nav("/tables")}>{tr("td-choose-table")}</Button></div>
      </PageLayout>
    );
  }

  if (form && buffer.accountingContext?.kind === "transfer" && !editing && !dirty && !gridDirty) {
    const targetIndex = form.fields.findIndex((field) => field.dataKey === accountingTable?.targetPeriodColumn);
    const targetPeriodId = targetIndex >= 0 ? form.values[targetIndex] : "";
    if (!form.id || targetPeriodId !== (accountingPeriod?.id ?? buffer.accountingContext.periodId)) return <PageLayout>
      <PageHeader title={table} />
      {accountingTools}
      <p className={uiText.help}>{tr("accounting-select-matching-transfer")}</p>
    </PageLayout>;
  }

  if (viewMode === "grid") {
    return (
      <PageLayout>
        <div className="sticky top-10 z-20 flex min-w-0 flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 shadow-sm backdrop-blur">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="-ml-1 h-7 w-7 shrink-0"
            onClick={() => leaveRecord("/tables")}
            aria-label={tr("gui-back-to-tables")}
          >
            <ArrowLeft />
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-semibold tracking-tight">{table}</h1>
            <p className="truncate text-xs text-muted-foreground">{profile}</p>
          </div>
          {gridDirty && (
            <span className="text-xs font-medium text-warning-text">
              {tr("record-unsaved-grid")}
            </span>
          )}
          <div
            className="inline-flex rounded-md border bg-muted p-0.5"
            aria-label={tr("record-view-label")}
          >
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 rounded-sm px-3"
              onClick={() => setRecordView("form")}
            >
              {tr("record-view-form")}
            </Button>
            <Button type="button" size="sm" className="h-7 rounded-sm px-3" aria-current="page">
              {tr("record-view-grid")}
            </Button>
          </div>
        </div>
        {accountingTools}
        <Suspense fallback={<LoadingStatus className="p-6" label={tr("app-loading")} />}>
        <RecordGridView
          profile={profile}
          table={table}
          openedRecordId={recordId}
          onDirtyChange={setGridDirty}
          onSaveStateChange={handleSaveStateChange}
          canInsert={recordAccess.canInsert && !busy && (!(accountingTable?.kind === "posting" || accountingTable?.kind === "transfer") || accountingPeriod?.status === PERIOD_OPEN)}
          canUpdate={recordAccess.canUpdate && !busy && (!(accountingTable?.kind === "posting" || accountingTable?.kind === "transfer") || accountingPeriod?.status === PERIOD_OPEN)}
          bufferKey={buffer.key}
          onOpenForm={(id) => {
            setViewMode("form");
            nav("/record?view=form", { replace: true });
            void loadRecord(id);
          }}
        />
        </Suspense>
      </PageLayout>
    );
  }

  if (!form) {
    return (
      <PageLayout>
        {accountingTools}
        <div className="text-sm text-muted-foreground">{busy ? tr("msg-loading-form") : tr("msg-no-record-loaded")}</div>
        {error && (
          <ErrorAlert descriptionClassName="whitespace-pre-wrap break-words text-xs">{error}</ErrorAlert>
        )}
      </PageLayout>
    );
  }

  const positionText = viewingArchived
    ? archivedVersion
      ? tr("dynamic-v-archivedversion", { archivedVersion })
      : tr("gui-archived")
    : navigationMode === "position" && !exactPositionKnown
    ? `—/${form.totalCount}`
    : `${form.currentPosition}/${form.totalCount}`;
  const filterPositionText = recordFilter
    ? form.id
      ? tr("record-filter-position", { position: form.currentPosition, count: form.totalCount })
      : tr("record-filter-new-row", { count: form.totalCount })
    : "";
  const titleText = form?.activeFilter ? tr("record-title-filtered", { table }) : (table ?? "");
  const navigationDisabled = viewingArchived || busy || form.hasUnsavedChanges;
  const positionUnavailable = navigationMode === "position" && !exactPositionKnown;
  const previousRecordDisabled = navigationDisabled || (recordFilter
    ? form.totalCount === 0 || (form.id ? form.currentPosition <= 1 : false)
    : positionUnavailable || (!form.id && form.currentPosition <= 1));
  const nextRecordDisabled = navigationDisabled || (recordFilter
    ? form.totalCount === 0 || (form.id ? form.currentPosition >= form.totalCount : false)
    : positionUnavailable || !form.id);


  return (
    <PageLayout>
      {accountingTools}
      <SalesRecordTools form={form} disabled={busy || editing || dirty || gridDirty || viewingArchived}
        onBusyChange={(saving) => { setBusy(saving); ws.updateRecordBuffer(buffer.key, { saving }); }}
        onReload={async () => { if (!formRef.current?.hasUnsavedChanges && !gridDirty) await loadRecord(formRef.current?.id || undefined); }} />
      {reportReturn?.profile === profile && typeof reportReturn.path === "string" && reportReturn.path.startsWith("/analytics?report=") && typeof reportReturn.title === "string" && <Button variant="outline" onClick={() => leaveRecord(-1)}><ArrowLeft />{tr("reports-back-report", { report: reportReturn.title })}</Button>}
      <div className={`sticky top-10 z-20 mx-auto rounded-lg border bg-card px-3 py-1.5 shadow-sm backdrop-blur ${tableHasLedger ? "" : "max-w-[80rem]"}`}>
        <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto">
          <Button
            type="button"
            tabIndex={editing ? -1 : undefined}
            variant="ghost"
            size="icon-sm"
            className="-ml-1 h-7 w-7 shrink-0"
            onClick={() => leaveRecord("/tables")}
            aria-label={tr("gui-back-to-tables")}
          >
            <ArrowLeft />
          </Button>
          <div className="mr-1 flex min-w-0 max-w-64 flex-1 items-baseline gap-2">
            <h1 className="min-w-0 truncate text-base font-semibold tracking-tight">{titleText}</h1>
            <span className="hidden truncate text-xs text-muted-foreground sm:inline">{profile}</span>
          </div>
          <Button
            type="button"
            tabIndex={editing ? -1 : undefined}
            variant="outline"
            size="sm"
            className="h-7"
            disabled={previousRecordDisabled}
            onClick={() => handlePrevNext(-1)}
          >
            <ArrowLeft />
            {" "}
            <span className="hidden sm:inline ml-1">{tr("gui-prev")}</span>
          </Button>
          <Button
            type="button"
            tabIndex={editing ? -1 : undefined}
            variant="outline"
            size="sm"
            className="h-7"
            disabled={nextRecordDisabled}
            onClick={() => handlePrevNext(1)}
          >
            <span className="hidden sm:inline mr-1">{tr("gui-next")}</span>
            {" "}
            <ArrowRight />
          </Button>
          <span className="w-28 shrink-0 truncate px-1 text-center font-mono text-xs text-muted-foreground tabular-nums"
            title={recordFilter ? filterPositionText : positionText}>
            {recordFilter ? filterPositionText : positionText}
          </span>
          <Button
            type="button"
            tabIndex={editing ? -1 : undefined}
            variant="ghost"
            size="sm"
            className="h-7"
            onClick={() => setToolsOpen((v) => !v)}
          >
            <span className="grid">
              <span aria-hidden="true" className="invisible col-start-1 row-start-1">{tr("msg-hide")}</span>
              <span aria-hidden="true" className="invisible col-start-1 row-start-1">{tr("gui-more")}</span>
              <span className="col-start-1 row-start-1">{toolsOpen ? tr("msg-hide") : tr("gui-more")}</span>
            </span>
          </Button>
          <span
            role="status"
            className={`min-w-0 flex-1 truncate text-right text-xs ${saveConfirmation && !busy ? "font-medium text-success-text" : dirty ? "text-warning-text" : "text-muted-foreground"}`}
            title={busy ? tr("gui-working") : saveConfirmation ? `${tr("gui-saved")}${saveConfirmation === "new" ? ` · ${tr("record-grid-new-row")}` : ""}` : dirty ? tr("gui-unsaved") : recordFilter ? tr("msg-filtered") : undefined}
          >
            {busy ? tr("gui-working") : saveConfirmation ? <>{tr("gui-saved")}{saveConfirmation === "new" ? ` · ${tr("record-grid-new-row")}` : ""}</> : dirty ? tr("gui-unsaved") : recordFilter ? tr("msg-filtered") : ""}
          </span>
          <div className="relative ml-auto grid shrink-0 items-center">
            {viewingArchived && (
              <span className="absolute inset-x-0 truncate text-right text-xs font-medium text-warning-text">
                {tr("gui-archived")}
                {archivedVersion ? tr("dynamic-v-archivedversion", { archivedVersion: archivedVersion }) : ""}
                {" "}
                {tr("msg-read-only")}
              </span>
            )}
              <div aria-hidden={viewingArchived || editing} className={`col-start-1 row-start-1 grid grid-cols-2 gap-1.5 ${viewingArchived || editing ? "invisible" : ""}`}>
                <Button
                  type="button"
                  size="sm"
                  className="h-7 transition-none"
                  disabled={busy || (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert)}
                  title={form.id
                    ? (!recordAccess.canUpdate ? tr("record-permission-update-required") : undefined)
                    : (!recordAccess.canInsert ? tr("record-permission-insert-required") : undefined)}
                  onClick={enterEditMode}
                >
                  {tr("gui-edit")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 transition-none"
                  disabled={busy || !recordAccess.canInsert}
                  title={!recordAccess.canInsert ? tr("record-permission-insert-required") : undefined}
                  onClick={() => startNewRow(form)}
                >
                  {tr("gui-new")}
                </Button>
              </div>
              <div aria-hidden={viewingArchived || !editing} className={`col-start-1 row-start-1 grid grid-cols-2 gap-1.5 ${viewingArchived || !editing ? "invisible" : ""}`}>
                <Button
                  type="button"
                  tabIndex={-1}
                  size="sm"
                  variant="ghost"
                  className="h-7 transition-none"
                  disabled={busy}
                  onClick={discardInline}
                >
                  <span className="grid">
                    <span aria-hidden="true" className="invisible col-start-1 row-start-1">{tr("common-discard")}</span>
                    <span aria-hidden="true" className="invisible col-start-1 row-start-1">{tr("common-cancel")}</span>
                    <span className="col-start-1 row-start-1">{dirty ? tr("common-discard") : tr("common-cancel")}</span>
                  </span>
                </Button>
                <Button
                  type="button"
                  tabIndex={-1}
                  size="sm"
                  className="h-7 transition-none"
                  disabled={busy || !dirty || (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert)}
                  title={form.id
                    ? (!recordAccess.canUpdate ? tr("record-permission-update-required") : undefined)
                    : (!recordAccess.canInsert ? tr("record-permission-insert-required") : undefined)}
                  onClick={() => handleSave()}
                >
                  {tr("common-save")}
                </Button>

              </div>
          </div>
        </div>
      </div>

      {tableHasLedger && editing && !viewingArchived && <div className="flex justify-end">
        <RecordConversionDialog key={`${form.id}:${form.rowRevision}`} profile={profile} table={table} recordId={form.id}
          disabled={busy || !!mutationGuard || (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert)}
          saveError={error} onSave={handleSave} />
      </div>}

      {(table === "currency_revaluation_rules" || form.fields.some((field) => field.dataType === "account_currency")) && (
        <div className="border-b px-4 py-3 text-sm text-muted-foreground">
          {tr(table === "currency_revaluation_rules" ? "accounting-fx-rules-help" : "accounting-fx-account-help")}
        </div>
      )}

      {!viewingArchived && (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert) && (
        <Alert className="border-warning/30 bg-warning-surface text-warning-surface-foreground">
          <AlertDescription className="text-xs">
            {form.id ? tr("record-permission-update-required") : tr("record-permission-insert-required")}
          </AlertDescription>
        </Alert>
      )}

      {newerLinkedValues(form).map((link) => (
        <section
          key={link.linkColumn}
          className="rounded-lg border border-warning/30 bg-warning-surface text-warning-surface-foreground p-3 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium">{tr("record-link-newer", { link: link.linkColumn })}</h2>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || editing || dirty || viewingArchived || !!mutationGuard || !recordAccess.canUpdate}
              onClick={() => void acceptLinkedVersion(link.linkColumn, link.id, link.version)}
            >
              {tr("record-link-accept")}
            </Button>
          </div>
          <p className={uiText.hint}>{tr("record-link-snapshot-hint")}</p>
          <Table>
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

      {!viewingArchived && recoverableDrafts.map((draft) => (
        <Alert key={draft.recordId} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <div>
            <AlertTitle className="text-xs">{tr("gui-restore-draft")}</AlertTitle>
            <AlertDescription className="text-xs">
              {tr("msg-a-locally-saved")}
              {isNewRecordDraftId(draft.recordId) ? tr("record-grid-new-row") : tr("dynamic-row-recordid", { recordId: draft.recordId })}
              {" "}
              {tr("msg-draft-is-available")}
            </AlertDescription>
          </div>
          <div className="flex gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7"
              onClick={() => discardRecoverableDraft(draft)}
            >
              {tr("common-discard")}
            </Button>
            <Button type="button" size="sm" className="h-7" onClick={() => restoreDraft(draft)}>
              {tr("gui-restore")}
            </Button>
          </div>
        </Alert>
      ))}

      {toolsOpen && (
        <div className={`mx-auto rounded-lg border bg-muted p-2 flex flex-wrap gap-1.5 ${tableHasLedger ? "" : "max-w-[80rem]"}`}>
          <div
            className="inline-flex shrink-0 rounded-md border bg-background p-0.5"
            aria-label={tr("record-view-label")}
          >
            <Button type="button" size="sm" className="h-7 rounded-sm px-3" aria-current="page">
              {tr("record-view-form")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 rounded-sm px-3"
              onClick={() => setRecordView("grid")}
            >
              {tr("record-view-grid")}
            </Button>
          </div>
          <div className="flex flex-1 min-w-[180px] gap-1.5">
            <Input
              tabIndex={editing ? -1 : undefined}
              value={filterQ}
              onChange={(e) => setFilterQ(e.target.value)}
              placeholder={tr("gui-search-backed-filter")}
              className="h-7 flex-1"
              onKeyDown={(e) => {
                if (e.key === "Enter") void applyRecordFilter();
              }}
            />
            <Button
              type="button"
              tabIndex={editing ? -1 : undefined}
              size="sm"
              className="h-7"
              disabled={!filterQ.trim() || busy || dirty}
              onClick={() => void applyRecordFilter()}
            >
              {tr("gui-filter")}
            </Button>
            {recordFilter && (
              <Button
                type="button"
                tabIndex={editing ? -1 : undefined}
                size="sm"
                variant="ghost"
                className="h-7"
                disabled={busy || dirty}
                onClick={clearRecordFilter}
              >
                {tr("grants-clear")}
              </Button>
            )}
          </div>
          <div className="ml-auto flex gap-1.5">
            {!viewingArchived && (
              <Button
                type="button"
                tabIndex={editing ? -1 : undefined}
                size="sm"
                variant="outline"
                className="h-7"
                disabled={busy || !recordId || confirmArchive || !!archiveBlockedReason || !recordAccess.canArchive}
                title={!recordAccess.canArchive ? tr("record-permission-archive-required") : archiveBlockedReason ?? undefined}
                onClick={() => {
                  if (archiveBlockedReason) {
                    setError(archiveBlockedReason);
                    return;
                  }
                  setConfirmArchive(true);
                }}
              >
                {tr("gui-archive")}
              </Button>
            )}
            {!viewingArchived && (
              <Button
                type="button"
                tabIndex={editing ? -1 : undefined}
                size="sm"
                variant="destructive"
                className="h-7"
                disabled={busy || dirty || !recordId || confirmDelete || !recordAccess.canDelete}
                title={!recordAccess.canDelete
                  ? tr("record-permission-delete-required")
                  : dirty ? tr("msg-save-or-discard-the-draft-before-deleting-this-record") : undefined}
                onClick={() => setConfirmDelete(true)}
              >
                {tr("td-tab-delete")}
              </Button>
            )}
          </div>
        </div>
      )}

      {error && (
        <ErrorAlert descriptionClassName="whitespace-pre-wrap break-words text-xs">{error}</ErrorAlert>
      )}

      {conflictReady && !viewingArchived && (
        <Alert className="flex flex-wrap items-center justify-between gap-2 border-warning/30 bg-warning-surface text-warning-surface-foreground py-2">
          <div className="text-xs">
            <AlertTitle className="text-xs">{tr("gui-draft-rebased")}</AlertTitle>
            <AlertDescription className="text-xs text-warning-surface-foreground">
              {tr("gui-your-choices-are-ready-against-the-latest-server-versio")}
            </AlertDescription>
          </div>
          <Button
            type="button"
            tabIndex={editing ? -1 : undefined}
            size="sm"
            className="h-7"
            disabled={busy}
            onClick={() => {
              setConflictReady(false);
              void handleSave();
            }}
          >
            {tr("gui-retry-save")}
          </Button>
        </Alert>
      )}

      {confirmDelete && !viewingArchived && (
        <Alert
          variant="destructive"
          className="flex flex-wrap items-center justify-between gap-2 py-2"
        >
          <div className="text-xs">
            <AlertTitle className="text-xs">
              {tr("msg-delete-record")}
              {recordId}
              {" "}
              {tr("msg-permanently")}
            </AlertTitle>
            <AlertDescription className="text-xs">{tr("gui-this-cannot-be-undone")}</AlertDescription>
          </div>
          <div className="flex gap-1.5">
            <Button
              type="button"
              autoFocus
              variant="outline"
              size="sm"
              className="h-7 [@media(pointer:coarse)]:min-h-10"
              onClick={() => setConfirmDelete(false)}
            >
              {tr("gui-keep")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="h-7 [@media(pointer:coarse)]:min-h-10"
              disabled={busy || dirty}
              onClick={handleDelete}
            >
              {tr("td-tab-delete")}
            </Button>
          </div>
        </Alert>
      )}
      {confirmArchive && !viewingArchived && (
        <Alert className="flex flex-wrap items-center justify-between gap-2 border-warning/30 bg-warning-surface text-warning-surface-foreground py-2">
          <div className="text-xs">
            <AlertTitle className="text-xs">{tr("msg-archive-version")}{recordId}?</AlertTitle>
            <AlertDescription className="text-xs text-warning-surface-foreground">
              {tr("gui-existing-refs-keep-this-version")}
            </AlertDescription>
          </div>
          <div className="flex gap-1.5">
            <Button
              type="button"
              autoFocus
              variant="outline"
              size="sm"
              className="h-7 [@media(pointer:coarse)]:min-h-10"
              onClick={() => setConfirmArchive(false)}
            >
              {tr("common-cancel")}
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 [@media(pointer:coarse)]:min-h-10"
              disabled={busy}
              onClick={handleArchive}
            >
              {tr("gui-archive")}
            </Button>
          </div>
        </Alert>
      )}

      {tableHasLedger && ledgerFullscreen && (
        <button
          type="button"
          className="fixed inset-0 z-50 bg-overlay/35"
          aria-label={tr("record-ledger-exit-fullscreen")}
          onClick={() => setLedgerFullscreen(false)}
        />
      )}

      {/* Compact property sheet + persistent record/field inspector. */}
      <Card
        data-ledger-fullscreen={ledgerFullscreen || undefined}
        className={`record-form-container mx-auto overflow-hidden rounded-sm shadow-none ${tableHasLedger ? "" : "max-w-[80rem]"}`}
      >
        <CardContent className="p-0">
          {fieldViews.length === 0 ? (
            <Placeholder>
              {busy ? tr("common-loading") : tr("msg-no-fields")}
            </Placeholder>
          ) : (
            <div data-has-ledger={tableHasLedger || undefined} className="record-form-layout grid">
              <section className="record-fields-panel min-w-0">
                {form.id && !pricing.bindings.length && (pricing.history.length > 0 || pricing.historyError) && <SavedPricingHistory pricing={pricing} />}
                {(pricing.setupError || editing && pricing.previewError) && <ErrorAlert>
                  {pricing.setupError || pricing.previewError}
                  <Button type="button" variant="link" onClick={pricing.refresh}>{tr("msg-refresh")}</Button>
                </ErrorAlert>}
                <div className="border-b bg-card px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-card-foreground">
                  {tr("record-inspector-heading")}
                </div>
                <div>
                  {fieldViews.map((f) => {
                    const isActive = f.index === active;
                    return (
                      <div
                        key={f.def.dataKey}
                        data-active={isActive || undefined}
                        onClick={() => {
                          if (fieldEditing !== null && fieldEditing !== f.index) finishFieldEdit();
                          setActive(f.index);
                          if (editing) beginFieldEdit(f);
                        }}
                        onDoubleClick={() => beginFieldEdit(f)}
                        className={`record-field-row group grid cursor-pointer grid-cols-1 text-left ${f.modified ? "border-l-2 border-l-warning" : "border-l-2 border-l-transparent"}`}
                      >
                        <div className="record-field-label flex min-w-0 items-center gap-2 px-3 py-2.5">
                          <div className="min-w-0 flex-1">
                            <div
                              className="truncate text-base leading-tight"
                              title={f.def.originalDisplayName}
                            >
                              {f.def.originalDisplayName}
                              {f.isComputedScript && (
                                <span className="ml-1 font-normal text-muted-foreground">
                                  {tr("gui-auto")}
                                </span>
                              )}
                            </div>
                            {f.filterLocked && (
                              <div className="mt-0.5 text-xs leading-tight text-muted-foreground">
                                {tr("msg-locked")}
                              </div>
                            )}
                          </div>
                          <div className="ml-auto flex shrink-0 items-center gap-1">
                            {f.modified && (
                              <span
                                className="h-1.5 w-1.5 rounded-full bg-warning"
                                title={tr("gui-modified")}
                              />
                            )}
                            {f.diagnostic && (
                              <Tooltip delayDuration={0}>
                                <TooltipTrigger asChild>
                                  <span className="inline-flex h-8 w-8 -my-2 cursor-help items-center justify-center rounded hover:bg-muted">
                                    {f.diagnosticLevel === "warning" ? <TriangleAlert className="h-4 w-4 text-warning-text" /> : <CircleAlert className="h-4 w-4 text-destructive" />}
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent
                                  side="left"
                                  className="max-w-[320px] whitespace-pre-wrap break-words text-xs"
                                >
                                  {f.diagnostic}
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </div>
                        </div>

                        <div className="record-field-value min-w-0 space-y-1.5 px-3 sm:px-4">
                          {fieldEditing === f.index && editing && !viewingArchived && !f.def.isComputed && !f.filterLocked && f.def.catalogReference ? (
                            <div data-record-field-editor>
                              <CatalogReferenceInput value={f.value} choices={catalogReferenceChoices(pricingCatalog.tables, f.def.catalogReference)}
                                onChange={(value) => updateField(f.def.dataKey, value)} label={f.def.originalDisplayName}
                                loading={pricingCatalog.loading} error={pricingCatalog.error} onRefresh={pricingCatalog.refresh} />
                            </div>
                          ) : fieldEditing === f.index && editing && !viewingArchived && !f.def.isComputed && !f.filterLocked && revaluationChoices[f.def.dataType] ? (
                            <Select
                              value={`choice:${f.value}`}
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
                              <SelectContent position="popper" onKeyDown={(event) => event.stopPropagation()}>
                                {revaluationChoices[f.def.dataType].map((choice) => (
                                  <SelectItem key={choice.value} value={`choice:${choice.value}`}>
                                    {tr(choice.labelKey)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : fieldEditing === f.index && editing && !viewingArchived && !f.def.isComputed && !f.filterLocked && f.choices ? (
                            <Select value={`choice:${f.value}`} onValueChange={(value) => updateField(f.def.dataKey, value.slice("choice:".length))}>
                              <SelectTrigger className="w-full min-w-0" aria-label={f.def.originalDisplayName} autoFocus data-record-field-editor>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent position="popper" onKeyDown={(event) => event.stopPropagation()}>
                                {!f.choices.includes(f.value) && <SelectItem value={`choice:${f.value}`} disabled>{f.value || "—"}</SelectItem>}
                                {f.choices.map((value) => <SelectItem key={value} value={`choice:${value}`}>{value || "—"}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          ) : fieldEditing === f.index && editing && !viewingArchived && !f.def.isComputed && !f.filterLocked && f.def.isAccountPath ? (
                            <div className="flex min-w-0 items-center gap-1.5" data-record-field-editor>
                              <AccountPathInput
                                profile={profile}
                                value={displayAccountPath(f.value, f.def.accountPathEncoding)}
                                onChange={(value) => updateField(f.def.dataKey, storeAccountPath(value, f.def.accountPathEncoding))}
                                placeholder={f.def.originalDisplayName}
                                autoFocus
                              />
                            </div>
                          ) : fieldEditing === f.index && editing && !viewingArchived && !f.def.isComputed && !f.filterLocked && f.def.isLink ? (
                            <div className="flex min-w-0 items-center gap-1.5" data-record-field-editor>
                              {companyDirectory(f.def.linkTargetTable) !== undefined ? <CompanyInput
                                key={`${auth.serverId}:${auth.userId}:${buffer.key}:${form.id}:${f.def.dataKey}`}
                                active={isActive}
                                profile={profile}
                                directory={companyDirectory(f.def.linkTargetTable)!}
                                query={form.companyQueries?.[f.def.dataKey]}
                                selectedDisplay={f.linkDisplay ?? f.value}
                                onQuery={(query) => {
                                  updateField(f.def.dataKey, "");
                                  setForm((current) => {
                                    if (!current) return current;
                                    const next = { ...current, companyQueries: { ...current.companyQueries, [f.def.dataKey]: query } };
                                    recomputeUnsavedChanges(next);
                                    return next;
                                  });
                                }}
                                onSelect={(id) => updateLinkField(f.index, id, [])}
                                onCreate={() => ws.openRecordBuffer(profile, manualCompanies(companyDirectory(f.def.linkTargetTable)!), true)}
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
                              />
                              }
                              {f.def.linkTargetTable && companyDirectory(f.def.linkTargetTable) === undefined && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-8 shrink-0 [@media(pointer:coarse)]:min-h-10"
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
                          ) : fieldEditing === f.index && editing && !viewingArchived && !f.def.isComputed && !f.filterLocked && !f.isBoolean ? (
                            <div className="space-y-1.5" data-record-field-editor>
                              <Input
                                value={f.value}
                                onChange={(e) => updateField(f.def.dataKey, e.target.value)}
                                placeholder={f.def.originalDisplayName}
                                className="h-8 text-base md:text-base"
                                type={temporalInputType(f.def.dataType) ?? (f.def.dataType.toLowerCase().includes("decimal") || f.def.dataType.toLowerCase().includes("numeric")
                                  ? "text"
                                  : f.def.dataType.toLowerCase().includes("password") ? "password" : "text")}
                                autoFocus={isActive}
                              />
                            </div>
                          ) : fieldEditing === f.index && editing && !viewingArchived && !f.def.isComputed && !f.filterLocked && f.isBoolean ? (
                            <div className="flex gap-1.5" data-record-field-editor>
                              <Button
                                type="button"
                                autoFocus
                                size="sm"
                                className="h-7 [@media(pointer:coarse)]:min-h-10"
                                variant={f.value === "true" ? "default" : "outline"}
                                onClick={() => updateField(f.def.dataKey, "true")}
                              >
                                {tr("common-yes")}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                className="h-7 [@media(pointer:coarse)]:min-h-10"
                                variant={f.value === "false" ? "default" : "outline"}
                                onClick={() => updateField(f.def.dataKey, "false")}
                              >
                                {tr("common-no")}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 [@media(pointer:coarse)]:min-h-10"
                                onClick={() => updateField(f.def.dataKey, "")}
                              >
                                {tr("grants-clear")}
                              </Button>
                            </div>
                          ) : (
                            <div className={f.def.isLink || f.def.childReference ? "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5" : "flex min-w-0 items-center"}>
                              <div
                                className="record-field-text min-w-0 flex-1 truncate text-base"
                                title={f.linkDisplay ?? f.displayValue}
                              >
                                {form.companyQueries?.[f.def.dataKey] || (f.linkDisplay ?? (f.value === "" && f.displayValue === "—" ? "\u00a0" : f.displayValue))}
                              </div>
                              {(f.def.isLink || (f.def.childReference && form.id)) && (
                                <Button
                                  type="button"
                                  tabIndex={isActive ? (editing ? -1 : undefined) : -1}
                                  aria-hidden={!isActive}
                                  aria-label={tr("gui-open")}
                                  title={tr("gui-open")}
                                  variant="outline"
                                  size="icon-sm"
                                  className={`h-[32px] w-[32px] shrink-0 p-0 ${isActive ? "" : "invisible pointer-events-none"}`}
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
                          {pricing.bindings.filter((binding) => priceColumn(binding) === f.def.dataKey).map((binding) => (
                            <PriceFieldTools key={binding.id} pricing={pricing} binding={binding} row={pricingRow} baseline={pricingBaseline}
                              existing={!!form.id} editing={editing && !viewingArchived} disabled={busy || f.def.isComputed || f.filterLocked}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {tableHasLedger && (
                <aside
                  data-fullscreen={ledgerFullscreen || undefined}
                  className="record-ledger-panel flex min-h-0 flex-col border-t bg-card"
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
                        className="h-8 min-w-[14rem] flex-1 sm:max-w-md"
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
                        className="h-7 w-7"
                        aria-label={ledgerFullscreen ? tr("record-ledger-exit-fullscreen") : tr("record-ledger-fullscreen")}
                        title={ledgerFullscreen ? tr("record-ledger-exit-fullscreen") : tr("record-ledger-fullscreen")}
                        onClick={() => setLedgerFullscreen((open) => !open)}
                      >
                        {ledgerFullscreen ? <Minimize2 /> : <Maximize2 />}
                      </Button>
                    </div>
                  </div>

                  <div className="record-ledger-content min-h-0 flex-1 p-4">
                    {journalLoading ? (
                      <Placeholder className="text-xs">
                        {tr("gui-loading-journal")}
                      </Placeholder>
                    ) : journalError ? (
                      <ErrorAlert descriptionClassName="break-words text-xs">{journalError}</ErrorAlert>
                    ) : ledgerNotPosted ? (
                      <div className="py-10 text-center">
                        <Badge variant="secondary">{tr("gui-not-posted")}</Badge>
                        <p className="mt-2 text-xs text-muted-foreground">
                          {tr("gui-this-committed-row-has-no-journal")}
                        </p>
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

                        <div className="border-y">
                          <div className="grid grid-cols-[minmax(0,1fr)_minmax(6.5rem,auto)_minmax(6.5rem,auto)] gap-3 border-b bg-muted px-2 py-1.5 font-medium text-muted-foreground">
                            <span>{tr("record-ledger-account")}</span>
                            <span className="text-right">{tr("gui-debit")}</span>
                            <span className="text-right">{tr("gui-credit")}</span>
                          </div>
                          <div className="divide-y">
                            {visibleJournalLines.map((line) => {
                              const debit = line.side === tr("gui-debit");
                              const foreignCurrency = !!line.originalCurrency
                              && line.originalCurrency.toUpperCase() !== journalPreview.currency.toUpperCase();
                              const amount = (
                                <div className={`whitespace-nowrap ${uiTable.numericCell}`}>
                                  <div className="font-medium">{line.amount}</div>
                                  {foreignCurrency && (
                                    <div className="text-xs text-muted-foreground">
                                      {line.originalAmount || "—"}
                                      {" "}
                                      {line.originalCurrency}
                                    </div>
                                  )}
                                </div>
                              );
                              return (
                                <div
                                  key={line.id || line.lineNumber}
                                  className="grid grid-cols-[minmax(0,1fr)_minmax(6.5rem,auto)_minmax(6.5rem,auto)] items-center gap-3 px-2 py-1.5"
                                >
                                  <div className="min-w-0">
                                    <div className="truncate font-medium" title={line.account}>
                                      {line.account || tr("msg-no-account")}
                                    </div>
                                    {line.description && (
                                      <div
                                        className="truncate text-xs text-muted-foreground"
                                        title={translateAccountingDescription(line.description)}
                                      >
                                        {translateAccountingDescription(line.description)}
                                      </div>
                                    )}
                                    {/^[1-9]\d*$/.test(line.conversionEvidenceId) && /^[1-9]\d*$/.test(line.conversionTableDefinitionId) && <Button
                                      variant="link" size="sm" className="h-auto p-0 text-xs" disabled={evidenceOpening}
                                      onClick={() => void openConversionEvidence(line.conversionTableDefinitionId, line.conversionEvidenceId)}>
                                      {tr("conversion-open-evidence", { id: line.conversionEvidenceId })}
                                    </Button>}
                                  </div>
                                  <div>{debit ? amount : null}</div>
                                  <div>{debit ? null : amount}</div>
                                </div>
                              );
                            })}
                            {visibleJournalLines.length === 0 && (
                              <div className="py-8 text-center text-muted-foreground">
                                {normalizedLedgerSearch ? tr("record-ledger-no-search-results") : tr("gui-no-active-lines")}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {journalPreview && ledgerMatchesCurrent && !journalLoading && !journalError && (
                    <div className="border-t bg-muted px-6 py-2.5 text-xs tabular-nums">
                      <div className="grid grid-cols-[minmax(0,1fr)_minmax(6.5rem,auto)_minmax(6.5rem,auto)] items-center gap-3">
                        <div className="font-semibold">{tr("record-ledger-total")}</div>
                        <div className="whitespace-nowrap text-right font-semibold">
                          {journalPreview.totalDebit}
                        </div>
                        <div className="whitespace-nowrap text-right font-semibold">
                          {journalPreview.totalCredit}
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between border-t pt-2">
                        <span className="text-muted-foreground">{tr("gui-balance-cd")}</span>
                        <span className="font-semibold">{journalPreview.balance}</span>
                      </div>
                    </div>
                  )}
                </aside>
              )}
            </div>
          )}
        </CardContent>
      </Card>
      <p className="text-center text-xs text-muted-foreground">
        {viewingArchived ? tr("msg-focus-archived-version-is-read-only") : editing ? tr("record-edit-mode-help") : tr("record-read-mode-help")}
      </p>

      <LinkPicker
        open={isActive && editing && !viewingArchived && linkPickerOpen}
        onOpenChange={setLinkPickerOpen}
        fieldName={linkPickerField}
        targetTable={linkPickerTarget}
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
                            variant={conflictState.choices[field.dataKey] === "mine" ? "default" : "outline"}
                            onClick={() => setConflictState((previous) => previous ? { ...previous, choices: { ...previous.choices, [field.dataKey]: "mine" } } : previous)}
                          >
                            {tr("gui-mine")}
                          </Button>
                          <Button
                            size="xs"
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

      {viewingArchived && (
        <Alert className="border-warning/30 bg-warning-surface text-warning-surface-foreground">
          <AlertDescription className="text-xs">{tr("gui-archived-version-read-only")}</AlertDescription>
        </Alert>
      )}
    </PageLayout>
  );
}

export default function RecordPage() {
  const ws = useWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();
  const [openedRecord, setOpenedRecord] = useState<{ key: string; sequence: number } | null>(null);
  const searchOpen = searchParams.get("search") === "1";
  const profile = ws.selectedProfileForTable || ws.selectedProfile;
  const catalogProfile = ws.selectedProfile || profile;
  const searchButtonRef = useRef<HTMLButtonElement>(null);

  function setSearchOpen(open: boolean) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (open) next.set("search", "1"); else next.delete("search");
      return next;
    }, { replace: true });
    if (!open) searchButtonRef.current?.focus();
  }

  function handleRecordOpened(kind: SearchOpenKind) {
    const workspace = useWorkspace.getState();
    const key = workspace.activeRecordBufferKey;
    const target = workspace.recordBuffers.find((buffer) => buffer.key === key);
    const switchToForm = kind === "record" && !target?.dirty && !target?.saving;
    if (switchToForm) setOpenedRecord((current) => ({ key, sequence: (current?.sequence ?? 0) + 1 }));
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("search");
      if (switchToForm) next.set("view", "form");
      return next;
    }, { replace: true });
    searchButtonRef.current?.focus();
  }

  return (
    <PageLayout>
      <Button
        ref={searchButtonRef}
        data-record-search
        variant="outline"
        onClick={() => setSearchOpen(!searchOpen)}
        aria-expanded={searchOpen}
        aria-controls="record-search"
      >
        <Search />
        {tr("nav-search")}
      </Button>
      <div id="record-search" hidden={!searchOpen} onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented && !event.nativeEvent.isComposing && event.keyCode !== 229) {
          event.preventDefault();
          event.stopPropagation();
          setSearchOpen(false);
        }
      }}>
        <RecordSearch key={JSON.stringify([catalogProfile, profile])} profile={profile} catalogProfile={catalogProfile} initialTable={ws.selectedTable} open={searchOpen} onRecordOpened={handleRecordOpened} />
      </div>
      <RecordTabs renderEditor={(buffer, isActive) => (
        <RecordEditor buffer={buffer} isActive={isActive} openedRecord={openedRecord} />
      )} />
    </PageLayout>
  );
}
