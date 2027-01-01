import type { FieldDefinition, FormStateShape } from "./state.ts";
import type { FormTableScript } from "./scripts.ts";
import type { RecordValueMode } from "./recordCell.ts";
import { normalizeRecordId } from "./openExactRecord.ts";
import type { Int64 } from "../../shared/utils/int64.ts";

import { CompanionRole } from "../../modules/exchange_rates/currencyConversion.ts";
import type { ValueOverride } from "../api";
import { ScriptEnforcement } from "../../scripts/lib/scriptEnforcement.ts";

export type ValueIntent = "omitted" | "automatic" | "manual" | "reset";
export type ValueWrite = { mode: "manual"; value: unknown } | { mode: "automatic" };

export type ValueOverrideEntry = {
  intent: ValueIntent;
  baseline: "manual" | "automatic";
  expected?: string;
  actual?: string;
  overriddenAt?: string;
  overriddenBy?: string;
  liveExpected?: string;
  /** Original value under a stored override, even while previewing another source. */
  savedExpected?: string;
  /** Filled in by another page and not by the person. It is calculated again once the calculation gives the same. */
  given?: boolean;
};

export type ValueOverrideState = Record<string, ValueOverrideEntry>;

export function hasManualValue(entry: ValueOverrideEntry | undefined): boolean {
  return entry?.intent === "manual" || (entry?.intent === "omitted" && entry.baseline === "manual");
}

/** Whether two values of the field are the same. Only amounts may differ in their trailing zeros. */
export function sameFieldValue(field: FieldDefinition, a: string, b: string): boolean {
  return ["numeric", "money"].includes(field.dataType.trim().toLowerCase()) ? sameAmount(a, b) : a === b;
}

/** Whether a copied field holds exactly what it copies. */
function sameAsCopy(field: FieldDefinition, copied: string, value: string): boolean {
  return !!field.linkedValue?.overridable && sameFieldValue(field, value, copied);
}

/** Whether the field is shown as overridden. A copied field holding the same value as its source is not. */
export function showsOverride(field: FieldDefinition, entry: ValueOverrideEntry | undefined, value = entry?.actual): boolean {
  return !!entry && hasManualValue(entry) && !(value !== undefined && sameAsCopy(field, automaticValue(entry), value));
}

export function acceptsScriptOverride(field: FieldDefinition): boolean {
  return !!field.overridableScript || field.columnInfo?.origin === "script_overridable";
}

export function isExchangeRateField(field: FieldDefinition): boolean {
  return field.generatedRole === CompanionRole.ExchangeRateDate || field.generatedRole === CompanionRole.ExchangeRate;
}

export function acceptsOverride(field: FieldDefinition): boolean {
  return !!field.linkedValue?.overridable || acceptsScriptOverride(field) || isExchangeRateField(field);
}

export const OverrideSource = { Script: 1, CopiedLinkedValue: 2, ExchangeRate: 3 } as const;

export function valueOverridesFromResponse(response: { value_overrides?: ValueOverride[]; row?: { value_overrides?: ValueOverride[] } }): ValueOverrideState {
  const entries: ValueOverrideState = Object.create(null);
  for (const warning of response.row?.value_overrides ?? response.value_overrides ?? []) {
    if (warning.source !== OverrideSource.Script && warning.source !== OverrideSource.CopiedLinkedValue && warning.source !== OverrideSource.ExchangeRate) {
      throw new Error(`Invalid override source for ${warning.column}`);
    }
    entries[warning.column] = {
      intent: "omitted", baseline: "manual", expected: warning.expected_value,
      savedExpected: warning.expected_value, actual: warning.actual_value,
      ...(warning.overridden_at ? { overriddenAt: warning.overridden_at } : {}),
      ...(warning.overridden_by ? { overriddenBy: warning.overridden_by } : {}),
    };
  }
  return entries;
}

type OverrideFields = Pick<FormStateShape, "fields" | "values" | "valueOverrides">;
export type ModeChange = { column: string; before: RecordValueMode; after: RecordValueMode };

export function overrideModeChanged(entry: ValueOverrideEntry | undefined): boolean {
  return !!entry && hasManualValue(entry) !== (entry.baseline === "manual");
}

export function pendingValueModes(fields: readonly FieldDefinition[], overrides: ValueOverrideState): ModeChange[] {
  const changes: ModeChange[] = [];
  for (const field of fields) {
    const entry = overrides[field.dataKey];
    if (!overrideModeChanged(entry)) continue;
    const automatic = field.linkedValue?.overridable ? "copied" : "calculated";
    const before = entry.baseline === "manual" ? "manual" : automatic;
    const after = showsOverride(field, entry) ? "manual" : automatic;
    if (before !== after) changes.push({ column: field.displayName || field.dataKey, before, after });
  }
  return changes;
}

/** The fields the user changed. An amount and the currency of its row are always sent together.
 * A duplicate sends every field, so that a cleared one is not filled from its source again. */
export function recordSaveInputs(
  form: OverrideFields & Pick<FormStateShape, "id" | "duplicateSource">, baseline: readonly string[], locked: (index: number) => boolean,
): Record<string, string> {
  const editable = (field: FieldDefinition, index: number) => !field.isComputed && !field.childReference
    && !field.dataKey.startsWith("__") && !locked(index) && field.columnInfo?.origin !== "script_strict" && !acceptsOverride(field);
  const group = (field: FieldDefinition) => field.currencyColumn ?? field.dataKey;
  const changed = new Set(form.fields.filter((field, index) => {
    if (acceptsOverride(field)) return form.valueOverrides?.[field.dataKey]?.intent === "manual";
    const followsSource = form.id && (field.sourceCurrency || field.sourcedCurrency);
    return (editable(field, index) || followsSource)
      && (form.duplicateSource || (form.values[index] ?? "") !== (form.id ? baseline[index] ?? "" : ""));
  }).map(group));
  return Object.fromEntries(form.fields.flatMap((field, index) =>
    changed.has(group(field)) && (editable(field, index) || field.sourcedCurrency || field.sourceCurrency)
      ? [[field.dataKey, form.values[index] ?? ""]] : []));
}

/** Omission keeps the stored mode. The server may recalculate automatic values when inputs change. */
export function overrideWriteData(
  data: Record<string, unknown>, form: OverrideFields & Pick<FormStateShape, "id" | "duplicateSource">,
): Record<string, unknown> {
  const writes = { ...data };
  form.fields.forEach((field, index) => {
    if (!acceptsOverride(field)) return;
    const column = field.dataKey;
    const intent = form.valueOverrides?.[column]?.intent ?? (form.id || form.duplicateSource || isExchangeRateField(field) ? "omitted" : "automatic");
    switch (intent) {
      case "omitted":
        delete writes[column];
        break;
      case "manual":
        writes[column] = { mode: "manual", value: Object.hasOwn(data, column) ? data[column] : form.values[index] } satisfies ValueWrite;
        break;
      case "automatic":
      case "reset":
        writes[column] = { mode: "automatic" } satisfies ValueWrite;
        break;
    }
  });
  return writes;
}

/** Records what the person entered. Entering the copied value again follows the copy instead of overriding it. */
export function markManualValue(form: OverrideFields, index: number): void {
  const field = form.fields[index];
  if (!acceptsOverride(field)) return;
  const previous = form.valueOverrides?.[field.dataKey];
  const copied = previous ? automaticValue(previous) : "";
  if (!sameAsCopy(field, copied, form.values[index] ?? "")) {
    setManualValue(form, index);
    return;
  }
  const baseline = previous?.baseline ?? "automatic";
  // The text stays as typed, so that "10.5" can still become "10.55" over a copied "10.50".
  form.valueOverrides = { ...form.valueOverrides, [field.dataKey]: {
    ...previous, baseline, intent: baseline === "manual" ? "reset" : "automatic",
    expected: copied, actual: undefined, overriddenAt: undefined, overriddenBy: undefined, given: undefined,
  } };
}

function setManualValue(form: OverrideFields, index: number): void {
  const field = form.fields[index];
  const previous = form.valueOverrides?.[field.dataKey];
  form.valueOverrides = { ...form.valueOverrides, [field.dataKey]: {
    ...previous, baseline: previous?.baseline ?? "automatic", intent: "manual",
    expected: previous?.liveExpected ?? previous?.expected ?? "", actual: form.values[index],
    overriddenAt: undefined, overriddenBy: undefined, given: undefined,
  } };
}

/** Whether two amounts are the same, however many zeros they end with. */
export function sameAmount(a: string, b: string) {
  const plain = (value: string) => /^-?\d+\.\d+$/.test(value) ? value.replace(/\.?0+$/, "") : value;
  return plain(a) === plain(b);
}

/** Only deliberate new-row assignments select a mode. Hydration and defaults leave it alone. */
export function applyMappedIntent(form: OverrideFields, index: number): void {
  const field = form.fields[index];
  if (!acceptsOverride(field)) return;
  if (form.values[index]?.trim()) {
    setManualValue(form, index);
    return;
  }
  form.valueOverrides = { ...form.valueOverrides, [field.dataKey]: { intent: "automatic", baseline: "automatic" } };
}

/** What the field holds once its manual value is reset. Empty also when it is still to be calculated. */
export function automaticValue(entry: ValueOverrideEntry): string {
  return entry.liveExpected ?? entry.expected ?? "";
}

export function resetValueOverride(form: OverrideFields, index: number): void {
  const column = form.fields[index].dataKey;
  const entry = form.valueOverrides?.[column];
  if (!entry || !hasManualValue(entry)) return;
  form.valueOverrides = { ...form.valueOverrides, [column]: {
    ...entry, intent: entry.baseline === "manual" ? "reset" : "automatic", actual: undefined, overriddenAt: undefined, overriddenBy: undefined,
  } };
  form.values[index] = automaticValue(entry);
}

/** Refreshing the source changes the copy underneath a manual value. */
export function applyCopiedValue(form: OverrideFields, index: number, copied: string): boolean {
  const column = form.fields[index].dataKey;
  const entry = form.valueOverrides?.[column];
  form.valueOverrides = {
    ...form.valueOverrides,
    [column]: { ...(entry ?? { intent: "automatic", baseline: "automatic" }), expected: copied },
  };
  return hasManualValue(entry);
}

export function initializeValueOverrides(form: OverrideFields, scripts: readonly FormTableScript[], response: Parameters<typeof valueOverridesFromResponse>[0]): void {
  const entries = valueOverridesFromResponse(response);
  for (const script of scripts) {
    if (script.enforcement !== ScriptEnforcement.Overridable || Object.hasOwn(entries, script.targetColumn)) continue;
    if (form.fields.some((field) => field.dataKey === script.targetColumn)) {
      entries[script.targetColumn] = { intent: "omitted", baseline: "automatic" };
    }
  }
  form.fields.forEach((field, index) => {
    if ((field.linkedValue?.overridable || isExchangeRateField(field)) && !Object.hasOwn(entries, field.dataKey)) {
      entries[field.dataKey] = { expected: form.values[index] ?? "", intent: "omitted", baseline: "automatic" };
    }
  });
  form.valueOverrides = entries;
}

export const SCRIPT_RECOMPUTE_DELAY = 150;

type ScriptForm = Pick<FormStateShape, "profileName" | "tableName" | "id" | "rowRevision" | "fields" | "values" | "valueOverrides">;

/** Links whose reviewed values the save will take over, by column. A link that is only chosen is not among them. */
export type AcceptedLinks = Readonly<Record<string, { id: string; revision: Int64 }>>;

export type ScriptPreviewInput = {
  key: string;
  hydrationKey: string;
  profileName: string;
  tableName: string;
  rowId: string | null;
  rowData: Record<string, string>;
  acceptedLinks: AcceptedLinks;
  targets: readonly string[];
  overridden: readonly string[];
};

export function scriptPreviewInput(form: ScriptForm, scripts: readonly FormTableScript[], scope: string, accepted: AcceptedLinks = {}): ScriptPreviewInput | null {
  const active = scripts.filter((script) => script.clientEvaluable);
  if (active.length === 0) return null;
  const targets = active.map((script) => script.targetColumn);
  const targetSet = new Set(targets);
  const rowData = Object.fromEntries(form.fields.flatMap((field, index) =>
    field.dataKey.startsWith("__") ? [] : [[field.dataKey, form.values[index] ?? ""]],
  ));
  const overridden = targets.filter((key) => {
    const entry = form.valueOverrides?.[key];
    return entry?.intent === "omitted" || hasManualValue(entry);
  });
  const sources = Object.entries(rowData).filter(([key]) => !targetSet.has(key) || overridden.includes(key));
  // An accepted link counts only while the field still points at its record.
  const acceptedLinks = Object.entries(accepted).filter(([column, link]) => normalizeRecordId(rowData[column]) === link.id)
    .sort(([a], [b]) => a < b ? -1 : 1);
  // The ID stays the same when newer values of that record are accepted, so the revision is part of what was loaded.
  const identity = [scope, form.profileName, form.tableName, form.id, form.rowRevision, active, acceptedLinks];
  const key = JSON.stringify([identity, sources, overridden]);
  const dependencies = active.flatMap((script) => script.dependencies);
  const hydrationInputs = dependencies.some((dependency) => dependency.kind.kind === "relatedAggregate")
    ? sources
    : dependencies.filter((dependency) => dependency.targetTable !== form.tableName && dependency.linkColumn)
      .map((dependency) => [dependency.linkColumn, rowData[dependency.linkColumn] ?? ""]);
  return {
    key,
    hydrationKey: JSON.stringify([identity, hydrationInputs]),
    profileName: form.profileName,
    tableName: form.tableName,
    rowId: form.id || null,
    rowData,
    acceptedLinks: Object.fromEntries(acceptedLinks),
    targets,
    overridden,
  };
}

export function scriptPreviewValues(input: ScriptPreviewInput, updates: Record<string, string>): Record<string, string> {
  const keys = Object.keys(updates);
  if (keys.length !== input.targets.length || input.targets.some((key) => !Object.hasOwn(updates, key) || typeof updates[key] !== "string")
    || keys.some((key) => !input.targets.includes(key))) {
    throw new Error("Script calculation returned incomplete or unexpected fields");
  }
  return updates;
}

export function applyScriptPreview(
  form: FormStateShape,
  scripts: readonly FormTableScript[],
  scope: string,
  input: ScriptPreviewInput,
  updates: Record<string, string>,
): FormStateShape {
  if (scriptPreviewInput(form, scripts, scope, input.acceptedLinks)?.key !== input.key) return form;
  scriptPreviewValues(input, updates);
  const next = { ...form, values: [...form.values] };
  applyScriptUpdates(next, updates);
  return next.values.some((value, index) => value !== form.values[index])
    || JSON.stringify(next.valueOverrides ?? {}) !== JSON.stringify(form.valueOverrides ?? {}) ? next : form;
}

type CleanPreviewPrevious = Pick<FormStateShape, "hasUnsavedChanges" | "values"> & {
  id?: string;
  autofilledValues?: string[];
  fields?: FormStateShape["fields"];
  companyQueries?: FormStateShape["companyQueries"];
  quantityLedgerFields?: FormStateShape["quantityLedgerFields"];
  serverOwnedFields?: FormStateShape["serverOwnedFields"];
  referenceDisplayFields?: FormStateShape["referenceDisplayFields"];
  childReferenceFields?: FormStateShape["childReferenceFields"];
  valueOverrides?: FormStateShape["valueOverrides"];
};

type CleanPreviewNext = Pick<FormStateShape, "fields" | "values" | "baselineValues"> & {
  id?: string;
  autofilledValues?: string[];
  valueOverrides?: FormStateShape["valueOverrides"];
};

function hasNoUserEditsBeforePreview(previous: CleanPreviewPrevious): boolean {
  if (!previous.hasUnsavedChanges) return true;
  if (previous.id || !previous.autofilledValues) return false;
  if (Object.values(previous.companyQueries ?? {}).some((query) => query.length > 0)) return false;
  return !previous.values.some((value, index) => {
    const field = previous.fields?.[index];
    if (field && overrideModeChanged(previous.valueOverrides?.[field.dataKey])) return true;
    if (
      previous.referenceDisplayFields?.has(index)
      || previous.childReferenceFields?.has(index)
      || previous.quantityLedgerFields?.has(index)
      || previous.serverOwnedFields?.has(index)
      || (field?.linkedValue && (!field.linkedValue.overridable || !hasManualValue(previous.valueOverrides?.[field.dataKey])))
      || field?.isComputed
      || field?.fixedCurrency
      || field?.sourceCurrency
      || (field?.overridableScript && !hasManualValue(previous.valueOverrides?.[field.dataKey]))
    ) {
      return false;
    }
    return value !== (previous.autofilledValues?.[index] ?? "");
  });
}

/**
 * A row without user edits stays without user edits when calculated fields
 * (strict or un-overridden overridable scripts) show a newer result: the user
 * changed nothing to save.
 */
export function keepCleanAfterPreview(
  previous: CleanPreviewPrevious,
  next: CleanPreviewNext,
  updates?: Record<string, string>,
): void {
  if (!hasNoUserEditsBeforePreview(previous)) return;
  const adopt = (index: number) => {
    if (next.values[index] === previous.values[index]) return false;
    const field = next.fields[index];
    if (!field) return false;
    if (field.isComputed) return true;
    if (hasManualValue(next.valueOverrides?.[field.dataKey])) return false;
    return Boolean(
      (updates && Object.hasOwn(updates, field.dataKey))
      || (!next.id && field.overridableScript),
    );
  };
  next.baselineValues = next.baselineValues.map((value, index) => (adopt(index) ? next.values[index] : value));
  if (next.autofilledValues) {
    next.autofilledValues = next.autofilledValues.map((value, index) => (adopt(index) ? next.values[index] : value));
  }
}

export function applyScriptUpdates(form: OverrideFields & Pick<FormStateShape, "id" | "duplicateSource">, updates: Record<string, string>): void {
  form.valueOverrides = { ...form.valueOverrides };
  form.fields.forEach((field, index) => {
    const key = field.dataKey;
    if (!Object.hasOwn(updates, key)) return;
    const override = Object.hasOwn(form.valueOverrides!, key) ? form.valueOverrides![key] : undefined;
    if (!override || override.intent === "automatic" || override.intent === "reset") {
      form.values[index] = updates[key];
      if (override) form.valueOverrides![key] = { ...override, liveExpected: updates[key] };
      else if (!form.id && !form.duplicateSource && acceptsScriptOverride(field)) {
        form.valueOverrides![key] = { baseline: "automatic", intent: "automatic", liveExpected: updates[key] };
      }
    } else if (override.intent === "omitted") {
      form.valueOverrides![key] = { ...override, liveExpected: updates[key] };
    } else if (override.given && sameAmount(form.values[index], updates[key])) {
      form.values[index] = updates[key];
      form.valueOverrides![key] = { baseline: "automatic", intent: "automatic", liveExpected: updates[key] };
    } else {
      form.valueOverrides![key] = { ...override, expected: updates[key], liveExpected: updates[key] };
    }
  });
}

export type ScriptPreviewBridge = {
  prepare(input: ScriptPreviewInput): Promise<string>;
  calculate(snapshot: string, rowData: Record<string, string>, overridden: readonly string[]): Promise<Record<string, string>>;
};

type Schedule = (callback: () => void, delay: number) => () => void;
const scheduleTimer: Schedule = (callback, delay) => {
  const timer = setTimeout(callback, delay);
  return () => clearTimeout(timer);
};

export class ComputedScriptRunner {
  private version = 0;
  private cancelTimer: (() => void) | null = null;
  private pending: (() => Promise<void>) | null = null;
  private cached: { key: string; snapshot: string } | null = null;

  private readonly bridge: ScriptPreviewBridge;
  private readonly timer: Schedule;

  constructor(bridge: ScriptPreviewBridge, timer: Schedule = scheduleTimer) {
    this.bridge = bridge;
    this.timer = timer;
  }

  schedule(
    input: ScriptPreviewInput,
    onValues: (values: Record<string, string>) => void,
    onError: (error: unknown) => void,
    delay = SCRIPT_RECOMPUTE_DELAY,
  ): void {
    this.cancel();
    const version = this.version;
    const run = async () => {
      try {
        let snapshot = this.cached?.key === input.hydrationKey ? this.cached.snapshot : null;
        if (snapshot === null) {
          snapshot = await this.bridge.prepare(input);
          if (version !== this.version) return;
          this.cached = { key: input.hydrationKey, snapshot };
        }
        const values = await this.bridge.calculate(snapshot, input.rowData, input.overridden);
        if (version === this.version) onValues(scriptPreviewValues(input, values));
      } catch (error) {
        if (version === this.version) onError(error);
      }
    };
    this.pending = run;
    this.cancelTimer = this.timer(() => {
      this.pending = null;
      this.cancelTimer = null;
      void run();
    }, delay);
  }

  flush(): void {
    this.cancelTimer?.();
    this.cancelTimer = null;
    const run = this.pending;
    this.pending = null;
    if (run) void run();
  }

  cancel(): void {
    this.version += 1;
    this.cancelTimer?.();
    this.cancelTimer = null;
    this.pending = null;
  }
}
