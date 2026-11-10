import { clearSourcedDependents, sourcedValueUsesOrdinaryInput, ValueSourceKind } from "./sourcedValues.ts";
import type { CompanionRole } from "../currencyConversion";
import { translate as uiMessage } from "../../i18n";
import { hasCompanyDraft } from "./companies.ts";
// Port of `client/src/pages/forms/state.rs` core + `behaviour.rs` glue.
// Browser-friendly FormState shape that `RecordPage` can own via React state.
// Keeps wire parity with the TUI: dirty = values vs baseline, carry = sticky/lastRow/today,
// new-row slot = currentPosition > totalCount.

import {
  type FieldBehaviour,
  type NewRowField,
  type NewRowSources,
  resolveNewRowValues,
  todayDateString,
  midnightDateTime,
  todayForField,
} from "./behaviour.ts";
import { diagnosticsFor, semanticKindFor, type Diagnostic } from "./semantics.ts";
import { normalizeRecordId } from "./openExactRecord.ts";
import { carryMappingValue, carryRulesFingerprint, type CarryMappings, type CarryTransfers } from "./carryMappings.ts";
import { carrySourceFromSavedRow } from "./carrySource.ts";
import { linkDisplayValue, linkProjectionUpdates } from "./linkSuggestions.ts";
import type { ResolvedLink } from "./linkVersions.ts";
import type { SaveOperation } from "./saveOperation.ts";

export type FieldDefinition = {
  originalDisplayName: string;
  displayName: string;
  dataKey: string;
  dataType: string;
  generatedFrom?: string;
  generatedRole?: CompanionRole;
  conversionInputs?: string[];
  hiddenFromForms?: boolean;
  sourcedBy?: string;
  valueSource?: { options: import("./sourcedValues").ValueSourceOption[] };
  companySource?: { linkColumn: string; options: { value: string; directory: import("./companies").CompanyDirectory }[] };
  catalogReference?: "table" | "column";
  isLink: boolean;
  isAccountNumber?: boolean;
  isComputed: boolean;
  linkTargetTable?: string;
  linkDisplayColumns?: string[];
  linkDisplayTypes?: string[];
  childReference?: { table: string; column: string };
  linkedValue?: { linkColumn: string; sourceColumn: string };
  /** The currency a fixed money column is in. No column holds it; it is only shown. */
  fixedCurrency?: string;
  /** This column is the row's currency, and the user may choose it. */
  currencyChoice?: boolean;
  /** This column is the row's currency and follows a source, so even read-only it travels with the amounts. */
  sourcedCurrency?: boolean;
};

export type FormFilter = {
  freeQuery: string;
  lockedValues: Record<string, string>; // dataKey -> value every new row must keep
};

export type PendingLinkHydration = {
  fieldIndex: number;
  tableName: string;
  id: string;
  version: number;
};

export type FormStateShape = {
  id: string;
  rowRevision: number;
  profileName: string;
  ownerProfile: string;
  tableName: string;
  isGlobal: boolean;
  totalCount: number;
  currentPosition: number; // 1-based; > totalCount = new-row slot
  activeFilter: FormFilter | null;
  fields: FieldDefinition[];
  values: string[]; // parallel to fields
  baselineValues: string[];
  hasUnsavedChanges: boolean;
  carryRules: Record<string, FieldBehaviour>;
  carryTransfers?: CarryTransfers;
  stickyValues: Record<string, string>; // last typed per dataKey
  lastRowValues: Record<string, string>; // last saved row left
  linkDisplayMap: Record<number, string>; // fieldIndex -> joined Row display column values
  companyQueries?: Record<string, string>;
  resolvedLinks?: Record<string, ResolvedLink>;
  // server-owned / computed bookkeeping that gates carry
  quantityLedgerFields: Set<number>;
  serverOwnedFields: Set<number>;
  referenceDisplayFields: Set<number>; // indices that are read-only projections of a link
  childReferenceFields: Set<number>;
  userTimezone?: string;
  createOperation?: SaveOperation;
};

export function createEmptyFormState(
  profileName: string,
  tableName: string,
  fields: FieldDefinition[],
  opts?: Partial<Pick<FormStateShape, "isGlobal" | "userTimezone" | "carryRules">>,
): FormStateShape {
  const values = fields.map((field) => field.dataType === "exchange_rate_mode" ? "none" : "");
  return {
    id: "",
    rowRevision: 0,
    profileName,
    ownerProfile: profileName,
    tableName,
    isGlobal: false,
    totalCount: 0,
    currentPosition: 1,
    activeFilter: null,
    fields,
    values: [...values],
    baselineValues: [...values],
    hasUnsavedChanges: false,
    carryRules: {},
    carryTransfers: {},
    stickyValues: {},
    lastRowValues: {},
    linkDisplayMap: {},
    quantityLedgerFields: new Set(),
    serverOwnedFields: new Set(),
    referenceDisplayFields: new Set(),
    childReferenceFields: new Set(),
    ...opts,
  } as FormStateShape;
}

// ── baseline / dirty ───────────────────────────────────────────────────────

export function syncBaseline(state: FormStateShape): void {
  state.companyQueries = {};
  state.baselineValues = [...state.values];
  state.hasUnsavedChanges = false;
}

export function recomputeUnsavedChanges(state: FormStateShape): void {
  state.hasUnsavedChanges = hasCompanyDraft(state.companyQueries) || state.values.some((v, i) => {
    if (state.referenceDisplayFields.has(i) || state.childReferenceFields.has(i) || state.fields[i]?.linkedValue) return false;
    return v !== (state.baselineValues[i] ?? "");
  });
}

export function setFieldValue(state: FormStateShape, index: number, value: string, markUnsaved: boolean): void {
  // filter-locked values are immutable
  if (isFilterLockedField(state, index) && state.activeFilter?.lockedValues[state.fields[index].dataKey] !== value) {
    return;
  }
  if (state.values[index] === value) return;
  state.values[index] = value;
  if (markUnsaved) {
    clearSourcedDependents(state.fields, state.fields[index], (key) => {
      const dependent = state.fields.findIndex((field) => field.dataKey === key);
      if (dependent >= 0) { state.values[dependent] = ""; delete state.linkDisplayMap[dependent]; }
      state.resolvedLinks = { ...state.resolvedLinks };
      delete state.resolvedLinks[key];
      state.companyQueries = { ...state.companyQueries };
      delete state.companyQueries[key];
      state.fields.forEach((field, fieldIndex) => {
        if (field.linkedValue?.linkColumn === key || field.dataKey.startsWith(`__link_display_${key}_`)) state.values[fieldIndex] = "";
      });
    });
    for (const field of state.fields) {
      const selector = state.fields.find((candidate) => candidate.dataKey === field.sourcedBy);
      if (selector?.valueSource?.options.some((option) => option.kind === ValueSourceKind.Table && option.linkColumn === state.fields[index].dataKey)) {
        state.values[state.fields.indexOf(field)] = "";
      }
    }
  }
  const companyLink = state.fields[index]?.companySource?.linkColumn;
  if (markUnsaved && companyLink) {
    const linkIndex = state.fields.findIndex((field) => field.dataKey === companyLink);
    if (linkIndex >= 0) {
      state.values[linkIndex] = "";
      delete state.linkDisplayMap[linkIndex];
      state.fields.forEach((field, fieldIndex) => {
        if (field.linkedValue?.linkColumn === companyLink || field.dataKey.startsWith(`__link_display_${companyLink}_`)) state.values[fieldIndex] = "";
      });
    }
    state.companyQueries = { ...state.companyQueries };
    delete state.companyQueries[companyLink];
    state.resolvedLinks = { ...state.resolvedLinks };
    delete state.resolvedLinks[companyLink];
  }

  if (state.fields[index]?.isLink) {
    const linkKey = state.fields[index].dataKey;
    state.fields.forEach((field, fieldIndex) => {
      if (field.linkedValue?.linkColumn === linkKey || field.dataKey.startsWith(`__link_display_${linkKey}_`)) {
        state.values[fieldIndex] = "";
      }
    });
  }
  // clear link display when FK changes — mirrors clear_reference_display
  delete state.linkDisplayMap[index];
  if (markUnsaved) {
    // remember sticky — only editor's own write path should call with markUnsaved=true
    const key = state.fields[index]?.dataKey;
    if (key && value !== "" && !isFilterLockedField(state, index)) {
      state.stickyValues[key] = value;
    }
  }
  recomputeUnsavedChanges(state);
}

// ── filter / carry guard helpers ──────────────────────────────────────────

export function isFilterLockedField(state: FormStateShape, index: number): boolean {
  const key = state.fields[index]?.dataKey;
  return !!key && !!state.activeFilter?.lockedValues[key];
}

export function isCarryWritable(state: FormStateShape, index: number): boolean {
  const f = state.fields[index];
  if (!f || f.isComputed || f.hiddenFromForms || !sourcedValueUsesOrdinaryInput(state.fields, f, (key) => state.values[state.fields.findIndex((field) => field.dataKey === key)] ?? "")) return false;
  if (isFilterLockedField(state, index)) return false;
  if (state.referenceDisplayFields.has(index)) return false;
  if (state.childReferenceFields.has(index)) return false;
  if (state.serverOwnedFields.has(index) || f.linkedValue || f.childReference) return false;
  return true;
}

export function applyFilterLockedValues(state: FormStateShape): void {
  const locked = state.activeFilter?.lockedValues;
  if (!locked) return;
  for (const [dataKey, value] of Object.entries(locked)) {
    const idx = state.fields.findIndex((f) => f.dataKey === dataKey);
    if (idx >= 0) setFieldValue(state, idx, value, true);
  }
}

// ── new row lifecycle — mirrors FormState::begin_new_row ──────────────────

function rememberRowLeft(state: FormStateShape): void {
  const snapshot = carrySourceFromSavedRow(state);
  if (snapshot) state.lastRowValues = snapshot;
}

export function resetToEmpty(state: FormStateShape): void {
  state.id = "";
  state.rowRevision = 0;
  state.values = state.fields.map((field, i) => {
    if (field.dataType === "exchange_rate_mode") return "none";
    if (state.quantityLedgerFields.has(i)) return "0";
    if (state.childReferenceFields.has(i)) return "empty";
    return "";
  });
  syncBaseline(state);
  state.currentPosition = state.totalCount > 0 ? state.totalCount + 1 : 1;
  state.linkDisplayMap = {};
  state.resolvedLinks = {};
}

export function beginNewRow(state: FormStateShape): void {
  state.createOperation = undefined;
  rememberRowLeft(state);
  resetToEmpty(state);
  applyFilterLockedValues(state);
  applyCarryRules(state);
  const mappings = Object.fromEntries(Object.entries(state.carryTransfers?.self ?? {}).filter(([key]) =>
    isCarryWritable(state, state.fields.findIndex((field) => field.dataKey === key))
  ));
  applyCarryMappings(state, mappings, state.lastRowValues);
}

export function nextRowFromCommitted(committed: FormStateShape): FormStateShape {
  const next: FormStateShape = {
    ...committed,
    values: [...committed.values],
    baselineValues: [...committed.baselineValues],
    stickyValues: { ...committed.stickyValues },
    lastRowValues: { ...committed.lastRowValues },
    linkDisplayMap: { ...committed.linkDisplayMap },
    carryRules: { ...committed.carryRules },
    quantityLedgerFields: new Set(committed.quantityLedgerFields),
    serverOwnedFields: new Set(committed.serverOwnedFields),
    referenceDisplayFields: new Set(committed.referenceDisplayFields),
    childReferenceFields: new Set(committed.childReferenceFields),
  };
  beginNewRow(next);
  return next;
}

export function applyCarryRules(state: FormStateShape): void {
  const rules = state.carryRules;
  if (!rules || Object.keys(rules).length === 0) return;
  const todayDate = todayDateString(state.userTimezone);
  const todayDT = midnightDateTime(todayDate);
  const fields: NewRowField[] = state.fields.map((f, idx) => ({
    dataKey: f.dataKey,
    current: state.values[idx] ?? "",
    writable: isCarryWritable(state, idx),
  }));
  const sources: NewRowSources = {
    lastRow: state.lastRowValues,
    sticky: state.stickyValues,
    today: todayDate, // behaviour resolver will call todayForField per-field when rule is "today"
  };
  const resolved = resolveNewRowValues(fields, rules, sources);
  resolved.forEach((value, idx) => {
    if (value === null) return;
    const rule = rules[state.fields[idx].dataKey];
    let v = value;
    if (rule === "today") {
      v = todayForField({ fieldType: state.fields[idx].dataType, todayDate, todayDateTime: todayDT });
      if (v === "") return;
    }
    if (v === "" && rule !== "clear") return;
    setFieldValue(state, idx, v, true);
  });
}

export function applyCarryMappings(state: FormStateShape, mappings: CarryMappings, sources: Record<string, string>): void {
  if (state.id) throw new Error("Carry mappings can only fill a new entry");
  const updates: Array<[number, string]> = [];
  for (const [key, mapping] of Object.entries(mappings).sort(([left], [right]) => left.localeCompare(right))) {
    const index = state.fields.findIndex((field) => field.dataKey === key);
    if (!isCarryWritable(state, index)) throw new Error(uiMessage("ui-final-5c9aaba2e08c"));
    const field = state.fields[index];
    if ((mapping.rule === "copy" || mapping.rule === "+1") && !mapping.source) throw new Error(`Carry rule for ${key} needs a source field`);
    const value = carryMappingValue(mapping, field, sources, state.stickyValues, state.userTimezone);
    if (value === undefined) continue;
    if (field.isLink && value && !normalizeRecordId(value)) throw new Error(uiMessage("ui-final-26192c2db7fb"));
    const type = field.dataType.toLowerCase();
    if (["integer", "bigint", "smallint", "int", "int4", "int8"].includes(type) && value && !/^-?\d+$/.test(value)) throw new Error(uiMessage("ui-final-5c2cc4a842f0"));
    if (["boolean", "bool"].includes(type) && value && !["true", "false"].includes(value)) throw new Error(uiMessage("ui-final-cefa4fda3c33"));
    const error = diagnosticsFor(semanticKindFor(field.dataType), value).find((item) => item.level === "error");
    if (error) throw new Error(`${key}: ${error.message}`);
    updates.push([index, value]);
  }
  for (const [index, value] of updates) setFieldValue(state, index, value, false);
}

// ── link hydration — mirrors pending_link_hydrations ──────────────────────

export function pendingLinkHydrations(state: FormStateShape): PendingLinkHydration[] {
  return state.fields
    .map((f, idx) => ({ f, idx }))
    .filter(({ f, idx }) => f.isLink && !(idx in state.linkDisplayMap))
    .map(({ f, idx }) => {
      const raw = (state.values[idx] ?? "").trim();
      const id = normalizeRecordId(raw);
      if (!id) return null;
      if (!f.linkTargetTable) return null;
      // Saved links are hydrated from resolved_links; pending selections use the current row.
      return { fieldIndex: idx, tableName: f.linkTargetTable, id, version: 0 } as PendingLinkHydration;
    })
    .filter((x): x is PendingLinkHydration => x !== null);
}

export function applyLinkHydration(state: FormStateShape, fieldIndex: number, parts: string[]): void {
  state.linkDisplayMap[fieldIndex] = linkDisplayValue(parts);
  const linkKey = state.fields[fieldIndex]?.dataKey;
  if (!linkKey) return;
  for (const [index, value] of linkProjectionUpdates(state.fields.map((field) => field.dataKey), linkKey, parts)) {
    state.values[index] = value;
  }
}

// ── diagnostics helper — mirrors FieldSemantic::diagnostics per field ──────

export function fieldDiagnostics(state: FormStateShape, index: number): Diagnostic[] {
  const field = state.fields[index];
  if (!field) return [];
  const kind = semanticKindFor(field.dataType);
  return diagnosticsFor(kind, state.values[index] ?? "");
}

// ── go-to-definition — mirrors definition.rs::resolve ─────────────────────

export type GoToDefinition =
  | { kind: "row"; path: string; recordId: string }
  | { kind: "newRow"; path: string }
  | { kind: "childRow"; path: string; foreignKey: string; parentId: number };

export function resolveGoToDefinition(state: FormStateShape, fieldIndex: number): GoToDefinition | null {
  // child reference
  if (state.childReferenceFields.has(fieldIndex)) {
    if (!state.id) return null;
    // child table name is encoded in the field's dataKey or displayName; caller should map via
    // state.fields[fieldIndex].dataKey convention "__child_<table>" — fall back to dataKey
    const childTable = state.fields[fieldIndex].dataKey.replace(/^__child_/, "") || state.fields[fieldIndex].dataKey;
    // foreign key is not stored in this shape; caller passes it when constructing child fields
    return null; // needs child meta — handled in RecordPage where child table map is known
  }
  const field = state.fields[fieldIndex];
  if (!field?.isLink || !field.linkTargetTable) return null;
  const path = `${state.profileName}/${field.linkTargetTable}`;
  const raw = (state.values[fieldIndex] ?? "").trim();
  if (raw === "") return { kind: "newRow", path };
  const recordId = normalizeRecordId(raw);
  if (!recordId) return null;
  return { kind: "row", path, recordId };
}

// ── fingerprint — mirrors FormState::new_row_fingerprint ───────────────────

export function newRowFingerprint(state: FormStateShape): string {
  // stable JSON over sorted keys so same map hashes same
  const sorted = (m: Record<string, string>) =>
    Object.keys(m).sort().map((k) => `${k}=${m[k]}`).join("|");
  const parts = [
    String(state.id),
    sorted(state.carryRules as unknown as Record<string, string>),
    carryRulesFingerprint(state.carryTransfers ?? {}),
    sorted(state.stickyValues),
    sorted(state.lastRowValues),
    state.activeFilter ? sorted(state.activeFilter.lockedValues) : "",
    // include today only if any rule reads it
    (Object.values(state.carryRules).includes("today" as FieldBehaviour) || Object.values(state.carryTransfers?.self ?? {}).some((mapping) => mapping.rule === "today")) ? todayDateString(state.userTimezone) : "",
  ];
  return parts.join("::");
}
