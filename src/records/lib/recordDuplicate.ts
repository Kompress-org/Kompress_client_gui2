import type { RowRevision } from "@/records/lib/rowRevision";
import type { Money } from "../../shared/utils/money.ts";
import type { ValueChange } from "./recordCell.ts";
import { LinkMode } from "../../tables/lib/linkMode.ts";
import { acceptsOverride, applyMappedIntent, hasManualValue, overrideModeChanged, overrideWriteData } from "./computedScripts.ts";
import { carryFieldsFor } from "../../tables/lib/carryMappings.ts";
import { incrementTrailingNumber } from "./behaviour.ts";
import { applyCarryMappings, isCarryWritable, type FieldDefinition, type FormStateShape } from "./state.ts";

export type DuplicateSource = {
  id: string;
  revision: RowRevision;
  inheritedInstants?: Record<string, string>;
};

export type DuplicateRequestSource = Pick<DuplicateSource, "id" | "revision">;

export function duplicateRequestSource({ id, revision }: DuplicateSource): DuplicateRequestSource {
  return { id, revision };
}

export type DuplicateOptions = { include_posting_children: boolean; refresh_copied: boolean };
export const initialDuplicateOptions: DuplicateOptions = { include_posting_children: false, refresh_copied: false };
export type DuplicateMovement = {
  table_name: string;
  column: string;
  target_id: string | null;
  value: { Decimal: string } | { Money: Money } | { Boolean: boolean } | { Text: string };
  effective_on: string | null;
};

export type DuplicatePreview = {
  can_refresh_copied?: boolean;
  preview_token: string;
  omitted: Array<{ table_name: string; count: number }>;
  rows: Array<{
    table_name: string;
    id: string;
    movements: DuplicateMovement[];
    underlying_copies?: ValueChange[];
    changes: ValueChange[];
  }>;
};

/** Never convert a ledger amount to a JavaScript number. */
export function movementDelta(value: { Decimal: string } | { Money: Money }): string {
  const amount = "Money" in value ? value.Money.amount : value.Decimal;
  const signed = amount.startsWith("-") ? amount : `+${amount}`;
  return "Money" in value ? `${signed} ${value.Money.currency}` : signed;
}

export function duplicateCounts(preview: DuplicatePreview): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { table_name } of preview.rows) counts.set(table_name, (counts.get(table_name) ?? 0) + 1);
  return counts;
}

const SYSTEM_DATA_KEYS = new Set([
  "id",
  "row_revision",
  "created_at",
  "updated_at",
  "deleted_at",
  "journal_id",
]);

const AUTO_ID_DATA_TYPES = new Set([
  "serial",
  "bigserial",
  "smallserial",
  "auto_id",
]);

export function isDuplicableField(source: FormStateShape, index: number): boolean {
  const field: FieldDefinition | undefined = source.fields[index];
  if (!field) return false;
  const key = field.dataKey.trim();
  if (!key || key.startsWith("__") || SYSTEM_DATA_KEYS.has(key.toLowerCase())) return false;
  if (AUTO_ID_DATA_TYPES.has(field.dataType.trim().toLowerCase())) return false;
  if (
    source.quantityLedgerFields.has(index)
    || source.serverOwnedFields.has(index)
    || source.referenceDisplayFields.has(index)
    || source.childReferenceFields.has(index)
    || field.childReference
    || (field.linkedValue && !field.linkedValue.overridable)
    || field.isComputed
    || field.fixedCurrency
    || field.sourceCurrency
  ) {
    return false;
  }
  const info = field.columnInfo;
  if (info) {
    if (info.quantity_ledger || info.boolean_ledger) return false;
    if (info.editability === "read_only") return false;
    if (info.origin === "read_only" || info.origin === "ledger" || info.origin === "script_strict") return false;
  }
  if (acceptsOverride(field)) return hasManualValue(source.valueOverrides?.[field.dataKey]);
  if (info?.script) return false;
  return true;
}

/** Submit editable root inputs only. Descendants and historical copies are loaded server-side. */
export function duplicateInputs(form: FormStateShape, data: Record<string, unknown>): Record<string, unknown> {
  const inputs = Object.fromEntries(form.fields.flatMap((field, index) => {
    if (!Object.hasOwn(data, field.dataKey)) return [];
    if (acceptsOverride(field)) return [[field.dataKey, data[field.dataKey]]];
    if (!field.sourcedCurrency && !isDuplicableField(form, index)) return [];
    // The local clock can show the same time twice when daylight saving ends.
    const inherited = form.duplicateSource?.inheritedInstants;
    if (inherited && Object.hasOwn(inherited, field.dataKey) && inherited[field.dataKey] === data[field.dataKey]) return [];
    return [[field.dataKey, data[field.dataKey]]];
  }));
  return overrideWriteData(inputs, form);
}

function emptyDefaultValue(source: FormStateShape, index: number): string {
  const field = source.fields[index];
  if (source.quantityLedgerFields.has(index)) return "0";
  if (source.childReferenceFields.has(index) || field?.childReference) return "empty";
  return "";
}

function isDerivedForUnsavedCheck(state: FormStateShape, index: number): boolean {
  const field = state.fields[index];
  if (!field) return true;
  if (
    state.referenceDisplayFields.has(index)
    || state.childReferenceFields.has(index)
    || state.quantityLedgerFields.has(index)
    || state.serverOwnedFields.has(index)
    || (field.linkedValue && !field.linkedValue.overridable)
    || field.isComputed
    || field.fixedCurrency
    || field.sourceCurrency
  ) {
    return true;
  }
  return acceptsOverride(field) && !hasManualValue(state.valueOverrides?.[field.dataKey]);
}

export function duplicateCarryFields(source: FormStateShape) {
  const fields = carryFieldsFor(source.carry.effective, { kind: "this" });
  return Object.fromEntries(Object.entries(fields).filter(([key, mapping]) =>
    mapping.rule !== "copy" && mapping.rule !== "sticky"
    && isCarryWritable(source, source.fields.findIndex((field) => field.dataKey === key))
  ));
}

/**
 * Builds a new unsaved draft by copying editable user values from `source`
 * while clearing identity, system, computed, server-owned, quantity-ledger,
 * and child-reference fields.
 */
export function duplicateRecordForm(
  source: FormStateShape, includeOwned = true, lastRow: Record<string, string> = {},
): FormStateShape {
  const baselineValues = source.fields.map((_, index) => emptyDefaultValue(source, index));
  const values = [...baselineValues];
  const linkDisplayMap: Record<number, string> = {};
  const inheritedInstants: Record<string, string> = {};
  const valueOverrides: NonNullable<FormStateShape["valueOverrides"]> = {};

  for (let index = 0; index < source.fields.length; index += 1) {
    const field = source.fields[index];
    if (includeOwned && acceptsOverride(field)) {
      const entry = source.valueOverrides?.[field.dataKey];
      if (entry && hasManualValue(entry)) {
        values[index] = baselineValues[index] = source.values[index] ?? "";
        valueOverrides[field.dataKey] = { ...entry, intent: "omitted", baseline: "manual" };
      } else if (field.linkedValue?.overridable) {
        valueOverrides[field.dataKey] = { intent: "omitted", baseline: "automatic", expected: source.values[index] };
      }
      continue;
    }
    if (!isDuplicableField(source, index)) continue;
    if (includeOwned && field.columnInfo?.unique) continue;
    const raw = source.values[index] ?? "";
    values[index] = raw;
    if (acceptsOverride(field)) {
      valueOverrides[field.dataKey] = { ...source.valueOverrides![field.dataKey], intent: "manual", baseline: "automatic" };
    }
    if (includeOwned && field.dataType.toLowerCase() === "instant" && raw && raw === source.baselineValues[index]) {
      inheritedInstants[field.dataKey] = raw;
    }
    if (field.isLink && raw.trim() && source.linkDisplayMap[index] && (!source.lookupsSuspended || field.linkMode === LinkMode.Copied)) {
      linkDisplayMap[index] = source.linkDisplayMap[index];
    }
  }

  const locked = source.activeFilter?.lockedValues;
  if (locked) {
    for (const [dataKey, lockedValue] of Object.entries(locked)) {
      const idx = source.fields.findIndex((field) => field.dataKey === dataKey);
      if (idx >= 0) {
        if (values[idx] !== lockedValue) delete linkDisplayMap[idx];
        values[idx] = lockedValue;
      }
    }
  }

  const next: FormStateShape = {
    ...source,
    id: "",
    rowRevision: "0",
    versionReviewToken: undefined,
    lookupsSuspended: false,
    currentPosition: source.totalCount > 0 ? source.totalCount + 1 : 1,
    values,
    baselineValues,
    autofilledValues: undefined,
    hasUnsavedChanges: false,
    valueOverrides: Object.keys(valueOverrides).length ? valueOverrides : undefined,
    companyQueries: {},
    resolvedLinks: {},
    hydratedLinkData: source.lookupsSuspended ? undefined : source.hydratedLinkData,
    createOperation: undefined,
    duplicateSource: includeOwned ? {
      id: source.id, revision: source.rowRevision,
      ...(Object.keys(inheritedInstants).length ? { inheritedInstants } : {}),
    } : undefined,
    stickyValues: { ...source.stickyValues },
    lastRowValues: { ...source.lastRowValues },
    linkDisplayMap,
    quantityLedgerFields: new Set(source.quantityLedgerFields),
    serverOwnedFields: new Set(source.serverOwnedFields),
    referenceDisplayFields: new Set(source.referenceDisplayFields),
    childReferenceFields: new Set(source.childReferenceFields),
  };

  if (locked) {
    next.fields.forEach((field, index) => {
      if (Object.hasOwn(locked, field.dataKey)) applyMappedIntent(next, index);
    });
  }
  const mappings = duplicateCarryFields(next);
  for (const [key, mapping] of Object.entries(mappings)) {
    // Never repeat the copied number. Without a next one the person types it.
    if (mapping.rule === "increment" && !incrementTrailingNumber(lastRow[mapping.source] ?? "")) mappings[key] = { rule: "clear" };
  }
  applyCarryMappings(next, mappings, lastRow);
  next.hasUnsavedChanges = !!next.duplicateSource || next.values.some((value, index) => (
    overrideModeChanged(next.valueOverrides?.[next.fields[index].dataKey])
    || (!isDerivedForUnsavedCheck(next, index) && value !== (next.baselineValues[index] ?? ""))
  ));
  return next;
}
