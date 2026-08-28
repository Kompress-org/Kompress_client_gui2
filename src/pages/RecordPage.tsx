import { translate as tr } from "@/i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useAuth, useWorkspace, useUi } from "@/stores/app";
import { LinkPicker, WorkspacePicker } from "@/components/picker/LinkPicker";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowLeft, ArrowRight, TriangleAlert, CircleAlert, Focus, Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { diagnosticsFor, semanticKindFor, dataFactsFor, parseDecimalExact } from "@/lib/forms/semantics";
import {
  type FieldDefinition,
  type FormStateShape,
  createEmptyFormState,
  syncBaseline,
  recomputeUnsavedChanges,
  setFieldValue,
  beginNewRow,
  nextRowFromCommitted,
  pendingLinkHydrations,
  applyLinkHydration,
  resolveGoToDefinition,
  isFilterLockedField,
} from "@/lib/forms/state";
import { type FormTableScript, formScriptsFromResponse, clearDependentScriptFields } from "@/lib/forms/scripts";
import { buildFormValidationSet, validateFieldValue, validateFormBeforeSave, getValidationWarning, type FieldValidation } from "@/lib/forms/validation";
import { adjacentRecordNavigation, exactRecordNavigation, exactRecordTarget, isLegacyNavigationLookupError, navigationBoundsFromResponse, normalizeRecordId, normalizeRecordVersion, type ExactRecordTarget } from "@/lib/forms/openExactRecord";
import { applyStaleSaveReview, reviewStaleSave, type ConflictChoice, type StaleSaveReview } from "@/lib/forms/conflict";
import { adjacentEditableField, firstEditableField, recordKeyboardIntent } from "@/lib/forms/keyboard";
import { filteredNavigationTarget, normalizeRecordFilterQuery, normalizeRecordFilterResponse } from "@/lib/forms/recordFilter";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { canPreviewJournal, journalIdFromRecordResponse, normalizeJournalResponse, recordLedgerKey, type JournalPreview, type RecordLedgerIdentity } from "@/lib/forms/journalPreview";
import { DRAFT_SNAPSHOT_VERSION, NEW_RECORD_DRAFT_ID, readDraftSnapshot, removeDraftSnapshot, writeDraftSnapshot, type DraftSnapshot } from "@/lib/forms/draftSnapshot";
import { archiveGuard, recordMutationGuard } from "@/lib/forms/recordArchivePolicy";
import { assessSearchHit, responseMatchesSearchHit } from "@/lib/forms/searchHit";
import { buildRecordFieldDefinitions } from "@/lib/forms/recordFields";
import { RecordGridView } from "@/components/records/grid/RecordGridView";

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
};

type NavigationMode = "id" | "position";
type RecordViewMode = "form" | "grid";
type ActiveRecordFilter = { query: string; ids: string[]; totalCount: number; limited: boolean };
const FILTER_RESULT_LIMIT = 2000;

type RecordCommandError = {
  kind?: string;
  code?: string;
  message?: string;
};

type ConflictState = {
  recordId: string;
  review: StaleSaveReview;
  choices: Partial<Record<string, ConflictChoice>>;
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

export default function RecordPage() {
  const ws = useWorkspace();
  const ui = useUi();
  const setUiStatus = useUi((state) => state.setStatus);
  const auth = useAuth();
  const nav = useNavigate();

  const table = ws.selectedTable;
  const profile = ws.selectedProfileForTable || ws.selectedProfile;
  const initialView = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("view") === "grid" ? "grid" : "form";
  const [viewMode, setViewMode] = useState<RecordViewMode>(initialView);
  const [gridDirty, setGridDirty] = useState(false);
  const [navigationMode, setNavigationMode] = useState<NavigationMode>("id");
  const [navigationConfigPath, setNavigationConfigPath] = useState("");

  const [form, setForm] = useState<FormStateShape | null>(null);
  const [tableScripts, setTableScripts] = useState<FormTableScript[]>([]);
  const tableScriptsRef = useRef<FormTableScript[]>([]);
  tableScriptsRef.current = tableScripts;
  const [fieldValidations, setFieldValidations] = useState<Array<FieldValidation | null>>([]);
  const fieldValidationsRef = useRef<Array<FieldValidation | null>>([]);
  fieldValidationsRef.current = fieldValidations;

  const [active, setActive] = useState(0);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [filterQ, setFilterQ] = useState("");
  const [recordFilter, setRecordFilter] = useState<ActiveRecordFilter | null>(null);
  const [showPreview, setShowPreview] = useState<null | "ledger">(null);
  const [committedLedger, setCommittedLedger] = useState<RecordLedgerIdentity | null>(null);
  const [journalPreview, setJournalPreview] = useState<JournalPreview | null>(null);
  const [journalLoading, setJournalLoading] = useState(false);
  const [journalError, setJournalError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkPickerField, setLinkPickerField] = useState("");
  const [linkPickerTarget, setLinkPickerTarget] = useState("");
  const [workspacePickerOpen, setWorkspacePickerOpen] = useState(false);
  const [viewingArchived, setViewingArchived] = useState(false);
  const [archivedVersion, setArchivedVersion] = useState<number | null>(null);
  const [exactPositionKnown, setExactPositionKnown] = useState(true);
  const [pendingExactOpen, setPendingExactOpen] = useState<ExactRecordTarget | null>(null);
  const [conflictState, setConflictState] = useState<ConflictState | null>(null);
  const [conflictReady, setConflictReady] = useState(false);
  const [recoverableDrafts, setRecoverableDrafts] = useState<DraftSnapshot[]>([]);

  const formRef = useRef<FormStateShape | null>(null);
  formRef.current = form;
  const loadGenerationRef = useRef(0);
  const journalRequestRef = useRef(0);
  const pendingNewRowRef = useRef("");
  const autocompleteValidationRef = useRef(0);

  const recordId = form ? (form.id ? String(form.id) : "") : "";
  const dirty = !!form?.hasUnsavedChanges;
  const mutationGuard = recordMutationGuard({ viewingArchived });
  const archiveBlockedReason = archiveGuard({ viewingArchived, dirty });

  const handleGridDirtyChange = useCallback((nextDirty: boolean) => setGridDirty(nextDirty), []);

  function setRecordView(nextView: RecordViewMode) {
    if (nextView === viewMode) return;
    const hasUnsaved = viewMode === "grid" ? gridDirty : dirty;
    if (!confirmDiscardUnsavedChanges(hasUnsaved)) return;
    if (viewMode === "form" && form) {
      clearDraft(form);
      setEditing(false);
      if (form.hasUnsavedChanges) void loadRecord(form.id || undefined);
    }
    setViewMode(nextView);
    nav(`/record?view=${nextView}`, { replace: true });
  }

  function draftIdentity(target: FormStateShape): { profile: string; table: string; recordId: string } {
    return { profile: target.profileName, table: target.tableName, recordId: target.id || NEW_RECORD_DRAFT_ID };
  }

  function clearDraft(target: FormStateShape) {
    removeDraftSnapshot(localStorage, draftIdentity(target));
    setRecoverableDrafts((previous) => previous.filter((draft) => draft.recordId !== (target.id || NEW_RECORD_DRAFT_ID)));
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
    setShowPreview(null);
  }

  useEffect(() => {
    document.documentElement.setAttribute("data-dirty", dirty ? "true" : "false");
    return () => document.documentElement.setAttribute("data-dirty", "false");
  }, [dirty]);

  useEffect(() => {
    if (!form?.hasUnsavedChanges) return;
    const timer = window.setTimeout(() => {
      const keys = snapshotFieldKeys(form);
      const saved = writeDraftSnapshot(localStorage, {
        version: DRAFT_SNAPSHOT_VERSION,
        ...draftIdentity(form),
        fieldKeys: keys,
        values: keyedValues(form, form.values, keys),
        baselineValues: keyedValues(form, form.baselineValues, keys),
        rowRevision: form.rowRevision,
        stickyValues: Object.fromEntries(Object.entries(form.stickyValues).filter(([key, value]) => keys.includes(key) && typeof value === "string")),
        lastRowValues: Object.fromEntries(Object.entries(form.lastRowValues).filter(([key, value]) => keys.includes(key) && typeof value === "string")),
      });
      if (saved) setUiStatus(tr("ui-draft-saved-locally"));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [form, setUiStatus]);

  const [autocompleteSuggestions, setAutocompleteSuggestions] = useState<any[]>([]);
  const [autocompleteLoading, setAutocompleteLoading] = useState(false);
  const [autocompleteHighlight, setAutocompleteHighlight] = useState<number | null>(null);

  async function hydrateLinks(next: FormStateShape) {
    const pendings = pendingLinkHydrations(next);
    for (const p of pendings) {
      try {
        const res: any = await api.getRecord(profile, p.tableName, p.id);
        const data: Record<string, string> = res.row?.data ?? res.data ?? {};
        const parts: string[] = res.row_display_values ?? res.rowDisplayValues ?? Object.values(data).slice(0, 2).map(String);
        applyLinkHydration(next, p.fieldIndex, parts.length ? parts : [p.id], p.id);
        for (let i = 0; i < next.fields.length; i++) {
          const dk = next.fields[i].dataKey;
          if (dk.startsWith(`__link_display_${next.fields[p.fieldIndex].dataKey}_`)) {
            const pos = Number(dk.split("_").pop() ?? "0");
            next.values[i] = parts[pos] ?? "";
          }
        }
      } catch {
        // leave as bare id — same as TUI fallback
      }
    }
  }

  async function loadRecord(exact?: string | ExactRecordTarget) {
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
    clearCommittedRowLedger();
    try {
      const loadSelectedRecord = async () => {
        if (requestedVersion) return api.getRecordVersion(profile, table, exactRecordId!, requestedVersion);
        if (!exactRecordId) return api.getLastRecord(profile, table, navigationMode);
        try {
          return await api.getRecordForNavigation(profile, table, exactRecordId, navigationMode);
        } catch (error) {
          if (!isLegacyNavigationLookupError(error)) throw error;
          return api.getRecord(profile, table, exactRecordId);
        }
      };
      const [loaded, structure, details, scriptsRes, validationRes, visibleRecordCount, navigationSummary] = await Promise.all([
        loadSelectedRecord(),
        api.getTableStructure(profile, table).catch(() => ({ columns: [] }) as any),
        api.getProfileDetails(profile).catch(() => null as any),
        api.getTableScripts(profile, table).catch(() => ({ scripts: [] }) as any),
        api.getTableValidation(profile, table).catch(() => ({ fields: [] }) as any),
        navigationMode === "position" ? api.getRecordCount(profile, table).catch(() => null) : Promise.resolve(null),
        exactRecordId && !requestedVersion ? api.getLastRecord(profile, table, navigationMode).catch(() => null) : Promise.resolve(null),
      ]);
      if (loadGeneration !== loadGenerationRef.current) return;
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
          if (beh?.generated_from?.includes(".")) next.serverOwnedFields.add(idx);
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
      if (tableDetail?.global) {
        next.isGlobal = true;
        next.ownerProfile = tableDetail.profile_name ?? tableDetail.profileName ?? profile;
      }
      // carry is configured on Tables → Settings only — just load; no inline editing here
      try {
        const key = `form_nav:${next.ownerProfile}/${table}`;
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") next.carryRules = parsed as Record<string, import("@/lib/forms/behaviour").FieldBehaviour>;
        }
      } catch {}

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
      const fallbackTotal = navigationMode === "position" && typeof visibleRecordCount === "number" && Number.isSafeInteger(visibleRecordCount) && visibleRecordCount >= 0
        ? visibleRecordCount
        : Number.isFinite(lastIdNum) && lastIdNum > 0 ? lastIdNum : 0;
      const fallbackBounds = navigationBounds(navigationSummary, {
        current: navigationMode === "position"
          ? Math.max(fallbackTotal, 1)
          : Number.isFinite(lastIdNum) && lastIdNum > 0 ? lastIdNum : 1,
        total: fallbackTotal,
      });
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
        beginNewRow(next);
        clearCommittedRowLedger();
        setEditing(true);
      } else if (!next.id) {
        beginNewRow(next);
        setEditing(true);
      } else {
        syncBaseline(next);
        await hydrateLinks(next);
        if (loadGeneration !== loadGenerationRef.current) return;
        recomputeUnsavedChanges(next);
        setEditing(false);
      }
      const keys = snapshotFieldKeys(next);
      const identities = [
        ...(next.id ? [{ profile, table, recordId: next.id }] : []),
        { profile, table, recordId: NEW_RECORD_DRAFT_ID },
      ];
      setRecoverableDrafts(requestedVersion ? [] : identities.flatMap((identity) => {
        const draft = readDraftSnapshot(localStorage, identity, keys);
        return draft ? [draft] : [];
      }));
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
        setError(String(e?.message ?? e));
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
      setConflictState({ recordId: current.id, review, choices: {} });
      setConflictReady(false);
      setError("");
    } catch (error: any) {
      setError(tr("dynamic-value1-could-not-load-the-latest-server-values-value2", { value1: staleMessage || "This record changed after it was loaded.", value2: String(error?.message ?? error) }));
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
        setError(String(error?.message ?? error));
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
    const pending = ws.pendingExactRecord;
    const remembered = ws.lastRecord;
    const handoff = pending?.profile === profile && pending.table === table
      ? pending
      : remembered?.profile === profile && remembered.table === table
        ? remembered
        : null;
    const exactRecordId = handoff ?? null;
    if (pending?.profile === profile && pending.table === table) ws.consumeExactRecord(profile, table);
    loadRecord(exactRecordId ?? undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, profile, navigationMode, navigationConfigPath]);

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
      const kind = semanticKindFor(def.dataType);
      const diags = !diagnostic ? diagnosticsFor(kind, value) : [];
      const primary = diags[0];
      if (!diagnostic && primary) {
        diagnostic = primary.message;
        diagnosticLevel = primary.level as any;
      }
      const semanticFacts = dataFactsFor(kind, value, { timezone: auth.timezone, phoneCountry: auth.phoneCountry });
      const facts = diagnostic ? semanticFacts.filter(([label]) => label === "Corrected value") : semanticFacts;
      const modified = !form.referenceDisplayFields.has(idx) && !form.childReferenceFields.has(idx) && value !== (form.baselineValues[idx] ?? "");
      const isBoolean = def.dataType.toLowerCase().includes("bool");
      return {
        index: idx,
        def,
        value,
        displayValue: value || "—",
        diagnostic,
        diagnosticLevel,
        details: `Type: ${def.dataType}${def.isLink ? ` → ${def.linkTargetTable}` : ""}${def.isComputed ? " [auto]" : ""}${validation ? " · validated" : ""}`,
        facts,
        modified,
        isBoolean,
        linkDisplay: form.linkDisplayMap[idx],
        filterLocked: isFilterLockedField(form, idx),
        isComputedScript: computedSet.has(def.dataKey),
      };
    });
  }, [form, tableScripts, fieldValidations, auth.timezone, auth.phoneCountry]);

  const activeView = fieldViews[active];
  const validationDiagnostics = fieldViews.filter((field) => field.diagnostic);
  const currentLedgerIdentity = { profile, table, recordId, rowRevision: form?.rowRevision ?? 0 };
  const ledgerEligible = canPreviewJournal(committedLedger, currentLedgerIdentity, dirty, !recordId);
  const ledgerNotPosted = !dirty && !!recordId && committedLedger !== null
    && recordLedgerKey(committedLedger) === recordLedgerKey(currentLedgerIdentity) && !committedLedger.journalId;
  const ledgerActionAvailable = !busy && !dirty && !!recordId && committedLedger !== null
    && recordLedgerKey(committedLedger) === recordLedgerKey(currentLedgerIdentity);

  async function openLedgerPreview() {
    setShowPreview("ledger");
    setJournalPreview(null);
    setJournalError("");
    if (!ledgerEligible || !committedLedger?.journalId) return;
    const request = ++journalRequestRef.current;
    const requestedKey = recordLedgerKey(committedLedger);
    setJournalLoading(true);
    try {
      const response = await api.getJournal(profile, committedLedger.journalId);
      const current = formRef.current;
      const activeIdentity = current ? { profile, table, recordId: current.id, rowRevision: current.rowRevision } : null;
      if (request !== journalRequestRef.current || !activeIdentity || recordLedgerKey(activeIdentity) !== requestedKey || current?.hasUnsavedChanges) return;
      setJournalPreview(normalizeJournalResponse(response));
    } catch (error: any) {
      if (request === journalRequestRef.current) setJournalError(String(error?.message ?? error));
    } finally {
      if (request === journalRequestRef.current) setJournalLoading(false);
    }
  }

  useEffect(() => {
    if (!form || !editing || !activeView?.def.isLink || !activeView.def.linkTargetTable) {
      autocompleteValidationRef.current += 1;
      setAutocompleteSuggestions([]);
      setAutocompleteHighlight(null);
      return;
    }
    const target = activeView.def.linkTargetTable;
    const query = activeView.value.trim();
    let cancelled = false;
    const autocompleteRequest = ++autocompleteValidationRef.current;
    setAutocompleteSuggestions([]);
    setAutocompleteHighlight(null);
    setAutocompleteLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res: any = await api.search(profile, target, query, 8, 0);
        if (cancelled || autocompleteRequest !== autocompleteValidationRef.current) return;
        const hits: any[] = res.hits ?? res.results ?? [];
        setAutocompleteHighlight(null);
        setAutocompleteSuggestions(hits.flatMap((hit: any) => {
          const assessment = assessSearchHit(hit);
          return assessment.kind === "current" ? [{
            id: assessment.id,
            label: (hit.row_display_values ?? hit.rowDisplayValues ?? []).join(" · ") || assessment.id,
          }] : [];
        }));
      } catch {
        if (!cancelled && autocompleteRequest === autocompleteValidationRef.current) {
          setAutocompleteHighlight(null);
          setAutocompleteSuggestions([]);
        }
      } finally {
        if (!cancelled && autocompleteRequest === autocompleteValidationRef.current) setAutocompleteLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [form, editing, activeView?.def.isLink, activeView?.def.linkTargetTable, activeView?.value, profile]);

  async function chooseAutocompleteSuggestion(field: FieldView, suggestion: any) {
    if (!field.def.linkTargetTable || autocompleteLoading) return;
    const validation = ++autocompleteValidationRef.current;
    setAutocompleteLoading(true);
    try {
      const response = await api.getRecord(profile, field.def.linkTargetTable, suggestion.id);
      const stillOffered = autocompleteSuggestions.some((candidate) => candidate.id === suggestion.id);
      if (validation !== autocompleteValidationRef.current || !stillOffered || !responseMatchesSearchHit(response, suggestion.id)) {
        throw new Error(tr("msg-stale-search-hit"));
      }
      updateField(field.def.dataKey, suggestion.id);
      setAutocompleteSuggestions([]);
      setAutocompleteHighlight(null);
    } catch {
      if (validation === autocompleteValidationRef.current) {
        setAutocompleteSuggestions([]);
        setAutocompleteHighlight(null);
        setError(tr("msg-that-linked-record-is-archived-or-no-longer-available-s"));
      }
    } finally {
      if (validation === autocompleteValidationRef.current) setAutocompleteLoading(false);
    }
  }

  useEffect(() => {
    setAutocompleteHighlight(null);
  }, [active, activeView?.value]);

  useEffect(() => {
    if (autocompleteHighlight === null) return;
    document.getElementById(`record-link-option-${active}-${autocompleteHighlight}`)?.scrollIntoView({ block: "nearest" });
  }, [active, autocompleteHighlight]);

  useEffect(() => {
    if (!confirmDelete && !confirmArchive) return;
    const dismissConfirmation = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setConfirmDelete(false);
      setConfirmArchive(false);
    };
    window.addEventListener("keydown", dismissConfirmation);
    return () => window.removeEventListener("keydown", dismissConfirmation);
  }, [confirmDelete, confirmArchive]);

  useEffect(() => {
    if (editing) return;
    const handler = (event: KeyboardEvent) => {
      if (!form || fieldViews.length === 0) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActive((previous) => Math.min(previous + 1, fieldViews.length - 1));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setActive((previous) => Math.max(previous - 1, 0));
      } else if (event.key === "Enter" && !event.ctrlKey && !event.metaKey && !viewingArchived) {
        if (fieldViews[active] && !fieldViews[active].def.isComputed && !fieldViews[active].filterLocked) setEditing(true);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [editing, form, fieldViews, active, viewingArchived]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target;
      const inFieldEditor = target instanceof Element && target.closest("[data-record-field-editor]");
      if (editing && !busy && event.key === "Tab" && !event.altKey && !event.ctrlKey && !event.metaKey && inFieldEditor) {
        const next = adjacentEditableField(
          active,
          fieldViews.map((field) => ({ computed: field.def.isComputed, filterLocked: field.filterLocked })),
          event.shiftKey ? -1 : 1,
        );
        if (next !== null) {
          event.preventDefault();
          setActive(next);
        }
        return;
      }
      const intent = recordKeyboardIntent(event, { editing, busy, dirty });
      if (!intent) return;
      event.preventDefault();
      if (intent === "save") {
        void handleSave();
      } else if (confirmDiscardUnsavedChanges(dirty)) {
        const current = formRef.current;
        if (current) clearDraft(current);
        setEditing(false);
        if (dirty) void loadRecord();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
    // The state dependencies refresh the handler with the current save/load closures.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, busy, dirty, active, fieldViews]);

  function updateField(dataKey: string, value: string) {
    if (!form || mutationGuard) return;
    const idx = form.fields.findIndex((f) => f.dataKey === dataKey);
    if (idx < 0) return;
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

  function restoreDraft(draft: DraftSnapshot) {
    if (mutationGuard) { setError(mutationGuard); return; }
    const current = formRef.current;
    if (!current || draft.profile !== profile || draft.table !== table) return;
    if (draft.recordId !== NEW_RECORD_DRAFT_ID && current.id !== draft.recordId) return;
    const next: FormStateShape = {
      ...current, values: [...current.values], baselineValues: [...current.baselineValues],
      stickyValues: { ...draft.stickyValues }, lastRowValues: { ...draft.lastRowValues }, linkDisplayMap: {},
      carryRules: { ...current.carryRules }, quantityLedgerFields: new Set(current.quantityLedgerFields),
      serverOwnedFields: new Set(current.serverOwnedFields), referenceDisplayFields: new Set(current.referenceDisplayFields),
      childReferenceFields: new Set(current.childReferenceFields),
    };
    if (draft.recordId === NEW_RECORD_DRAFT_ID) beginNewRow(next);
    const keys = new Set(snapshotFieldKeys(next));
    next.fields.forEach((field, index) => {
      if (!keys.has(field.dataKey)) return;
      next.values[index] = draft.values[field.dataKey];
      next.baselineValues[index] = draft.baselineValues[field.dataKey];
    });
    next.id = draft.recordId === NEW_RECORD_DRAFT_ID ? "" : draft.recordId;
    next.rowRevision = draft.rowRevision;
    recomputeUnsavedChanges(next);
    setForm(next);
    setEditing(true);
    setRecoverableDrafts((previous) => previous.filter((item) => item.recordId !== draft.recordId));
    void hydrateLinks(next).then(() => setForm((previous) => previous === next ? { ...next, values: [...next.values], linkDisplayMap: { ...next.linkDisplayMap } } : previous));
  }

  function discardRecoverableDraft(draft: DraftSnapshot) {
    removeDraftSnapshot(localStorage, draft);
    setRecoverableDrafts((previous) => previous.filter((item) => item.recordId !== draft.recordId));
  }

  function discardInline() {
    const current = formRef.current;
    if (!current) return;
    if (!confirmDiscardUnsavedChanges(current.hasUnsavedChanges)) return;
    clearDraft(current);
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
    ui.setStatus(next.hasUnsavedChanges ? tr("ui-conflict-reviewed-save-again-to-retry") : tr("ui-server-version-is-current"));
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
    setEditing(false);
    if (id) void loadRecord(id);
  }

  async function handleSave(opts?: { andNext?: boolean }) {
    if (!form || !profile || !table) return;
    if (mutationGuard) { setError(mutationGuard); return; }
    // 1) Server-driven validation first — mirrors `validate_form_before_save` (validation.rs)
    const validationError = validateFormBeforeSave(
      form.fields.map((f) => ({ dataKey: f.dataKey, dataType: f.dataType })),
      form.values,
      fieldValidationsRef.current,
    );
    if (validationError) {
      // Focus the failing field like the TUI does
      const match = validationError.match(/column '([^']+)'/);
      const dataKey = match?.[1];
      if (dataKey) {
        const idx = form.fields.findIndex((f) => f.dataKey === dataKey);
        if (idx >= 0) setActive(idx);
      }
      setError(validationError);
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
            setError(tr("dynamic-invalid-value-for-originaldisplayname-error", { originalDisplayName: form.fields[i].originalDisplayName, error: r.error }));
            setActive(i);
            return;
          }
        }
      } else {
        const diags = diagnosticsFor(kind, form.values[i] ?? "");
        const err = diags.find((d) => d.level === "error");
        if (err) {
          setError(tr("dynamic-invalid-value-for-originaldisplayname-message", { originalDisplayName: form.fields[i].originalDisplayName, message: err.message }));
          setActive(i);
          return;
        }
      }
    }
    setBusy(true);
    setError("");
    try {
      const data: Record<string, string> = {};
      form.fields.forEach((f, idx) => {
        if (f.dataKey.startsWith("__link_display_") || f.dataKey.startsWith("__child_")) return;
        if (form.quantityLedgerFields.has(idx) || form.serverOwnedFields.has(idx)) return;
        // Computed Steel targets are not sent — server derives them
        if (tableScriptsRef.current.some((s) => s.clientEvaluable && s.targetColumn === f.dataKey)) return;
        data[f.dataKey] = form.values[idx] ?? "";
      });
      let savedRecordId = form.id;
      let committedForm = form;
      if (form.id) {
        await api.updateRecord(profile, table, form.id, data, form.rowRevision);
      } else {
        const res: any = await api.createRecord(profile, table, data);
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
      if (opts?.andNext) {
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
      setEditing(!!opts?.andNext);
      ui.setStatus(tr("gui-saved"));
    } catch (e: any) {
      const details = parseRecordCommandError(e);
      if (details?.kind === "row-stale") {
        await openConflictReview(details.message ?? "This record changed after it was loaded.");
        return;
      }
      const msg = String(e?.message ?? e);
      setError(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handlePrevNext(dir: -1 | 1) {
    if (!form || !profile || !table) return;
    if (viewingArchived) { setError(tr("msg-archived-versions-are-read-only-and-cannot-use-record-n")); return; }
    if (form.hasUnsavedChanges) { setError(tr("msg-unsaved-changes-save-or-discard-first")); return; }
    if (recordFilter) {
      const target = filteredNavigationTarget(recordFilter.ids, form.id, dir);
      if (!target) return;
      setBusy(true);
      setError("");
      try {
        const response: any = await api.getRecord(profile, table, target);
        const row = response?.row ?? response;
        const data: Record<string, string> = row?.data ?? response?.data ?? row ?? {};
        if (!data || Object.keys(data).length === 0) {
          setError(tr("dynamic-filtered-row-target-is-no-longer-available-refresh-the-", { target: target }));
          return;
        }
        const targetIndex = recordFilter.ids.indexOf(target);
        const next: FormStateShape = {
          ...form,
          values: form.fields.map((field) => field.dataKey.startsWith("__") ? "" : data[field.dataKey] == null ? "" : String(data[field.dataKey])),
          baselineValues: [...form.baselineValues], stickyValues: { ...form.stickyValues }, lastRowValues: { ...form.lastRowValues },
          linkDisplayMap: {}, carryRules: { ...form.carryRules }, quantityLedgerFields: new Set(form.quantityLedgerFields),
          serverOwnedFields: new Set(form.serverOwnedFields), referenceDisplayFields: new Set(form.referenceDisplayFields), childReferenceFields: new Set(form.childReferenceFields),
          id: target, rowRevision: Number(data.row_revision ?? data.rowRevision ?? row?.row_revision ?? 0),
          currentPosition: targetIndex + 1, totalCount: recordFilter.ids.length,
          activeFilter: { freeQuery: recordFilter.query, lockedValues: {} },
        };
        syncBaseline(next);
        await hydrateLinks(next);
        recomputeUnsavedChanges(next);
        setForm(next);
        setViewingArchived(false);
        setCommittedRowLedger(response, next.id, next.rowRevision);
        ws.rememberRecord(profile, table, target);
        setActive(0);
        setEditing(false);
      } catch (e: any) { setError(String(e?.message ?? e)); }
      finally { setBusy(false); }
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
          setError(String(e?.message ?? e));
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
      setError(String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  async function applyRecordFilter() {
    const query = normalizeRecordFilterQuery(filterQ);
    if (!query || !profile || !table || !form) return;
    if (form.hasUnsavedChanges) { setError(tr("msg-unsaved-changes-save-or-discard-before-changing-the-fil")); return; }
    setBusy(true);
    setError("");
    try {
      const response = await api.searchTable(profile, table, query, FILTER_RESULT_LIMIT);
      const { ids, totalCount, limited } = normalizeRecordFilterResponse(response, FILTER_RESULT_LIMIT);
      const matchIndex = ids.indexOf(form.id);
      const next = {
        ...form,
        currentPosition: matchIndex >= 0 ? matchIndex + 1 : 1,
        totalCount: ids.length,
        activeFilter: { freeQuery: query, lockedValues: {} },
      };
      setForm(next);
      setRecordFilter({ query, ids, totalCount, limited });
      setFilterQ(query);
    } catch (e: any) { setError(String(e?.message ?? e)); }
    finally { setBusy(false); }
  }

  function clearRecordFilter() {
    if (!form || form.hasUnsavedChanges) { setError(tr("msg-unsaved-changes-save-or-discard-before-clearing-the-fil")); return; }
    setRecordFilter(null);
    setFilterQ("");
    void loadRecord(form.id || undefined);
  }

  async function handleDelete() {
    if (!recordId) return;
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
      setError(String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive() {
    if (!recordId) return;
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
      ui.setStatus(tr("gui-archived"));
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  function openExactRecordNow(target: ExactRecordTarget) {
    setPendingExactOpen(null);
    if (target.profile === profile && target.table === table) {
      void loadRecord(target);
    } else {
      // Mask the current row before changing workspace context so a slow
      // cross-table load cannot briefly show old fields under a new title.
      setForm(null);
      if (!ws.openExactRecord(target.profile, target.table, target.id, target.version)) setError(tr("msg-cannot-open-the-selected-record"));
    }
  }

  function leaveRecord(path: string) {
    if (!confirmDiscardUnsavedChanges()) return;
    if (formRef.current?.hasUnsavedChanges) clearDraft(formRef.current);
    nav(path);
  }

  function requestExactRecord(profileName: string, tableName: string, id: unknown, version?: unknown) {
    const target = exactRecordTarget(profileName, tableName, id, version);
    if (!target) {
      setError(tr("msg-cannot-open-a-record-without-a-valid-profile-table-and-"));
      return;
    }
    if (form?.hasUnsavedChanges) {
      setPendingExactOpen(target);
      return;
    }
    openExactRecordNow(target);
  }

  function startNewRow(current: FormStateShape) {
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
    setActive(firstEditableField(
      next.fields.map((field, index) => ({ computed: field.isComputed, filterLocked: isFilterLockedField(next, index) })),
    ) ?? 0);
    setEditing(true);
  }

  function handleGoToDefinition(view: FieldView) {
    if (!form) return;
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
      if (confirmDiscardUnsavedChanges()) {
        if (formRef.current?.hasUnsavedChanges) clearDraft(formRef.current);
        if (p === profile && t === table) {
          startNewRow(form);
        } else {
          pendingNewRowRef.current = `${p}/${t}`;
          ws.setSelectedTable(t, p);
        }
      }
    }
  }

  if (!table) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        {tr("msg-no-table-selected")}<Button variant="link" onClick={() => nav("/tables")}>{tr("td-choose-table")}</Button>
      </div>
    );
  }

  if (viewMode === "grid") {
    return (
      <div className="mx-auto min-w-0 max-w-full space-y-3">
        <div className="sticky top-0 z-20 flex min-w-0 flex-wrap items-center gap-2 rounded-lg border bg-card/95 px-3 py-2 shadow-sm backdrop-blur">
          <Button type="button" variant="ghost" size="icon-sm" className="-ml-1 h-7 w-7 shrink-0" onClick={() => leaveRecord("/tables")} aria-label={tr("gui-back-to-tables")}><ArrowLeft className="h-4 w-4" /></Button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-semibold tracking-tight">{table}</h1>
            <p className="truncate text-[11px] text-muted-foreground">{profile}</p>
          </div>
          {gridDirty && <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">{tr("record-unsaved-grid")}</span>}
          <div className="inline-flex rounded-md border bg-muted/40 p-0.5" aria-label="Record view">
            <Button type="button" size="sm" variant="ghost" className="h-7 rounded-sm px-3" onClick={() => setRecordView("form")}>{tr("record-view-form")}</Button>
            <Button type="button" size="sm" className="h-7 rounded-sm px-3" aria-current="page">{tr("record-view-grid")}</Button>
          </div>
        </div>
        <RecordGridView
          profile={profile}
          table={table}
          onDirtyChange={handleGridDirtyChange}
          onOpenForm={(id) => {
            setViewMode("form");
            nav("/record?view=form", { replace: true });
            void loadRecord(id);
          }}
        />
      </div>
    );
  }

  if (!form) {
    return (
      <div className="space-y-3 p-6 text-sm text-muted-foreground">
        <div>{busy ? tr("msg-loading-form") : tr("msg-no-record-loaded")}</div>
        {error && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap break-words text-xs">{error}</AlertDescription></Alert>}
      </div>
    );
  }

  const positionText = viewingArchived
    ? archivedVersion
      ? tr("record-position-archived-version", { id: form.id, version: archivedVersion })
      : tr("record-position-archived", { id: form.id })
    : navigationMode === "position" && !exactPositionKnown
    ? tr("record-position-unavailable", { id: form.id })
    : navigationMode === "id" && !Number.isSafeInteger(Number(form.id))
      ? `#${form.id}`
    : `${form.currentPosition}/${form.totalCount}`;
  const filterIndex = recordFilter ? recordFilter.ids.indexOf(form.id) : -1;
  const filterPositionText = recordFilter
    ? filterIndex >= 0
      ? tr("record-filter-position", { position: filterIndex + 1, count: recordFilter.totalCount })
      : !form.id
        ? tr("record-filter-new-row", { count: recordFilter.totalCount })
        : recordFilter.limited
          ? tr("record-filter-not-loaded")
          : tr("record-filter-not-match")
    : "";
  const titleText = form?.activeFilter ? tr("record-title-filtered", { table }) : (table ?? "");

  return (
    <div className="mx-auto min-w-0 max-w-full space-y-3">
      <div className="sticky top-0 z-20 rounded-lg border bg-card/95 px-3 py-2 shadow-sm backdrop-blur">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button type="button" tabIndex={editing ? -1 : undefined} variant="ghost" size="icon-sm" className="-ml-1 h-7 w-7 shrink-0" onClick={() => leaveRecord("/tables")} aria-label={tr("gui-back-to-tables")}><ArrowLeft className="h-4 w-4" /></Button>
          <div className="flex min-w-0 flex-1 items-baseline gap-2">
            <h1 className="min-w-0 break-all text-base font-semibold tracking-tight">{titleText}</h1>
            <span className="hidden truncate text-xs text-muted-foreground sm:inline">{profile}</span>
          </div>
          <div className="inline-flex rounded-md border bg-muted/40 p-0.5" aria-label="Record view">
            <Button type="button" size="sm" className="h-7 rounded-sm px-3" aria-current="page">{tr("record-view-form")}</Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 rounded-sm px-3" onClick={() => setRecordView("grid")}>{tr("record-view-grid")}</Button>
          </div>
          {recordFilter && <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-900 dark:text-amber-200">{tr("msg-filtered")}{filterPositionText}{recordFilter.limited ? tr("msg-first-2-000") : ""}</span>}
          {dirty && <span className="shrink-0 text-[11px] text-amber-600">{tr("gui-unsaved")}</span>}
          {busy && <span className="shrink-0 text-[11px] text-muted-foreground">{tr("gui-working")}</span>}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t pt-2">
          <Button type="button" tabIndex={editing ? -1 : undefined} variant="outline" size="sm" className="h-7" disabled={viewingArchived || busy || form.hasUnsavedChanges || (recordFilter ? !filteredNavigationTarget(recordFilter.ids, form.id, -1) : (navigationMode === "position" && !exactPositionKnown) || (!form.id && form.currentPosition <= 1))} onClick={() => handlePrevNext(-1)}><ArrowLeft className="h-3.5 w-3.5" /> <span className="hidden sm:inline ml-1">{tr("gui-prev")}</span></Button>
          <Button type="button" tabIndex={editing ? -1 : undefined} variant="outline" size="sm" className="h-7" disabled={viewingArchived || busy || form.hasUnsavedChanges || (recordFilter ? !filteredNavigationTarget(recordFilter.ids, form.id, 1) : (navigationMode === "position" && !exactPositionKnown) || !form.id)} onClick={() => handlePrevNext(1)}><span className="hidden sm:inline mr-1">{tr("gui-next")}</span> <ArrowRight className="h-3.5 w-3.5" /></Button>
          <Button type="button" tabIndex={editing ? -1 : undefined} variant="ghost" size="sm" className="h-7" onClick={() => setToolsOpen((v) => !v)}>{toolsOpen ? tr("msg-hide") : tr("gui-more")}</Button>
          <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1.5">
            <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">{recordFilter ? filterPositionText : positionText}</span>
            {viewingArchived ? (
              <span className="text-xs font-medium text-amber-700 dark:text-amber-300">{tr("gui-archived")}{archivedVersion ? tr("dynamic-v-archivedversion", { archivedVersion: archivedVersion }) : ""} {tr("msg-read-only")}</span>
            ) : !editing ? (
              <>
                <Button type="button" size="sm" className="h-7" disabled={busy} onClick={() => setEditing(true)}>{tr("gui-edit")}</Button>
                <Button type="button" size="sm" variant="outline" className="h-7" disabled={busy} onClick={() => startNewRow(form)}>{tr("gui-new")}</Button>
              </>
            ) : (
              <>
                <Button type="button" tabIndex={-1} size="sm" variant="ghost" className="h-7" disabled={busy} onClick={discardInline}>{dirty ? tr("common-discard") : tr("common-cancel")}</Button>
                <Button type="button" tabIndex={-1} size="sm" className="h-7" disabled={busy || !dirty} onClick={() => handleSave()}>{tr("common-save")}</Button>
                <Button type="button" tabIndex={-1} size="sm" variant="secondary" className="h-7" disabled={busy || !dirty} onClick={() => handleSave({ andNext: true })}>{tr("gui-save-next")}</Button>
              </>
            )}
          </div>
        </div>
      </div>

      {!viewingArchived && recoverableDrafts.map((draft) => (
        <Alert key={draft.recordId} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <div><AlertTitle className="text-xs">{tr("gui-restore-draft")}</AlertTitle><AlertDescription className="text-xs">{tr("msg-a-locally-saved")}{draft.recordId === NEW_RECORD_DRAFT_ID ? "new-row" : tr("dynamic-row-recordid", { recordId: draft.recordId })} {tr("msg-draft-is-available")}</AlertDescription></div>
          <div className="flex gap-1.5"><Button type="button" size="sm" variant="outline" className="h-7" onClick={() => discardRecoverableDraft(draft)}>{tr("common-discard")}</Button><Button type="button" size="sm" className="h-7" onClick={() => restoreDraft(draft)}>{tr("gui-restore")}</Button></div>
        </Alert>
      ))}

      {toolsOpen && (
        <div className="rounded-lg border bg-muted/30 p-2 flex flex-wrap gap-1.5">
          <div className="flex flex-1 min-w-[180px] gap-1.5">
            <Input tabIndex={editing ? -1 : undefined} value={filterQ} onChange={(e) => setFilterQ(e.target.value)} placeholder={tr("gui-search-backed-filter")} className="h-7 flex-1" onKeyDown={(e) => { if (e.key === "Enter") void applyRecordFilter(); }} />
            <Button type="button" tabIndex={editing ? -1 : undefined} size="sm" className="h-7" disabled={!filterQ.trim() || busy || dirty} onClick={() => void applyRecordFilter()}>{tr("gui-filter")}</Button>
            {recordFilter && <Button type="button" tabIndex={editing ? -1 : undefined} size="sm" variant="ghost" className="h-7" disabled={busy || dirty} onClick={clearRecordFilter}>{tr("grants-clear")}</Button>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" tabIndex={editing ? -1 : undefined} size="sm" variant="outline" className="h-7" disabled={!ledgerActionAvailable} title={dirty || !recordId ? tr("msg-save-or-discard-the-draft-before-viewing-its-committed-") : undefined} onClick={() => void openLedgerPreview()}>{tr("gui-ledger-2")}</Button>
            <Button type="button" tabIndex={editing ? -1 : undefined} size="sm" variant="outline" className="h-7" onClick={() => setWorkspacePickerOpen(true)}>{tr("nav-search")}</Button>
          </div>
          <div className="ml-auto flex gap-1.5">
            {!viewingArchived && <Button type="button" tabIndex={editing ? -1 : undefined} size="sm" variant="outline" className="h-7" disabled={busy || !recordId || confirmArchive || !!archiveBlockedReason} title={archiveBlockedReason ?? undefined} onClick={() => {
              if (archiveBlockedReason) { setError(archiveBlockedReason); return; }
              setConfirmArchive(true);
            }}>{tr("gui-archive")}</Button>}
            {!viewingArchived && <Button type="button" tabIndex={editing ? -1 : undefined} size="sm" variant="destructive" className="h-7" disabled={busy || dirty || !recordId || confirmDelete} title={dirty ? tr("msg-save-or-discard-the-draft-before-deleting-this-record") : undefined} onClick={() => setConfirmDelete(true)}>{tr("td-tab-delete")}</Button>}
          </div>
        </div>
      )}

      {error && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap break-words text-xs">{error}</AlertDescription></Alert>}

      {conflictReady && !viewingArchived && (
        <Alert className="flex flex-wrap items-center justify-between gap-2 border-amber-500/30 bg-amber-500/10 py-2">
          <div className="text-xs">
            <AlertTitle className="text-xs">{tr("gui-draft-rebased")}</AlertTitle>
            <AlertDescription className="text-xs text-amber-900 dark:text-amber-200">{tr("gui-your-choices-are-ready-against-the-latest-server-versio")}</AlertDescription>
          </div>
          <Button type="button" tabIndex={editing ? -1 : undefined} size="sm" className="h-7" disabled={busy} onClick={() => { setConflictReady(false); void handleSave(); }}>{tr("gui-retry-save")}</Button>
        </Alert>
      )}

      {confirmDelete && !viewingArchived && (
        <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2 py-2">
          <div className="text-xs"><AlertTitle className="text-xs">{tr("msg-delete-record")}{recordId} {tr("msg-permanently")}</AlertTitle><AlertDescription className="text-xs">{tr("gui-this-cannot-be-undone")}</AlertDescription></div>
          <div className="flex gap-1.5"><Button type="button" autoFocus variant="outline" size="sm" className="h-7 [@media(pointer:coarse)]:min-h-10" onClick={() => setConfirmDelete(false)}>{tr("gui-keep")}</Button><Button type="button" variant="destructive" size="sm" className="h-7 [@media(pointer:coarse)]:min-h-10" disabled={busy || dirty} onClick={handleDelete}>{tr("td-tab-delete")}</Button></div>
        </Alert>
      )}
      {confirmArchive && !viewingArchived && (
        <Alert className="flex flex-wrap items-center justify-between gap-2 border-amber-500/30 bg-amber-500/10 py-2">
          <div className="text-xs"><AlertTitle className="text-xs">{tr("msg-archive-version")}{recordId}?</AlertTitle><AlertDescription className="text-xs text-amber-900 dark:text-amber-200">{tr("gui-existing-refs-keep-this-version")}</AlertDescription></div>
          <div className="flex gap-1.5"><Button type="button" autoFocus variant="outline" size="sm" className="h-7 [@media(pointer:coarse)]:min-h-10" onClick={() => setConfirmArchive(false)}>{tr("common-cancel")}</Button><Button type="button" size="sm" className="h-7 [@media(pointer:coarse)]:min-h-10" disabled={busy} onClick={handleArchive}>{tr("gui-archive")}</Button></div>
        </Alert>
      )}

      {/* Compact property sheet + persistent record/field inspector. */}
      <Card className="overflow-hidden shadow-sm">
        <CardContent className="p-0">
          {fieldViews.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">{busy ? tr("common-loading") : tr("msg-no-fields")}</div>
          ) : (
            <div className="grid min-h-[560px] lg:grid-cols-[minmax(0,1fr)_18rem]">
              <section className="min-w-0">
                <div className="border-b bg-muted/20 px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{tr("record-fields-heading")}</div>
                <div className="divide-y">
                {fieldViews.map((f) => {
                const isActive = f.index === active;
                return (
                  <div
                    key={f.def.dataKey}
                    onClick={() => setActive(f.index)}
                    className={`group grid cursor-pointer grid-cols-1 text-left sm:grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)] ${isActive ? "bg-accent/55 shadow-[inset_3px_0_0_var(--primary)]" : "hover:bg-muted/30"} ${f.modified ? "border-l-2 border-l-amber-500" : "border-l-2 border-l-transparent"}`}
                  >
                    <div className="flex min-w-0 items-center gap-2 px-3 py-2.5 sm:border-r">
                      {isActive ? <Focus className="h-3 w-3 shrink-0 text-primary" /> : <span className="w-3 shrink-0" />}
                      <div className="min-w-0 flex-1">
                        <div className={`break-words text-xs font-medium leading-tight ${isActive ? "text-primary" : ""}`}>
                          {f.def.originalDisplayName}
                          {f.isComputedScript && <span className="ml-1 font-normal text-muted-foreground">{tr("gui-auto")}</span>}
                        </div>
                        <div className="break-words text-[10px] leading-tight text-muted-foreground">{f.def.dataType}{f.filterLocked ? tr("msg-locked") : ""}</div>
                      </div>
                      <div className="ml-auto flex shrink-0 items-center gap-1">
                        {f.modified && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title={tr("gui-modified")} />}
                        {f.diagnostic && (
                          <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild>
                              <span className="inline-flex h-8 w-8 -my-2 cursor-help items-center justify-center rounded hover:bg-muted">
                                {f.diagnosticLevel === "warning" ? <TriangleAlert className="h-4 w-4 text-amber-500" /> : <CircleAlert className="h-4 w-4 text-destructive" />}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="left" className="max-w-[320px] whitespace-pre-wrap break-words text-xs">
                              {f.diagnostic}
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </div>

                    <div className="min-w-0 space-y-1.5 px-3 pb-2.5 pl-8 sm:px-4 sm:py-2.5">
                      {isActive && editing && !viewingArchived && !f.def.isComputed && !f.filterLocked && !f.isBoolean ? (
                        <div className="space-y-1.5" data-record-field-editor>
                          {f.def.dataType.toLowerCase().includes("text") && f.def.originalDisplayName.length > 20 ? (
                            <Textarea value={f.value} onChange={(e) => updateField(f.def.dataKey, e.target.value)} placeholder={f.def.originalDisplayName} className="field-sizing-fixed min-h-24 resize-y overflow-auto text-sm" autoFocus={isActive} />
                          ) : (
                            <Input
                              value={f.value}
                              onChange={(e) => updateField(f.def.dataKey, e.target.value)}
                              onKeyDown={f.def.isLink ? (event) => {
                                if (event.key === "Escape" && (autocompleteSuggestions.length > 0 || autocompleteLoading)) {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  autocompleteValidationRef.current += 1;
                                  setAutocompleteSuggestions([]);
                                  setAutocompleteHighlight(null);
                                  setAutocompleteLoading(false);
                                } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && autocompleteSuggestions.length > 0) {
                                  event.preventDefault();
                                  setAutocompleteHighlight((current) => {
                                    if (current === null) return event.key === "ArrowDown" ? 0 : autocompleteSuggestions.length - 1;
                                    const delta = event.key === "ArrowDown" ? 1 : -1;
                                    return (current + delta + autocompleteSuggestions.length) % autocompleteSuggestions.length;
                                  });
                                } else if (event.key === "Enter" && autocompleteHighlight !== null) {
                                  const suggestion = autocompleteSuggestions[autocompleteHighlight];
                                  if (suggestion) {
                                    event.preventDefault();
                                    void chooseAutocompleteSuggestion(f, suggestion);
                                  }
                                }
                              } : undefined}
                              placeholder={f.def.originalDisplayName}
                              className="h-8 text-sm"
                              type={f.def.dataType.toLowerCase().includes("decimal") || f.def.dataType.toLowerCase().includes("numeric") ? "text" : f.def.dataType.toLowerCase().includes("password") ? "password" : "text"}
                              autoFocus={isActive}
                              role={f.def.isLink ? "combobox" : undefined}
                              aria-autocomplete={f.def.isLink ? "list" : undefined}
                              aria-expanded={f.def.isLink ? autocompleteSuggestions.length > 0 || autocompleteLoading : undefined}
                              aria-controls={f.def.isLink && (autocompleteSuggestions.length > 0 || autocompleteLoading) ? `record-link-listbox-${f.index}` : undefined}
                              aria-activedescendant={f.def.isLink && autocompleteHighlight !== null ? `record-link-option-${f.index}-${autocompleteHighlight}` : undefined}
                            />
                          )}
                          {f.def.isLink && f.def.linkTargetTable && (autocompleteSuggestions.length > 0 || autocompleteLoading) && (
                            <div id={`record-link-listbox-${f.index}`} role="listbox" className="max-h-[40dvh] overflow-y-auto overscroll-contain rounded-md border bg-card shadow-sm">
                              {autocompleteLoading && autocompleteSuggestions.length === 0 ? (
                                <div className="px-3 py-2 text-xs text-muted-foreground">{tr("gui-searching")}</div>
                              ) : (
                                autocompleteSuggestions.map((s, suggestionIndex) => (
                                  <Button type="button" variant="ghost" role="option" id={`record-link-option-${f.index}-${suggestionIndex}`} aria-selected={autocompleteHighlight === suggestionIndex} data-state={autocompleteHighlight === suggestionIndex ? "selected" : undefined} key={s.id} onMouseEnter={() => setAutocompleteHighlight(suggestionIndex)} onClick={() => void chooseAutocompleteSuggestion(f, s)} className={`h-auto min-h-8 w-full justify-start rounded-none px-3 py-1.5 text-left text-sm [@media(pointer:coarse)]:min-h-10 ${autocompleteHighlight === suggestionIndex ? "bg-accent text-accent-foreground" : ""}`}>
                                    <span className="min-w-0 flex-1 break-words text-left">{s.label}</span>
                                    <Badge variant="outline" className="shrink-0 text-[10px]">#{s.id}</Badge>
                                  </Button>
                                ))
                              )}
                            </div>
                          )}
                        </div>
                      ) : isActive && editing && !viewingArchived && !f.def.isComputed && !f.filterLocked && f.isBoolean ? (
                        <div className="flex gap-1.5" data-record-field-editor>
                          <Button type="button" autoFocus size="sm" className="h-7 [@media(pointer:coarse)]:min-h-10" variant={f.value === "true" ? "default" : "outline"} onClick={() => updateField(f.def.dataKey, "true")}>{tr("common-yes")}</Button>
                          <Button type="button" size="sm" className="h-7 [@media(pointer:coarse)]:min-h-10" variant={f.value === "false" ? "default" : "outline"} onClick={() => updateField(f.def.dataKey, "false")}>{tr("common-no")}</Button>
                          <Button type="button" size="sm" variant="ghost" className="h-7 [@media(pointer:coarse)]:min-h-10" onClick={() => updateField(f.def.dataKey, "")}>{tr("grants-clear")}</Button>
                        </div>
                      ) : (
                        <div className={`break-words text-sm ${f.linkDisplay ? "text-foreground" : f.displayValue === "—" ? "text-muted-foreground" : ""}`}>{f.linkDisplay ?? f.displayValue}</div>
                      )}

                      {/* expanded detail only for focused field — keeps surface minimal; related pick stays, carry is Tables → Settings */}
                      {isActive && (
                        <div className="space-y-1.5">
                          {f.linkDisplay && <div className="text-xs text-muted-foreground">→ {f.linkDisplay}</div>}
                          {f.isComputedScript && !editing && <p className="text-xs text-muted-foreground">{tr("gui-computed-server-derives-on-save")}</p>}
                          {(f.def.isLink) && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {!viewingArchived && f.def.linkTargetTable && (
                                <Button type="button" tabIndex={editing ? -1 : undefined} variant="outline" size="sm" className="h-6 text-xs [@media(pointer:coarse)]:min-h-10" onClick={() => { setLinkPickerField(f.def.dataKey); setLinkPickerTarget(f.def.linkTargetTable!); setLinkPickerOpen(true); }}>{tr("gui-pick")}</Button>
                              )}
                              {(!viewingArchived || !!f.value) && <Button type="button" tabIndex={editing ? -1 : undefined} variant="ghost" size="sm" className="h-6 text-xs [@media(pointer:coarse)]:min-h-10" onClick={() => {
                                if (!f.value) { setLinkPickerField(f.def.dataKey); setLinkPickerTarget(f.def.linkTargetTable ?? ""); setLinkPickerOpen(true); return; }
                                handleGoToDefinition(f);
                              }}>{f.value ? tr("gui-open") : tr("gui-new")}</Button>}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
                </div>
              </section>

              <aside className="border-t bg-muted/10 lg:border-l lg:border-t-0" aria-label={tr("gui-focused-field-information")}>
                <div className="divide-y lg:sticky lg:top-0">
                  <section className="p-4">
                    <h2 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{tr("record-inspector-heading")}</h2>
                    <dl className="mt-3 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-xs">
                      <dt className="text-muted-foreground">ID</dt><dd className="truncate font-mono font-medium">{recordId ? `#${recordId}` : tr("record-state-new")}</dd>
                      <dt className="text-muted-foreground">{tr("record-inspector-position")}</dt><dd className="font-medium tabular-nums">{recordFilter ? filterPositionText : positionText}</dd>
                      <dt className="text-muted-foreground">{tr("record-inspector-revision")}</dt><dd className="font-medium tabular-nums">{form.rowRevision || "—"}</dd>
                      <dt className="text-muted-foreground">{tr("record-inspector-state")}</dt><dd className={dirty ? "font-medium text-amber-700 dark:text-amber-300" : "font-medium"}>{viewingArchived ? tr("record-state-read-only") : dirty ? tr("record-state-modified") : tr("record-state-saved")}</dd>
                    </dl>
                  </section>

                  <section className="p-4">
                    <h2 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{tr("record-validation-heading")}</h2>
                    {validationDiagnostics.length === 0 ? (
                      <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">{tr("record-all-fields-valid")}</p>
                    ) : (
                      <div className="mt-2 space-y-2">
                        {validationDiagnostics.slice(0, 4).map((field) => (
                          <button type="button" key={field.def.dataKey} onClick={() => setActive(field.index)} className="block w-full rounded text-left text-xs hover:bg-muted">
                            <span className={field.diagnosticLevel === "warning" ? "text-amber-600" : "text-destructive"}>● </span>
                            <span className="font-medium">{field.def.originalDisplayName}</span>
                            <span className="mt-0.5 block line-clamp-2 text-[10px] text-muted-foreground">{field.diagnostic}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>

                  {activeView && (
                    <section className="p-4">
                      <div className="flex min-w-0 items-center gap-2">
                        <Info className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <h2 className="min-w-0 truncate text-xs font-semibold">{activeView.def.originalDisplayName}</h2>
                      </div>
                      <dl className="mt-3 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-xs">
                        <dt className="text-muted-foreground">{tr("td-col-type")}</dt>
                        <dd className="break-words font-medium">{activeView.def.dataType}</dd>
                        {activeView.facts.map(([label, value]) => (
                          <div key={label} className="contents">
                            <dt className="break-words text-muted-foreground">{label}</dt>
                            <dd className="break-words font-medium tabular-nums">{value}</dd>
                          </div>
                        ))}
                      </dl>
                      {activeView.def.isComputed && <Badge variant="secondary" className="mt-3 text-[10px]">{tr("record-calculated")}</Badge>}
                      {activeView.def.isLink && activeView.def.linkTargetTable && <p className="mt-3 text-[10px] text-muted-foreground">{tr("record-related-table", { table: activeView.def.linkTargetTable })}</p>}
                    </section>
                  )}
                </div>
              </aside>
            </div>
          )}
        </CardContent>
      </Card>
      <p className="text-center text-xs text-muted-foreground">{viewingArchived ? tr("msg-focus-archived-version-is-read-only") : tr("msg-focus-enter-edit-tab-shift-tab-next-previous-editable-f")}</p>

      <Dialog open={showPreview === "ledger"} onOpenChange={(o) => { if (!o) { journalRequestRef.current += 1; setShowPreview(null); setJournalLoading(false); } }}>
        <DialogContent className="grid max-h-[calc(100dvh-2rem)] max-w-2xl grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden">
          <DialogHeader>
            <DialogTitle>{tr("gui-ledger-preview")}</DialogTitle>
            <DialogDescription>{tr("msg-committed-posting-for")}{table} {tr("msg-record")}{recordId}.</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 overflow-y-auto pr-1">{journalLoading ? (
            <div className="rounded-lg border p-4 text-center text-sm text-muted-foreground">{tr("gui-loading-journal")}</div>
          ) : journalError ? (
            <Alert variant="destructive"><AlertDescription className="text-xs">{journalError}</AlertDescription></Alert>
          ) : ledgerNotPosted ? (
            <div className="rounded-lg border border-dashed p-5 text-center"><Badge variant="secondary">{tr("gui-not-posted")}</Badge><p className="mt-2 text-xs text-muted-foreground">{tr("gui-this-committed-row-has-no-journal")}</p></div>
          ) : !ledgerEligible || !journalPreview ? (
            <div className="rounded-lg border p-4 text-sm text-muted-foreground">{tr("gui-save-or-discard-changes-before-viewing-the-committed-le")}</div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="rounded-lg border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">{journalPreview.name || tr("msg-unnamed-journal")}</span>
                  <Badge variant="outline">#{journalPreview.id}</Badge>
                  <Badge variant={journalPreview.closed ? "secondary" : "outline"}>{journalPreview.closed ? tr("msg-closed") : tr("gui-open")}</Badge>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
                  <span className="text-muted-foreground">{tr("gui-accounting-date")}</span><span className="font-medium sm:col-span-2">{journalPreview.accountingDate || "—"}</span>
                  <span className="text-muted-foreground">{tr("td-currency")}</span><span className="font-medium sm:col-span-2">{journalPreview.currency || "—"}</span>
                  <span className="text-muted-foreground">{tr("td-col-description")}</span><span className="break-words font-medium sm:col-span-2">{journalPreview.description || "—"}</span>
                </div>
                <div className="mt-2 border-t pt-2 text-[10px] text-muted-foreground">{tr("gui-source-row")}<span className="font-medium text-foreground">{table} #{recordId}</span></div>
              </div>
              <div className="space-y-1.5">
                {journalPreview.lines.map((line) => (
                  <div key={line.id || line.lineNumber} className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,auto)] items-start gap-2 rounded-md border px-2.5 py-2">
                    <Badge variant={line.side === tr("gui-debit") ? "secondary" : "outline"} className="text-[10px]">{line.side}</Badge>
                    <div className="min-w-0"><div className="break-words font-medium" title={line.account}>{line.account || tr("msg-no-account")}</div>{line.description && <div className="break-words text-muted-foreground" title={line.description}>{line.description}</div>}{(line.sourceTableName || line.sourceRecordId) && <div className="mt-0.5 break-words text-[10px] text-muted-foreground" title={`${line.sourceTableName} ${line.sourceRecordId}`}>{tr("builder-preview-th-source")}{line.sourceTableName || "record"}{line.sourceRecordId ? tr("dynamic-sourcerecordid", { sourceRecordId: line.sourceRecordId }) : ""}{line.sourceRowRevision ? tr("dynamic-row-rev-sourcerowrevision", { sourceRowRevision: line.sourceRowRevision }) : ""}</div>}{(line.originalCurrency || line.conversionEvidenceId) && <div className="mt-0.5 break-words text-[10px] text-muted-foreground">{tr("msg-original")}{line.originalAmount || "—"} {line.originalCurrency || "—"}{line.conversionEvidenceId ? tr("dynamic-evidence-conversionevidenceid", { conversionEvidenceId: line.conversionEvidenceId }) : ""}</div>}</div>
                    <div className="min-w-0 break-all text-right font-medium tabular-nums">{line.amount} {journalPreview.currency}</div>
                  </div>
                ))}
                {journalPreview.lines.length === 0 && <div className="rounded-md border border-dashed p-3 text-center text-muted-foreground">{tr("gui-no-active-lines")}</div>}
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/40 p-2.5 text-center tabular-nums">
                <div><div className="text-[10px] text-muted-foreground">{tr("gui-debit")}</div><div className="font-semibold">{journalPreview.totalDebit}</div></div>
                <div><div className="text-[10px] text-muted-foreground">{tr("gui-credit")}</div><div className="font-semibold">{journalPreview.totalCredit}</div></div>
                <div><div className="text-[10px] text-muted-foreground">{tr("gui-balance-cd")}</div><div className="font-semibold">{journalPreview.balance}</div></div>
              </div>
              {validationDiagnostics.length > 0 && <Alert><TriangleAlert className="h-4 w-4" /><AlertTitle className="text-xs">{tr("gui-record-diagnostics")}</AlertTitle><AlertDescription><ul className="mt-1 space-y-1">{validationDiagnostics.map((field) => <li key={field.def.dataKey}><span className="font-medium">{field.def.originalDisplayName}:</span> {field.diagnostic}</li>)}</ul></AlertDescription></Alert>}
            </div>
          )}</div>
          <DialogFooter><Button onClick={() => setShowPreview(null)}>{tr("import-progress-done-close")}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <LinkPicker open={!viewingArchived && linkPickerOpen} onOpenChange={setLinkPickerOpen} fieldName={linkPickerField} targetTable={linkPickerTarget} onSelect={(id) => updateField(linkPickerField, id)} />
      <WorkspacePicker open={workspacePickerOpen} onOpenChange={setWorkspacePickerOpen} onSelect={(p, t, id, version) => {
        requestExactRecord(p, t, id, version);
      }} />

      <Dialog open={pendingExactOpen !== null} onOpenChange={(open) => !open && setPendingExactOpen(null)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{tr("gui-discard-unsaved-changes")}</DialogTitle>
            <DialogDescription>
              {tr("msg-opening-another-record-will-replace-the-editor-the-loca")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingExactOpen(null)}>{tr("gui-keep-editing")}</Button>
            <Button variant="destructive" onClick={() => {
              const target = pendingExactOpen;
              if (target) {
                if (formRef.current) clearDraft(formRef.current);
                openExactRecordNow(target);
              }
            }}>{tr("gui-discard-and-open")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={conflictState !== null} onOpenChange={(open) => {
        if (!open) setConflictState(null);
      }}>
        <DialogContent className="grid max-h-[calc(100dvh-2rem)] max-w-4xl grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
          <DialogHeader>
            <DialogTitle>{tr("gui-review-concurrent-changes")}</DialogTitle>
            <DialogDescription>{tr("gui-this-record-changed-on-the-server-after-you-opened-it-c")}</DialogDescription>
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
                    <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">{tr("gui-no-field-level-differences-were-found-the-latest-server")}</div>
                  ) : changedFields.map((field) => (
                    <div key={field.dataKey} className="space-y-2 rounded-md border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-sm font-medium" title={field.displayName}>{field.displayName}</span>
                        <Badge variant={field.classification === "divergent" ? "default" : "outline"}>{conflictClassificationLabel(field.classification)}</Badge>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="min-w-0 rounded bg-muted/40 p-2">
                          <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{tr("gui-your-draft")}</div>
                          <div className="mt-1 break-words whitespace-pre-wrap text-sm">{field.mineValue || "—"}</div>
                        </div>
                        <div className="min-w-0 rounded bg-muted/40 p-2">
                          <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{tr("gui-current-server")}</div>
                          <div className="mt-1 break-words whitespace-pre-wrap text-sm">{field.serverValue || "—"}</div>
                        </div>
                      </div>
                      {field.classification === "divergent" && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 text-xs text-muted-foreground">{tr("gui-keep-2")}</span>
                          <Button size="xs" variant={conflictState.choices[field.dataKey] === "mine" ? "default" : "outline"} onClick={() => setConflictState((previous) => previous ? { ...previous, choices: { ...previous.choices, [field.dataKey]: "mine" } } : previous)}>{tr("gui-mine")}</Button>
                          <Button size="xs" variant={conflictState.choices[field.dataKey] === "server" ? "default" : "outline"} onClick={() => setConflictState((previous) => previous ? { ...previous, choices: { ...previous.choices, [field.dataKey]: "server" } } : previous)}>{tr("gui-server")}</Button>
                        </div>
                      )}
                      {field.classification === "server-refreshed" && <p className="text-xs text-muted-foreground">{tr("gui-this-value-is-server-owned-and-will-be-refreshed-automa")}</p>}
                    </div>
                  ))}
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setConflictState(null)}>{tr("gui-keep-editing")}</Button>
                  <Button variant="ghost" onClick={discardConflict}>{tr("gui-use-server-version")}</Button>
                  <Button disabled={missingChoices || busy} onClick={applyConflictChoices}>{tr("gui-apply-choices")}</Button>
                </DialogFooter>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {viewingArchived && <Alert className="border-amber-500/30 bg-amber-500/10"><AlertDescription className="text-xs">{tr("gui-archived-version-read-only")}</AlertDescription></Alert>}
    </div>
  );
}
