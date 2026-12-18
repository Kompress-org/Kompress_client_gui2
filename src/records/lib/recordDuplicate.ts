import { LinkMode } from "../../tables/lib/linkMode.ts";
import type { FieldDefinition, FormStateShape } from "./state.ts";

export type DuplicateSource = { id: string; revision: string; inheritedInstants?: Record<string, string> };
export type DuplicateOptions = { include_posting_children: boolean; refresh_copied: boolean };
export const initialDuplicateOptions: DuplicateOptions = { include_posting_children: false, refresh_copied: false };
export type DuplicateMovement = {
  table_name: string;
  column: string;
  target_id: string | null;
  value: { Decimal: string } | { Money: { amount: string; currency: string } } | { Boolean: boolean } | { Text: string };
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
    underlying_copies?: Array<{ column: string; field_type: string; before: string | null; after: string | null }>;
    changes: Array<{ column: string; field_type: string; before: string | null; after: string | null }>;
  }>;
};

/** Never convert a ledger amount to a JavaScript number. */
export function movementDelta(value: { Decimal: string } | { Money: { amount: string; currency: string } }): string {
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
    || field.linkedValue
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
  if (field.overridableScript && !Object.hasOwn(source.scriptOverrides ?? {}, field.dataKey)) {
    return false;
  }
  return true;
}

/** Submit editable root inputs only. Descendants and historical copies are loaded server-side. */
export function duplicateInputs(form: FormStateShape, data: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(form.fields.flatMap((field, index) => {
    if (!Object.hasOwn(data, field.dataKey) || field.overridableScript || field.columnInfo?.script) return [];
    if (!field.sourcedCurrency && !isDuplicableField(form, index)) return [];
    // The local clock can show the same time twice when daylight saving ends.
    const inherited = form.duplicateSource?.inheritedInstants;
    if (inherited && Object.hasOwn(inherited, field.dataKey) && inherited[field.dataKey] === data[field.dataKey]) return [];
    return [[field.dataKey, data[field.dataKey]]];
  }));
}

function emptyDefaultValue(source: FormStateShape, index: number): string {
  const field = source.fields[index];
  if (field?.dataType === "exchange_rate_mode") return "none";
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
    || field.linkedValue
    || field.isComputed
    || field.fixedCurrency
    || field.sourceCurrency
  ) {
    return true;
  }
  return !state.id && !!field.overridableScript && !Object.hasOwn(state.scriptOverrides ?? {}, field.dataKey);
}

/**
 * Builds a new unsaved draft by copying editable user values from `source`
 * while clearing identity, system, computed, server-owned, quantity-ledger,
 * and child-reference fields.
 */
export function duplicateRecordForm(source: FormStateShape, includeOwned = true): FormStateShape {
  const baselineValues = source.fields.map((_, index) => emptyDefaultValue(source, index));
  const values = [...baselineValues];
  const linkDisplayMap: Record<number, string> = {};
  const inheritedInstants: Record<string, string> = {};

  for (let index = 0; index < source.fields.length; index += 1) {
    if (!isDuplicableField(source, index)) continue;
    const field = source.fields[index];
    if (includeOwned && (field.columnInfo?.unique || field.overridableScript || field.columnInfo?.script)) continue;
    const raw = source.values[index] ?? "";
    values[index] = raw;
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
    rowRevision: 0,
    lookupsSuspended: false,
    currentPosition: source.totalCount > 0 ? source.totalCount + 1 : 1,
    values,
    baselineValues,
    autofilledValues: undefined,
    hasUnsavedChanges: false,
    scriptOverrides: undefined,
    companyQueries: {},
    resolvedLinks: {},
    hydratedLinkData: source.lookupsSuspended ? undefined : source.hydratedLinkData,
    createOperation: undefined,
    duplicateSource: includeOwned ? {
      id: source.id, revision: String(source.rowRevision),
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

  next.hasUnsavedChanges = !!next.duplicateSource || next.values.some((value, index) => (
    !isDerivedForUnsavedCheck(next, index) && value !== (next.baselineValues[index] ?? "")
  ));
  return next;
}
