import { LinkMode } from "../../tables/lib/linkMode.ts";
import type { FieldDefinition, FormStateShape } from "./state.ts";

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
export function duplicateRecordForm(source: FormStateShape): FormStateShape {
  const baselineValues = source.fields.map((_, index) => emptyDefaultValue(source, index));
  const values = [...baselineValues];
  const linkDisplayMap: Record<number, string> = {};

  for (let index = 0; index < source.fields.length; index += 1) {
    if (!isDuplicableField(source, index)) continue;
    const raw = source.values[index] ?? "";
    values[index] = raw;
    const field = source.fields[index];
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
    stickyValues: { ...source.stickyValues },
    lastRowValues: { ...source.lastRowValues },
    linkDisplayMap,
    quantityLedgerFields: new Set(source.quantityLedgerFields),
    serverOwnedFields: new Set(source.serverOwnedFields),
    referenceDisplayFields: new Set(source.referenceDisplayFields),
    childReferenceFields: new Set(source.childReferenceFields),
  };

  next.hasUnsavedChanges = next.values.some((value, index) => (
    !isDerivedForUnsavedCheck(next, index) && value !== (next.baselineValues[index] ?? "")
  ));
  return next;
}
