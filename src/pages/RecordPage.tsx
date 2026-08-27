import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useWorkspace, useUi } from "@/stores/app";
import { LinkPicker, WorkspacePicker } from "@/components/picker/LinkPicker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ArrowLeft, ArrowRight, TriangleAlert, CircleAlert, Focus } from "lucide-react";

import {
  type FieldBehaviour,
  resolveNewRowValues,
  todayDateString,
  midnightDateTime,
  todayForField,
} from "@/lib/forms/behaviour";
import { diagnosticsFor, semanticKindFor, dataFactsFor, parseDecimalExact } from "@/lib/forms/semantics";
import {
  type FieldDefinition,
  type FormStateShape,
  createEmptyFormState,
  syncBaseline,
  recomputeUnsavedChanges,
  setFieldValue,
  beginNewRow,
  pendingLinkHydrations,
  applyLinkHydration,
  resolveGoToDefinition,
  isFilterLockedField,
} from "@/lib/forms/state";
import { type FormTableScript, formScriptsFromResponse, clearDependentScriptFields } from "@/lib/forms/scripts";
import { buildFormValidationSet, validateFieldValue, validateFormBeforeSave, getValidationWarning, type FieldValidation } from "@/lib/forms/validation";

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
  carryRule: FieldBehaviour | "";
  carryWritable: boolean;
  linkDisplay?: string;
  filterLocked: boolean;
  isComputedScript: boolean;
};

const SYSTEM_COLS = new Set(["id", "deleted", "created_at", "row_revision"]);

function buildFieldDefinitions(columns: any[], profileDetails?: any, tableName?: string, scripts: FormTableScript[] = []): FieldDefinition[] {
  const tableDetail = (profileDetails?.tables ?? []).find((t: any) => t.name === tableName);
  const colBehaviors: Record<string, any> = tableDetail?.column_behaviors ?? tableDetail?.columnBehaviors ?? {};
  const currentTypes: Record<string, string> = {};
  for (const col of tableDetail?.columns ?? []) {
    if (col.name) currentTypes[col.name] = col.field_type ?? col.fieldType ?? "";
  }

  const projections = new Set<string>();
  for (const col of tableDetail?.columns ?? []) {
    const beh = colBehaviors[col.name];
    if (beh?.generated_from?.includes(".")) projections.add(col.name);
  }

  // Computed targets from Steel scripts — same as FormState::set_table_scripts
  const computedTargets = new Set(scripts.filter((s) => s.clientEvaluable).map((s) => s.targetColumn));

  const defs: FieldDefinition[] = [];
  for (const col of columns) {
    if (SYSTEM_COLS.has(col.name)) continue;
    if (projections.has(col.name)) continue;
    const logical = currentTypes[col.name] ?? "";
    const isLink = logical.toLowerCase().startsWith("link(");
    if (isLink && col.name === "segment") continue;
    const target = isLink ? logical.trim().slice(5, -1).toLowerCase() : undefined;
    const isComputedScript = computedTargets.has(col.name);
    const isComputed = !!col.read_only || !!col.generated || isComputedScript;
    defs.push({
      originalDisplayName: col.name,
      displayName: isComputed ? `${col.name} [auto]` : col.name,
      dataKey: col.name,
      dataType: col.data_type ?? logical ?? "text",
      isLink,
      isComputed,
      linkTargetTable: target,
    });
  }

  for (const def of [...defs].filter((d) => d.isLink)) {
    const targetDetail = (profileDetails?.tables ?? []).find((t: any) => t.name === def.linkTargetTable);
    const displayCols: string[] = targetDetail?.row_display_columns ?? targetDetail?.rowDisplayColumns ?? [];
    for (let i = 1; i < displayCols.length; i++) {
      const colName = displayCols[i];
      const colType = (targetDetail?.columns ?? []).find((c: any) => c.name === colName)?.field_type ?? "text";
      defs.push({
        originalDisplayName: `${def.linkTargetTable}.${colName}`,
        displayName: `${def.linkTargetTable}.${colName} [auto]`,
        dataKey: `__link_display_${def.dataKey}_${i}`,
        dataType: colType,
        isLink: false,
        isComputed: true,
      });
    }
  }

  // Child references — reverse FKs showing count of child rows (UiService::load_table_view child_references)
  // Each profile table that depends_on this table becomes a read-only count field.
  const allTables: any[] = (profileDetails?.tables ?? []) as any[];
  for (const candidate of allTables) {
    const deps: any[] = candidate.depends_on ?? candidate.dependsOn ?? [];
    for (const dep of deps) {
      const depTable: string = typeof dep === "string" ? dep : (dep.table_name ?? dep.tableName ?? "");
      if (depTable !== tableName) continue;
      const childTable: string = candidate.name;
      const dataKey = `__child_${childTable}`;
      if (defs.some((d) => d.dataKey === dataKey)) continue;
      defs.push({
        originalDisplayName: childTable,
        displayName: `${childTable} [children]`,
        dataKey,
        dataType: "count",
        isLink: false,
        isComputed: true,
      });
    }
  }
  return defs;
}

export default function RecordPage() {
  const ws = useWorkspace();
  const ui = useUi();
  const nav = useNavigate();

  const table = ws.selectedTable;
  const profile = ws.selectedProfileForTable || ws.selectedProfile;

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
  const [filtered, setFiltered] = useState(false);
  const [showPreview, setShowPreview] = useState<null | "ledger" | "carry">(null);
  const [carryPreviewRows, setCarryPreviewRows] = useState<Array<[string, string]>>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkPickerField, setLinkPickerField] = useState("");
  const [linkPickerTarget, setLinkPickerTarget] = useState("");
  const [workspacePickerOpen, setWorkspacePickerOpen] = useState(false);
  const [viewingArchived, setViewingArchived] = useState(false);

  const formRef = useRef<FormStateShape | null>(null);
  formRef.current = form;

  const recordId = form ? (form.id ? String(form.id) : "") : "";
  const dirty = !!form?.hasUnsavedChanges;

  useEffect(() => {
    document.documentElement.setAttribute("data-dirty", dirty ? "true" : "false");
    return () => document.documentElement.setAttribute("data-dirty", "false");
  }, [dirty]);

  const [autocompleteSuggestions, setAutocompleteSuggestions] = useState<any[]>([]);
  const [autocompleteLoading, setAutocompleteLoading] = useState(false);

  useEffect(() => {
    if (!form || !editing || !activeView?.def.isLink || !activeView.def.linkTargetTable) {
      setAutocompleteSuggestions([]);
      return;
    }
    const target = activeView.def.linkTargetTable;
    const query = activeView.value.trim();
    let cancelled = false;
    setAutocompleteLoading(true);
    const t = setTimeout(async () => {
      try {
        const res: any = await api.search(profile, target, query, 8, 0);
        if (cancelled) return;
        const hits: any[] = res.hits ?? res.results ?? [];
        setAutocompleteSuggestions(
          hits.map((h: any) => ({
            id: String(h.id),
            label: (h.row_display_values ?? h.rowDisplayValues ?? []).join(" · ") || String(h.id),
          })),
        );
      } catch {
        if (!cancelled) setAutocompleteSuggestions([]);
      } finally {
        if (!cancelled) setAutocompleteLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [form, editing, activeView?.def.isLink, activeView?.def.linkTargetTable, activeView?.value, profile]);

  // Keyboard navigation for the ALL FIELDS list — ArrowUp/Down moves active field (view mode)
  useEffect(() => {
    if (editing) return;
    const handler = (e: KeyboardEvent) => {
      if (!form || fieldViews.length === 0) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((prev) => Math.min(prev + 1, fieldViews.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((prev) => Math.max(prev - 1, 0));
      } else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
        // Enter on a field row is already handled by click; allow Enter to enter edit mode
        if (fieldViews[active] && !fieldViews[active].def.isComputed && !fieldViews[active].filterLocked) {
          setEditing(true);
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [editing, form, fieldViews, active]);

  async function hydrateLinks(next: FormStateShape) {
    const pendings = pendingLinkHydrations(next);
    for (const p of pendings) {
      try {
        const res: any = await api.getRecord(profile, p.tableName, p.id);
        const data: Record<string, string> = res.row?.data ?? res.data ?? {};
        const parts: string[] = res.row_display_values ?? res.rowDisplayValues ?? Object.values(data).slice(0, 2).map(String);
        applyLinkHydration(next, p.fieldIndex, parts.length ? parts : [String(p.id)], p.id);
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

  async function loadLast() {
    if (!profile || !table) return;
    setBusy(true);
    setError("");
    try {
      const [last, structure, details, scriptsRes, validationRes] = await Promise.all([
        api.getLastRecord(profile, table),
        api.getTableStructure(profile, table).catch(() => ({ columns: [] }) as any),
        api.getProfileDetails(profile).catch(() => null as any),
        api.getTableScripts(profile, table).catch(() => ({ scripts: [] }) as any),
        api.getTableValidation(profile, table).catch(() => ({ fields: [] }) as any),
      ]);
      const scripts = formScriptsFromResponse(scriptsRes);
      setTableScripts(scripts);
      // Build validation set — mirrors `UiService::load_table_view` + `build_form_validation_set`
      // Fetch raw validations first to shape defs, then build per-field map once defs are known.
      const rawValidations: FieldValidation[] = (validationRes.fields ?? validationRes.validations ?? []) as any[];
      const row = last.row ?? last.data ?? last;
      const data: Record<string, string> = row?.data ?? row ?? {};
      const cols: any[] = structure.columns ?? structure.table_structure?.columns ?? [];
      const defs = buildFieldDefinitions(cols, details, table, scripts);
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
      try {
        const key = `form_nav:${next.ownerProfile}/${table}`;
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") next.carryRules = parsed as Record<string, FieldBehaviour>;
        }
      } catch {}

      for (let i = 0; i < defs.length; i++) {
        const dk = defs[i].dataKey;
        if (dk.startsWith("__link_display_") || dk.startsWith("__child_")) continue;
        // Computed script targets are hydrated from dependency cache server-side; keep placeholder until server recomputes
        next.values[i] = data[dk] != null ? String(data[dk]) : "";
      }
      const idRaw = data.id ?? row?.id ?? last.last_id ?? last.lastId ?? "";
      const idNum = Number(idRaw);
      next.id = Number.isFinite(idNum) && idNum > 0 ? idNum : 0;
      next.rowRevision = Number(data.row_revision ?? data.rowRevision ?? row?.row_revision ?? 0) || 0;
      const lastIdNum = Number(last.last_id ?? last.lastId ?? idNum ?? 0);
      next.totalCount = Number.isFinite(lastIdNum) && lastIdNum > 0 ? lastIdNum : next.id > 0 ? next.id : 0;
      next.currentPosition = next.totalCount > 0 ? Math.max(next.totalCount, next.id || 1) : 1;
      if (next.id === 0) {
        beginNewRow(next);
        setEditing(true);
      } else {
        syncBaseline(next);
        await hydrateLinks(next);
        recomputeUnsavedChanges(next);
        setEditing(false);
      }
      setForm(next);
      setActive(0);
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (table) loadLast();
    else nav("/tables");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, profile]);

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
      const facts = dataFactsFor(kind, value);
      const modified = !form.referenceDisplayFields.has(idx) && !form.childReferenceFields.has(idx) && value !== (form.baselineValues[idx] ?? "");
      const isBoolean = def.dataType.toLowerCase().includes("bool");
      const carryRule = (form.carryRules[def.dataKey] ?? "") as FieldBehaviour | "";
      const carryWritable =
        !def.isComputed &&
        !isFilterLockedField(form, idx) &&
        !form.referenceDisplayFields.has(idx) &&
        !form.childReferenceFields.has(idx) &&
        !form.serverOwnedFields.has(idx) &&
        !form.quantityLedgerFields.has(idx);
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
        carryRule,
        carryWritable,
        linkDisplay: form.linkDisplayMap[idx],
        filterLocked: isFilterLockedField(form, idx),
        isComputedScript: computedSet.has(def.dataKey),
      };
    });
  }, [form, tableScripts, fieldValidations]);

  const activeView = fieldViews[active];

  function updateField(dataKey: string, value: string) {
    if (!form) return;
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
    setForm(next);
  }

  function handleCarryPreview() {
    if (!form) return;
    const todayDate = todayDateString(form.userTimezone);
    const todayDT = midnightDateTime(todayDate);
    const fields = form.fields.map((f, idx) => ({
      dataKey: f.dataKey,
      current: (() => {
        if (isFilterLockedField(form, idx)) return form.activeFilter!.lockedValues[f.dataKey] ?? "";
        if (form.quantityLedgerFields.has(idx)) return "0";
        if (form.childReferenceFields.has(idx)) return "empty";
        return "";
      })(),
      writable:
        !f.isComputed &&
        !isFilterLockedField(form, idx) &&
        !form.referenceDisplayFields.has(idx) &&
        !form.childReferenceFields.has(idx) &&
        !form.serverOwnedFields.has(idx) &&
        !form.quantityLedgerFields.has(idx),
    }));
    const sources = {
      lastRow: (() => {
        if (form.id > 0) {
          const m: Record<string, string> = {};
          form.fields.forEach((f, i) => (m[f.dataKey] = form.values[i] ?? ""));
          return m;
        }
        return form.lastRowValues;
      })(),
      sticky: form.stickyValues,
      today: todayDate,
    };
    const resolved = resolveNewRowValues(fields, form.carryRules, sources);
    const rows: Array<[string, string]> = [];
    resolved.forEach((v, idx) => {
      if (v === null) return;
      let val = v;
      const rule = form.carryRules[form.fields[idx].dataKey];
      if (rule === "today") {
        val = todayForField({ fieldType: form.fields[idx].dataType, todayDate, todayDateTime: todayDT });
      }
      rows.push([form.fields[idx].originalDisplayName, val === "" ? "(empty)" : val]);
    });
    setCarryPreviewRows(rows);
    setShowPreview("carry");
  }

  async function handleSave(opts?: { andNext?: boolean }) {
    if (!form || !profile || !table) return;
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
            setError(`Invalid value for '${form.fields[i].originalDisplayName}': ${r.error}`);
            setActive(i);
            return;
          }
        }
      } else {
        const diags = diagnosticsFor(kind, form.values[i] ?? "");
        const err = diags.find((d) => d.level === "error");
        if (err) {
          setError(`Invalid value for '${form.fields[i].originalDisplayName}': ${err.message}`);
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
      if (form.id) {
        await api.updateRecord(profile, table, Number(form.id), data, form.rowRevision);
      } else {
        const res: any = await api.createRecord(profile, table, data);
        const insertedId = res.inserted_id ?? res.insertedId ?? res.id ?? 0;
        if (insertedId) {
          const next: FormStateShape = { ...form, id: Number(insertedId), rowRevision: Number(res.row_revision ?? res.rowRevision ?? 0) } as any;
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
          setForm(next);
        }
      }
      if (opts?.andNext) {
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
        beginNewRow(next);
        setForm(next);
        setActive(0);
        setEditing(true);
      } else {
        await loadLast();
      }
      setEditing(false);
      ui.setStatus("Saved");
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      setError(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handlePrevNext(dir: -1 | 1) {
    if (!form || !profile || !table || !form.id) return;
    setBusy(true);
    setError("");
    try {
      const r: any = await api.getAdjacentRecord(profile, table, Number(form.id), dir);
      const data: Record<string, string> = r.row?.data ?? r.data ?? {};
      if (!data || Object.keys(data).length === 0) {
        if (dir > 0) {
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
          beginNewRow(next);
          setForm(next);
          setEditing(true);
          setActive(0);
        }
        return;
      }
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
        id: Number(data.id ?? r.row?.id ?? 0) || Number(form.id) + dir,
        rowRevision: Number(data.row_revision ?? data.rowRevision ?? 0),
        totalCount: form.totalCount,
        currentPosition: Number(data.id ?? 0) || form.currentPosition + dir,
      };
      syncBaseline(next);
      await hydrateLinks(next);
      recomputeUnsavedChanges(next);
      setForm(next);
      setActive(0);
      setEditing(false);
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!recordId) return;
    setBusy(true);
    try {
      await api.deleteRecord(profile, table, Number(recordId), form?.rowRevision ?? 0);
      setConfirmDelete(false);
      await loadLast();
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive() {
    if (!recordId) return;
    setBusy(true);
    try {
      await api.archiveRecord(profile, table, Number(recordId));
      setConfirmArchive(false);
      setViewingArchived(true);
      ui.setStatus("Archived");
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  function handleGoToDefinition(view: FieldView) {
    if (!form) return;
    const target = resolveGoToDefinition(form, view.index);
    if (!target) {
      setError("Go-to-definition unavailable for this field.");
      return;
    }
    if (target.kind === "row") {
      const [p, t] = target.path.split("/");
      ws.setSelectedTable(t, p);
      api.getRecord(p, t, target.recordId).then((r: any) => {
        void (r.row?.data ?? r.data ?? {});
      }).catch((e: any) => setError(String(e)));
    } else if (target.kind === "newRow") {
      const [p, t] = target.path.split("/");
      ws.setSelectedTable(t, p);
    }
  }

  if (!table) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        No table selected. <Button variant="link" onClick={() => nav("/tables")}>Choose a table</Button>
      </div>
    );
  }

  if (!form) {
    return <div className="p-6 text-sm text-muted-foreground">{busy ? "Loading form…" : "Loading…"}</div>;
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Button variant="ghost" size="sm" onClick={() => nav("/tables")}><ArrowLeft className="h-4 w-4" /> Tables</Button>
        <span>/</span><span className="truncate">{table}</span>
        <span className="truncate text-muted-foreground/70">· {profile}</span>
        <div className="ml-auto flex gap-2">
          {filtered && <Badge variant="secondary">FILTERED</Badge>}
          {dirty && <Badge variant="secondary" className="bg-amber-500/15 text-amber-900 dark:text-amber-200 border-amber-500/30">UNSAVED DRAFT</Badge>}
          {busy && <Badge>Working…</Badge>}
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between">
            <div>
              <CardTitle className="text-xl">{table}</CardTitle>
              <p className="text-xs text-muted-foreground">{editing ? "Editing record" : "Record details"}{form.isGlobal ? " · global" : ""}{tableScripts.length ? ` · ${tableScripts.length} script(s)` : ""}</p>
            </div>
            <div className="text-right">
              <div className="text-sm font-semibold">{recordId ? `Record #${recordId}` : "New entry"} <span className="font-normal text-muted-foreground">· {form.currentPosition} of {form.totalCount || "—"}</span></div>
              <div className="text-xs text-muted-foreground">{form.totalCount === 0 ? "No saved rows" : `${form.totalCount} rows`}</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button variant="outline" size="sm" disabled={busy || !form.id} onClick={() => handlePrevNext(-1)}><ArrowLeft className="h-4 w-4" /> Previous</Button>
            <Button variant="outline" size="sm" disabled={busy || !form.id} onClick={() => handlePrevNext(1)}>Next <ArrowRight className="h-4 w-4" /></Button>
            <Button variant="ghost" size="sm" onClick={() => setToolsOpen((v) => !v)}>{toolsOpen ? "Hide actions" : "More actions…"}</Button>
            <div className="ml-auto flex gap-2">
              {!editing ? (
                <>
                  <Button size="sm" disabled={busy} onClick={() => setEditing(true)}>Edit record</Button>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => {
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
                    beginNewRow(next);
                    setForm(next);
                    setActive(0);
                    setEditing(true);
                  }}>New record</Button>
                </>
              ) : (
                <>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => { setEditing(false); if (dirty) loadLast(); }}>{dirty ? "Discard changes" : "Cancel"}</Button>
                  <Button size="sm" disabled={busy || !dirty} onClick={() => handleSave()}>Save</Button>
                  <Button size="sm" variant="secondary" disabled={busy || !dirty} onClick={() => handleSave({ andNext: true })}>Save & next</Button>
                </>
              )}
            </div>
          </div>
          {toolsOpen && (
            <div className="rounded-lg border bg-muted/30 p-3 space-y-3 mt-3">
              <div className="flex gap-2">
                <Input value={filterQ} onChange={(e) => setFilterQ(e.target.value)} placeholder="Filter records in this table" className="flex-1" onKeyDown={(e) => e.key === "Enter" && setFiltered(!!filterQ)} />
                <Button size="sm" disabled={!filterQ || busy} onClick={() => setFiltered(true)}>Filter</Button>
                {filtered && <Button size="sm" variant="ghost" onClick={() => { setFiltered(false); setFilterQ(""); }}>Clear filter</Button>}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setShowPreview("ledger")}>Ledger preview</Button>
                <Button size="sm" variant="outline" onClick={handleCarryPreview}>New-row carry preview</Button>
                <Button size="sm" variant="outline" onClick={() => setWorkspacePickerOpen(true)}>Browse rows…</Button>
                <Button size="sm" variant="outline" onClick={() => setWorkspacePickerOpen(true)}>Workspace search…</Button>
                <div className="ml-auto flex gap-2">
                  <Button size="sm" variant="outline" disabled={busy || !recordId || confirmArchive} onClick={() => setConfirmArchive(true)}>Archive version</Button>
                  <Button size="sm" variant="destructive" disabled={busy || !recordId || confirmDelete} onClick={() => setConfirmDelete(true)}>Delete record</Button>
                </div>
              </div>
            </div>
          )}
        </CardHeader>
      </Card>

      {error && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap break-words">{error}</AlertDescription></Alert>}

      {confirmDelete && (
        <Alert variant="destructive" className="flex items-center justify-between">
          <div><AlertTitle>Delete record #{recordId} permanently?</AlertTitle><AlertDescription>This cannot be undone.</AlertDescription></div>
          <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => setConfirmDelete(false)}>Keep record</Button><Button variant="destructive" size="sm" disabled={busy} onClick={handleDelete}>Delete permanently</Button></div>
        </Alert>
      )}
      {confirmArchive && (
        <Alert className="flex items-center justify-between border-amber-500/30 bg-amber-500/10">
          <div><AlertTitle>Archive the current version of record #{recordId}?</AlertTitle><AlertDescription className="text-amber-900 dark:text-amber-200">Existing references keep this archived version. New references use the next version.</AlertDescription></div>
          <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => setConfirmArchive(false)}>Cancel</Button><Button size="sm" disabled={busy} onClick={handleArchive}>Archive version</Button></div>
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1.85fr] gap-3">
        <Card className="h-fit">
          <CardHeader className="py-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold tracking-wider text-muted-foreground">FORM FIELDS</span>
              <span className="text-xs text-muted-foreground">{fieldViews.length} fields</span>
            </div>
          </CardHeader>
          <Separator />
          {fieldViews.length === 0 ? <CardContent className="py-10 text-center text-sm text-muted-foreground">{busy ? "Loading record…" : "No fields to display"}</CardContent> : (
            <CardContent className="p-3 space-y-3">
              {activeView && (
                <div className="rounded-lg border bg-muted/20 p-3 space-y-3">
                  <div className="flex items-center gap-2">
                    <Badge variant={editing ? "default" : "secondary"}>{editing ? "EDIT" : "VIEW"}</Badge>
                    <span className="font-semibold text-sm">{activeView.def.originalDisplayName}</span>
                    <span className="text-xs text-muted-foreground">{activeView.def.dataType}</span>
                    {activeView.isComputedScript && <Badge variant="outline" className="text-[10px]">computed</Badge>}
                    {activeView.modified && <Badge variant="secondary" className="ml-auto bg-amber-500/15 text-amber-900 dark:text-amber-200">MODIFIED</Badge>}
                    {activeView.filterLocked && <Badge variant="outline" className="ml-auto">FILTER-LOCKED</Badge>}
                  </div>
                  {activeView.linkDisplay && <div className="text-xs text-muted-foreground">→ {activeView.linkDisplay}</div>}
                  {activeView.isComputedScript && !editing && <p className="text-xs text-muted-foreground">Computed by Steel script — server derives this value on save.</p>}
                  {editing && !activeView.def.isComputed && !activeView.filterLocked && !activeView.isBoolean ? (
                    <div className="space-y-2">
                      {activeView.def.dataType.toLowerCase().includes("text") && activeView.def.originalDisplayName.length > 20 ? (
                        <Textarea value={activeView.value} onChange={(e) => updateField(activeView.def.dataKey, e.target.value)} placeholder={`Enter ${activeView.def.originalDisplayName}`} />
                      ) : (
                        <Input value={activeView.value} onChange={(e) => updateField(activeView.def.dataKey, e.target.value)} placeholder={`Enter ${activeView.def.originalDisplayName}`} type={activeView.def.dataType.toLowerCase().includes("decimal") || activeView.def.dataType.toLowerCase().includes("numeric") ? "text" : activeView.def.dataType.toLowerCase().includes("password") ? "password" : "text"} />
                      )}
                      {activeView.def.isLink && activeView.def.linkTargetTable && (autocompleteSuggestions.length > 0 || autocompleteLoading) && (
                        <div className="rounded-md border bg-card shadow-sm overflow-hidden">
                          {autocompleteLoading && autocompleteSuggestions.length === 0 ? (
                            <div className="px-3 py-2 text-xs text-muted-foreground">Searching…</div>
                          ) : (
                            autocompleteSuggestions.map((s) => (
                              <button key={s.id} onClick={() => updateField(activeView.def.dataKey, s.id)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent">
                                <span className="flex-1 truncate">{s.label}</span>
                                <Badge variant="outline" className="shrink-0 text-[10px]">#{s.id}</Badge>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  ) : editing && activeView.isBoolean ? (
                    <div className="flex gap-2">
                      <Button size="sm" variant={activeView.value === "true" ? "default" : "outline"} onClick={() => updateField(activeView.def.dataKey, "true")}>Yes</Button>
                      <Button size="sm" variant={activeView.value === "false" ? "default" : "outline"} onClick={() => updateField(activeView.def.dataKey, "false")}>No</Button>
                      <Button size="sm" variant="ghost" onClick={() => updateField(activeView.def.dataKey, "")}>Not set</Button>
                    </div>
                  ) : (
                    <div className="text-sm break-words">{activeView.displayValue || "—"}</div>
                  )}
                  {activeView.diagnostic && (
                    <div className={`flex gap-2 text-xs ${activeView.diagnosticLevel === "warning" ? "text-amber-600" : "text-destructive"}`}>
                      {activeView.diagnosticLevel === "warning" ? <TriangleAlert className="h-4 w-4 shrink-0" /> : <CircleAlert className="h-4 w-4 shrink-0" />} <span>{activeView.diagnostic}</span>
                    </div>
                  )}
                  {activeView.details && <div className="text-xs text-muted-foreground">{activeView.details}</div>}
                  {activeView.facts.length > 0 && (
                    <div className="rounded border bg-card p-2 space-y-1">
                      {activeView.facts.map(([k, v]) => (
                        <div key={k} className="flex justify-between text-xs"><span className="text-muted-foreground">{k}</span><span className="font-medium">{v}</span></div>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {activeView.carryWritable && (
                      <label className="flex items-center gap-1.5 text-xs">
                        <span className="text-muted-foreground">Carry:</span>
                        <select
                          value={activeView.carryRule || "unset"}
                          onChange={(e) => {
                            const v = e.target.value as FieldBehaviour | "unset";
                            if (!form) return;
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
                            if (v === "unset") delete (next.carryRules as any)[activeView.def.dataKey];
                            else (next.carryRules as any)[activeView.def.dataKey] = v as FieldBehaviour;
                            setForm(next);
                            try {
                              const key = `form_nav:${next.ownerProfile}/${next.tableName}`;
                              localStorage.setItem(key, JSON.stringify(next.carryRules));
                            } catch {}
                          }}
                          className="h-7 rounded-md border bg-background px-2 text-xs"
                          title="What this field carries into a new row — mirrors TUI :carry (copy/sticky/+1/today/clear/unset)"
                        >
                          <option value="unset">unset</option>
                          <option value="copy">copy (last row)</option>
                          <option value="sticky">sticky (last typed)</option>
                          <option value="+1">+1 (increment)</option>
                          <option value="today">today</option>
                          <option value="clear">clear</option>
                        </select>
                      </label>
                    )}
                    {activeView.def.isLink && activeView.def.linkTargetTable && (
                      <Button variant="outline" size="sm" onClick={() => { setLinkPickerField(activeView.def.dataKey); setLinkPickerTarget(activeView.def.linkTargetTable!); setLinkPickerOpen(true); }}>Choose related…</Button>
                    )}
                    {activeView.def.isLink && (
                      <Button variant="outline" size="sm" onClick={async () => {
                        if (!activeView.value) { setLinkPickerField(activeView.def.dataKey); setLinkPickerTarget(activeView.def.linkTargetTable ?? ""); setLinkPickerOpen(true); return; }
                        handleGoToDefinition(activeView);
                      }}>{activeView.value ? "Open related" : "New related"}</Button>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          )}
        </Card>

        <Card className="min-h-[320px]">
          <CardHeader className="py-3 bg-muted/30">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold tracking-wider text-muted-foreground">ALL FIELDS</span>
              <span className="text-xs text-muted-foreground">Click a row to edit</span>
            </div>
          </CardHeader>
          <Separator />
          <ScrollArea className="h-[420px]">
            <div className="divide-y">
              {fieldViews.map((f) => (
                <button key={f.def.dataKey} onClick={() => setActive(f.index)} className={`flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-accent ${f.index === active ? "bg-accent" : f.index % 2 === 0 ? "bg-card" : "bg-muted/20"}`}>
                  {f.index === active ? <Focus className="h-4 w-4 text-primary shrink-0" /> : <span className="w-4 shrink-0" />}
                  <div className="w-[190px] shrink-0">
                    <div className={`text-xs font-semibold truncate ${f.index === active ? "text-primary" : ""}`}>{f.def.originalDisplayName} {f.isComputedScript && <span className="font-normal text-muted-foreground">[auto]</span>}</div>
                    <div className="text-[10px] text-muted-foreground truncate">{f.def.dataType}{f.filterLocked ? " · locked" : ""}{f.isComputedScript ? " · computed" : ""}</div>
                  </div>
                  <div className="flex-1 truncate text-sm">{f.linkDisplay ?? f.displayValue}</div>
                  {f.modified && <Badge variant="secondary" className="shrink-0 bg-amber-500/15 text-amber-900 dark:text-amber-200">MODIFIED</Badge>}
                  {f.diagnostic && (f.diagnosticLevel === "warning" ? <TriangleAlert className="h-3 w-3 text-amber-500 shrink-0" /> : <CircleAlert className="h-3 w-3 text-destructive shrink-0" />)}
                  {f.index === active && <div className="h-full w-1 self-stretch bg-primary rounded-full" />}
                </button>
              ))}
            </div>
          </ScrollArea>
        </Card>
      </div>

      <Dialog open={!!showPreview} onOpenChange={(o) => !o && setShowPreview(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{showPreview === "ledger" ? "Ledger preview" : "New-row carry preview"}</DialogTitle>
            <DialogDescription>{showPreview === "ledger" ? "How this record posts to the ledger." : "What the next new row will carry over (from sticky/last-row/today rules)."}</DialogDescription>
          </DialogHeader>
          {showPreview === "carry" ? (
            carryPreviewRows.length === 0 ? (
              <div className="rounded-lg border p-4 text-sm text-muted-foreground">No carry rules configured for {table}. Set them per-field (copy/sticky/+1/today/clear) — next row will be blank.</div>
            ) : (
              <div className="rounded-lg border overflow-hidden">
                <Table>
                  <TableHeader><TableRow><TableHead>Field</TableHead><TableHead>Carried value</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {carryPreviewRows.map(([k, v]) => (
                      <TableRow key={k}><TableCell className="font-medium">{k}</TableCell><TableCell className="font-mono text-sm">{v}</TableCell></TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )
          ) : (
            <div className="rounded-lg border p-4 text-sm text-muted-foreground">Preview content loaded from the server for {table}.</div>
          )}
          <DialogFooter><Button onClick={() => setShowPreview(null)}>Close</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <LinkPicker open={linkPickerOpen} onOpenChange={setLinkPickerOpen} fieldName={linkPickerField} targetTable={linkPickerTarget} onSelect={(id) => updateField(linkPickerField, id)} />
      <WorkspacePicker open={workspacePickerOpen} onOpenChange={setWorkspacePickerOpen} onSelect={(p, t, id) => {
        ws.setSelectedTable(t, p);
        api.getRecord(p, t, id).then((r: any) => {
          void (r.row?.data ?? r.data ?? {});
        }).catch((e: any) => setError(String(e)));
      }} />

      {viewingArchived && <Alert className="border-amber-500/30 bg-amber-500/10"><AlertDescription>Archived version · read only</AlertDescription></Alert>}
    </div>
  );
}
