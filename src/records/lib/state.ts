import type { RowRevision } from "@/records/lib/rowRevision";
import type { EnumPosting } from "../enumPosting/save";
import type { ColumnInfo } from "@/tables/api";
import { acceptsOverride, applyMappedIntent, hasManualValue, overrideModeChanged, type ValueOverrideState } from "./computedScripts.ts";
import { LinkMode } from "../../tables/lib/linkMode.ts";
import type { CompanionRole } from "../../modules/exchange_rates/currencyConversion";
import { translate as uiMessage } from "../../i18n";
import { hasCompanyDraft } from "./companies.ts";
// Port of `client/src/pages/forms/state.rs` core + `behaviour.rs` glue.
// Browser-friendly FormState shape that `RecordPage` can own via React state.
// Keeps wire parity with the TUI: dirty = values vs baseline, carry = sticky/lastRow/today,
// new-row slot = currentPosition > totalCount.

import { todayDateString } from "./behaviour.ts";
import { diagnosticsFor, semanticKindFor, type Diagnostic } from "./semantics.ts";
import { normalizeRecordId } from "./openExactRecord.ts";
import { carryFieldsFor, carryMappingValue, carryRulesFingerprint, type CarryFields, type EffectiveCarryRules } from "../../tables/lib/carryMappings.ts";
import { carrySourceFromSavedRow } from "../../tables/lib/carrySource.ts";
import { linkProjectionUpdates, linkSelectedValue } from "./linkSuggestions.ts";
import type { ResolvedLink } from "./linkVersions.ts";
import type { DuplicateSource } from "@/records/lib/recordDuplicate";
import type { SaveOperation } from "./saveOperation.ts";

export type FieldDefinition = {
  originalDisplayName: string;
  displayName: string;
  dataKey: string;
  dataType: string;
  /** The declared field type spelling, such as `date` or `instant(3)`. */
  fieldType?: string;
  generatedFrom?: string;
  generatedRole?: CompanionRole;
  companySource?: { linkColumn: string; options: { value: string; directory: import("./companies").CompanyDirectory }[] };
  catalogReference?: "table" | "column";
  isLink: boolean;
  linkMode?: LinkMode;
  isAccountNumber?: boolean;
  isComputed: boolean;
  enumPosting?: EnumPosting;
  enumLabels?: Record<string, string>;
  reservedOptions?: string[];
  currencyColumn?: string;
  /** Target of an overridable script. */
  overridableScript?: boolean;
  linkTargetTable?: string;
  linkConditions?: import("@/tables/api").LinkCondition[];
  linkDisplayColumns?: string[];
  linkDisplayTypes?: string[];
  childReference?: { table: string; column: string; profile: string };
  /** `overridable`: a COPIED value the row may override, editable like an overridable script target. */
  linkedValue?: { linkColumn: string; sourceColumn: string; mode?: LinkMode; overridable?: boolean };
  /** The currency a fixed money column is in. No column holds it; it is only shown. */
  fixedCurrency?: string;
  /** A read-only source currency field with no stored column. */
  sourceCurrency?: boolean;
  /** This column is the row's currency, and the user may choose it. */
  currencyChoice?: boolean;
  /** This column is the row's currency and follows a source, so even read-only it travels with the amounts. */
  sourcedCurrency?: boolean;
  /** What `kompress_app::field_info` says the column is; absent for fields that are no column, such as a fixed currency. */
  columnInfo?: ColumnInfo;
};

export type FormFilter = {
  freeQuery: string;
  lockedValues: Record<string, string>; // dataKey -> value every new row must keep
};

export type PendingLinkHydration = {
  fieldIndex: number;
  tableName: string;
  id: string;
};

export type FormStateShape = {
  valueOverrides?: ValueOverrideState;
  id: string;
  rowRevision: RowRevision;
  versionReviewToken?: string;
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
  autofilledValues?: string[]; // a new row as the app filled it, before the user edits it
  carry: EffectiveCarryRules;
  stickyValues: Record<string, string>; // last typed per dataKey
  lastRowValues: Record<string, string>; // last saved row left
  linkDisplayMap: Record<number, string>; // fieldIndex -> joined Row display column values
  companyQueries?: Record<string, string>;
  resolvedLinks?: Record<string, ResolvedLink>;
  /** The row's saved LOOKUP projections are authoritative, including empty values. */
  lookupsSuspended?: boolean;
  /** Full target-row column values fetched during link hydration (for live Data Menu & pinned link fields). */
  hydratedLinkData?: Record<string, { id: string; data: Record<string, string> }>;
  // server-owned / computed bookkeeping that gates carry
  quantityLedgerFields: Set<number>;
  serverOwnedFields: Set<number>;
  referenceDisplayFields: Set<number>; // indices that are read-only projections of a link
  childReferenceFields: Set<number>;
  userTimezone?: string;
  createOperation?: SaveOperation;
  duplicateSource?: DuplicateSource;
};

export function createEmptyFormState(
  profileName: string,
  tableName: string,
  fields: FieldDefinition[],
  opts?: Partial<Pick<FormStateShape, "isGlobal" | "userTimezone" | "carry">>,
): FormStateShape {
  const values = fields.map(() => "");
  return {
    id: "",
    rowRevision: "0",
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
    carry: { effective: [], defaults_changed: false },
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

/**
 * True when field `index` currently holds an app/server-derived value rather than a user edit:
 * read-only projections, server-owned fields and automatic scripts or copies.
 */
export function isDerivedFieldValue(state: FormStateShape, index: number): boolean {
  const field = state.fields[index];
  if (!field) return true;
  if (acceptsOverride(field)) return !hasManualValue(state.valueOverrides?.[field.dataKey]);
  if (
    state.referenceDisplayFields.has(index)
    || state.childReferenceFields.has(index)
    || state.quantityLedgerFields.has(index)
    || state.serverOwnedFields.has(index)
    || field.linkedValue
    || field.isComputed
    || field.fixedCurrency
    || field.sourceCurrency
  ) {
    return true;
  }
  return false;
}

export function syncBaseline(state: FormStateShape): void {
  state.companyQueries = {};
  state.baselineValues = [...state.values];
  state.autofilledValues = undefined;
  state.hasUnsavedChanges = false;
}

export function recomputeUnsavedChanges(state: FormStateShape): void {
  state.hasUnsavedChanges = !!state.duplicateSource || hasCompanyDraft(state.companyQueries) || state.values.some((v, i) => {
    const field = state.fields[i];
    const copy = state.valueOverrides?.[field.dataKey];
    if (overrideModeChanged(copy)) return true;
    if (isDerivedFieldValue(state, i)) return false;
    return v !== (state.baselineValues[i] ?? "");
  });
}

/** Remembers the new row as the app filled it (filter locks, carry), so leaving it untouched keeps nothing. */
export function markAutofilled(state: FormStateShape): void {
  state.autofilledValues = [...state.values];
  // Mapped inputs are deliberate writes, but leaving the new row untouched keeps no draft.
  for (const [key, entry] of Object.entries(state.valueOverrides ?? {})) {
    if (entry.intent === "manual") state.valueOverrides![key] = { ...entry, baseline: "manual" };
  }
  recomputeUnsavedChanges(state);
}

/** Unsaved changes the user made: a new row still exactly as the app filled it has none. */
export function hasUserEdits(state: FormStateShape): boolean {
  if (!state.hasUnsavedChanges) return false;
  const autofilled = state.autofilledValues;
  if (state.id || state.duplicateSource || !autofilled || hasCompanyDraft(state.companyQueries)) return true;
  return state.values.some((v, i) => {
    const field = state.fields[i];
    if (overrideModeChanged(state.valueOverrides?.[field.dataKey])) return true;
    if (isDerivedFieldValue(state, i)) return false;
    return v !== (autofilled[i] ?? "");
  });
}

export function isSuspendedLookupLink(state: FormStateShape, index: number): boolean {
  if (!state.lookupsSuspended) return false;
  const field = state.fields[index];
  const link = field?.companySource
    ? state.fields.find((item) => item.dataKey === field.companySource?.linkColumn)
    : field;
  return !!link?.isLink && link.linkMode !== LinkMode.Copied;
}

export function setFieldValue(state: FormStateShape, index: number, value: string, markUnsaved: boolean, reselect = false): void {
  if (!reselect && isSuspendedLookupLink(state, index)) return;
  // filter-locked values are immutable
  if (isFilterLockedField(state, index) && state.activeFilter?.lockedValues[state.fields[index].dataKey] !== value) {
    return;
  }
  if (state.values[index] === value) return;
  state.values[index] = value;
  const companyLink = state.fields[index]?.companySource?.linkColumn;
  if (markUnsaved && companyLink) {
    const linkIndex = state.fields.findIndex((field) => field.dataKey === companyLink);
    if (linkIndex >= 0) {
      state.values[linkIndex] = "";
      delete state.linkDisplayMap[linkIndex];
      state.fields.forEach((field, fieldIndex) => {
        const override = field.linkedValue?.overridable && state.valueOverrides?.[field.dataKey];
        if (override && hasManualValue(override)) return;
        if (field.linkedValue?.linkColumn === companyLink || field.dataKey.startsWith(`__link_display_${companyLink}_`)) state.values[fieldIndex] = "";
      });
    }
    state.companyQueries = { ...state.companyQueries };
    delete state.companyQueries[companyLink];
    state.resolvedLinks = { ...state.resolvedLinks };
    delete state.resolvedLinks[companyLink];
    if (state.hydratedLinkData?.[companyLink]) {
      state.hydratedLinkData = { ...state.hydratedLinkData };
      delete state.hydratedLinkData[companyLink];
    }
  }

  if (state.fields[index]?.isLink) {
    const clearedLinks = new Set<string>([state.fields[index].dataKey]);
    let expanded = true;
    while (expanded) {
      expanded = false;
      state.fields.forEach((field, fieldIndex) => {
        const via = field.linkedValue?.linkColumn;
        const isDependent = (via !== undefined && clearedLinks.has(via))
          || [...clearedLinks].some((linkKey) => field.dataKey.startsWith(`__link_display_${linkKey}_`));
        if (!isDependent) return;
        const source = field.linkedValue;
        const override = source?.overridable ? state.valueOverrides?.[field.dataKey] : undefined;
        const original = !!state.id && state.values[index] === state.baselineValues[index]
          && (state.lookupsSuspended || source?.mode === LinkMode.Copied || source?.overridable);
        const saved = override?.savedExpected ?? state.baselineValues[fieldIndex] ?? "";
        if (!hasManualValue(override)) state.values[fieldIndex] = original ? saved : "";
        if (override) {
          state.valueOverrides = { ...state.valueOverrides, [field.dataKey]: { ...override, expected: original ? saved : "" } };
        }
        delete state.linkDisplayMap[fieldIndex];
        if (field.isLink && !clearedLinks.has(field.dataKey)) {
          clearedLinks.add(field.dataKey);
          expanded = true;
        }
      });
    }
    if (state.hydratedLinkData) {
      let copied = false;
      for (const linkKey of clearedLinks) {
        if (linkKey in state.hydratedLinkData) {
          if (!copied) {
            state.hydratedLinkData = { ...state.hydratedLinkData };
            copied = true;
          }
          delete state.hydratedLinkData[linkKey];
        }
      }
    }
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

export function hasUnsavedChangesBeyondFilterLock(state: FormStateShape): boolean {
  if (!state.hasUnsavedChanges) return false;
  if (state.id || state.duplicateSource) return true;
  if (hasCompanyDraft(state.companyQueries)) return true;
  return state.values.some((v, i) => {
    if (isDerivedFieldValue(state, i)) return false;
    if (isFilterLockedField(state, i) && v === state.activeFilter?.lockedValues[state.fields[i].dataKey]) return false;
    const field = state.fields[i];
    return overrideModeChanged(state.valueOverrides?.[field.dataKey])
      || v !== (state.baselineValues[i] ?? "");
  });
}

export function isCarryWritable(state: FormStateShape, index: number): boolean {
  const f = state.fields[index];
  if (!f || f.isComputed) return false;
  if (isFilterLockedField(state, index)) return false;
  if (state.referenceDisplayFields.has(index)) return false;
  if (state.childReferenceFields.has(index)) return false;
  if (state.serverOwnedFields.has(index) || (f.linkedValue && !f.linkedValue.overridable) || f.childReference) return false;
  return true;
}

export function applyFilterLockedValues(state: FormStateShape): void {
  const locked = state.activeFilter?.lockedValues;
  if (!locked) return;
  for (const [dataKey, value] of Object.entries(locked)) {
    const idx = state.fields.findIndex((f) => f.dataKey === dataKey);
    if (idx < 0) continue;
    setFieldValue(state, idx, value, true);
    if (!state.id && !state.duplicateSource && state.values[idx] === value) applyMappedIntent(state, idx);
  }
}

// ── new row lifecycle — mirrors FormState::begin_new_row ──────────────────

function rememberRowLeft(state: FormStateShape): void {
  const snapshot = carrySourceFromSavedRow(state);
  if (snapshot) state.lastRowValues = snapshot;
}

export function resetToEmpty(state: FormStateShape): void {
  state.duplicateSource = undefined;
  state.id = "";
  state.rowRevision = "0";
  state.versionReviewToken = undefined;
  state.lookupsSuspended = false;
  state.valueOverrides = undefined;
  state.values = state.fields.map((_, i) => {
    if (state.quantityLedgerFields.has(i)) return "0";
    if (state.childReferenceFields.has(i)) return "empty";
    return "";
  });
  syncBaseline(state);
  state.currentPosition = state.totalCount > 0 ? state.totalCount + 1 : 1;
  state.linkDisplayMap = {};
  state.resolvedLinks = {};
  state.hydratedLinkData = {};
}

export function beginNewRow(state: FormStateShape): void {
  state.createOperation = undefined;
  rememberRowLeft(state);
  resetToEmpty(state);
  applyFilterLockedValues(state);
  const mappings = Object.fromEntries(Object.entries(carryFieldsFor(state.carry.effective, { kind: "this" })).filter(([key]) =>
    isCarryWritable(state, state.fields.findIndex((field) => field.dataKey === key))
  ));
  applyCarryMappings(state, mappings, state.lastRowValues);
  markAutofilled(state);
}

export function nextRowFromCommitted(committed: FormStateShape): FormStateShape {
  const next: FormStateShape = {
    ...committed,
    values: [...committed.values],
    baselineValues: [...committed.baselineValues],
    stickyValues: { ...committed.stickyValues },
    lastRowValues: { ...committed.lastRowValues },
    linkDisplayMap: { ...committed.linkDisplayMap },
    quantityLedgerFields: new Set(committed.quantityLedgerFields),
    serverOwnedFields: new Set(committed.serverOwnedFields),
    referenceDisplayFields: new Set(committed.referenceDisplayFields),
    childReferenceFields: new Set(committed.childReferenceFields),
  };
  beginNewRow(next);
  return next;
}

export function applyCarryMappings(state: FormStateShape, mappings: CarryFields, sources: Record<string, string>): void {
  if (state.id) throw new Error("Carry mappings can only fill a new entry");
  const updates: Array<[number, string]> = [];
  for (const [key, mapping] of Object.entries(mappings).sort(([left], [right]) => left.localeCompare(right))) {
    const index = state.fields.findIndex((field) => field.dataKey === key);
    if (!isCarryWritable(state, index)) throw new Error(uiMessage("ui-final-5c9aaba2e08c", { v0: state.fields[index]?.displayName ?? key }));
    const field = state.fields[index];
    if ((mapping.rule === "copy" || mapping.rule === "increment") && !mapping.source) throw new Error(`Carry rule for ${key} needs a source field`);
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
  for (const [index, value] of updates) {
    setFieldValue(state, index, value, false);
    if (state.values[index] === value) applyMappedIntent(state, index);
  }
}

/** Fills a new entry with what another page knows. A value its column does not take stays out, so the person fills it in. */
export function applyKnownValues(state: FormStateShape, values: Record<string, string>): void {
  for (const key of Object.keys(values)) {
    try {
      applyCarryMappings(state, { [key]: { rule: "copy", source: key } }, values);
      const entry = state.valueOverrides?.[key];
      if (entry?.intent === "manual") state.valueOverrides = { ...state.valueOverrides, [key]: { ...entry, given: true } };
    } catch { /* The field stays as the new entry had it. */ }
  }
}

// ── link hydration — mirrors pending_link_hydrations ──────────────────────

export function canHydrateLiveLink(state: FormStateShape, index: number) {
  const field = state.fields[index];
  if (!field?.isLink || index in state.linkDisplayMap) return false;
  if (isSuspendedLookupLink(state, index) && state.values[index] === state.baselineValues[index]) return false;
  const id = state.values[index];
  if (String(state.resolvedLinks?.[field.dataKey]?.id) === id) return false;
  // A missing stored copy must never fall back to today's row. New selections still need their display.
  if (!state.id || id !== state.baselineValues[index]) return true;
  return field.linkMode !== LinkMode.Copied && field.linkedValue?.mode !== LinkMode.Copied && !field.linkedValue?.overridable;
}

export function pendingLinkHydrations(state: FormStateShape): PendingLinkHydration[] {
  return state.fields
    .map((f, idx) => ({ f, idx }))
    .filter(({ idx }) => canHydrateLiveLink(state, idx))
    .map(({ f, idx }) => {
      const raw = (state.values[idx] ?? "").trim();
      const id = normalizeRecordId(raw);
      if (!id) return null;
      if (!f.linkTargetTable) return null;
      // Saved links are hydrated from resolved_links; pending selections use the current row.
      return { fieldIndex: idx, tableName: f.linkTargetTable, id } as PendingLinkHydration;
    })
    .filter((x): x is PendingLinkHydration => x !== null);
}

export function applyLinkHydration(state: FormStateShape, fieldIndex: number, parts: string[]): void {
  state.linkDisplayMap[fieldIndex] = linkSelectedValue(parts) || state.values[fieldIndex];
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
  const field = state.fields[fieldIndex];
  if (!field || field.childReference || !field.isLink || !field.linkTargetTable) return null;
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
    carryRulesFingerprint(state.carry.effective),
    sorted(state.stickyValues),
    sorted(state.lastRowValues),
    state.activeFilter ? sorted(state.activeFilter.lockedValues) : "",
    // include today only if any rule reads it
    Object.values(carryFieldsFor(state.carry.effective, { kind: "this" })).some((mapping) => mapping.rule === "today") ? todayDateString(state.userTimezone) : "",
  ];
  return parts.join("::");
}
