import type { FieldDefinition, FormStateShape } from "./state.ts";
import type { FormTableScript } from "./scripts.ts";
import type { RecordValueMode } from "./recordCell.ts";

import type { ScriptOverrideWarning } from "../api";
import { ScriptEnforcement } from "../../scripts/lib/scriptEnforcement.ts";

export type ScriptOverrideEntry = {
  expected?: string;
  actual?: string;
  overriddenAt?: string;
  preserved?: boolean;
  liveExpected?: string;
  /** Original source value under a persisted manual copy, even while previewing another source. */
  savedCopy?: string;
};

export type ScriptOverrideState = Record<string, ScriptOverrideEntry>;

export function hasVisibleScriptOverride(override: ScriptOverrideEntry | undefined): boolean {
  return Boolean(override && !override.preserved && override.expected !== undefined);
}

/** `ScriptOverrideWarning.source` of a row overriding its copied linked value. */
export const COPIED_LINKED_VALUE_SOURCE = 1;

/** A COPIED linked value the row may override with its own value. */
export function isOverridableCopy(field: Pick<FormStateShape["fields"][number], "linkedValue"> | undefined): boolean {
  return field?.linkedValue?.overridable === true;
}

export function scriptOverridesFromResponse(response: { script_overrides?: ScriptOverrideWarning[]; row?: { script_overrides?: ScriptOverrideWarning[] } } | null | undefined): ScriptOverrideState {
  return Object.fromEntries((response?.row?.script_overrides ?? response?.script_overrides ?? []).map((warning) =>
    [warning.column, warning.source === COPIED_LINKED_VALUE_SOURCE
      ? { expected: warning.expected_value, actual: warning.actual_value, savedCopy: warning.expected_value }
      : { expected: warning.expected_value, actual: warning.actual_value, overriddenAt: warning.overridden_at }],
  ));
}

type OverrideFields = Pick<FormStateShape, "fields" | "values" | "scriptOverrides" | "baselineManualScripts">;

export function manualScriptColumns(overrides: ScriptOverrideState): string[] {
  return Object.keys(overrides).filter(column => !overrides[column].preserved && overrides[column].savedCopy === undefined);
}

type OverrideWrite = { mode: "manual" | "reset"; value: string };

export type ModeChange = { column: string; before: RecordValueMode; after: RecordValueMode };

export function acceptsScriptOverride(field: FieldDefinition): boolean {
  return !!field.overridableScript || field.columnInfo?.origin === "script_overridable";
}

export function pendingValueModes(
  fields: readonly FormStateShape["fields"][number][], overrides: ScriptOverrideState,
  baseline: readonly string[],
): ModeChange[] {
  const changes: ModeChange[] = [];
  for (const field of fields) {
    const copy = isOverridableCopy(field);
    if (!copy && !acceptsScriptOverride(field)) continue;
    const entry = overrides[field.dataKey];
    const wasManual = copy ? entry?.savedCopy !== undefined : baseline.includes(field.dataKey);
    const manual = !!entry && !entry.preserved;
    if (wasManual === manual) continue;
    const automatic = copy ? "copied" : "calculated";
    changes.push({ column: field.displayName || field.dataKey,
      before: wasManual ? "manual" : automatic, after: manual ? "manual" : automatic });
  }
  return changes;
}

/** Automatic calculations, manual entries and explicit resets can all have the same value. */
export function overrideWriteData(
  data: Record<string, unknown>, form: OverrideFields, scripts: readonly FormTableScript[],
): Record<string, unknown> {
  const writes = { ...data };
  for (const field of form.fields) {
    if (!isOverridableCopy(field)) continue;
    const column = field.dataKey;
    // Never submit an echoed projection as an explicit manual choice.
    const override = form.scriptOverrides?.[column];
    if (!override || override.preserved) {
      if (override?.savedCopy !== undefined) writes[column] = { mode: "reset", value: "" } satisfies OverrideWrite;
      else delete writes[column];
    } else if (typeof data[column] === "string") {
      writes[column] = { mode: "manual", value: data[column] } satisfies OverrideWrite;
    }
  }
  for (const script of scripts) {
    if (script.enforcement !== ScriptEnforcement.Overridable) continue;
    const column = script.targetColumn;
    const override = form.scriptOverrides?.[column];
    if (override && !override.preserved && typeof data[column] === "string") {
      writes[column] = { mode: "manual", value: data[column] } satisfies OverrideWrite;
    } else if (!override && form.baselineManualScripts?.includes(column)) {
      const index = form.fields.findIndex(field => field.dataKey === column);
      if (index >= 0) writes[column] = { mode: "reset", value: form.values[index] ?? "" } satisfies OverrideWrite;
    }
  }
  return writes;
}

/** An explicit mode change can leave the displayed value unchanged. */
export function overrideModeChanged(field: FieldDefinition, override: ScriptOverrideEntry | undefined, baseline?: readonly string[]): boolean {
  const manual = !!override && !override.preserved;
  if (isOverridableCopy(field)) return manual !== (override?.savedCopy !== undefined);
  return !!field.overridableScript && manual !== !!baseline?.includes(field.dataKey);
}

export function markScriptOverride(form: OverrideFields, index: number, scripts: readonly FormTableScript[]): void {
  if (isOverridableCopy(form.fields[index])) {
    // Typing the same price is still a manual choice. Clearing returns to the saved copy.
    const field = form.fields[index];
    const previous = form.scriptOverrides?.[field.dataKey];
    const expected = previous?.expected ?? "";
    const value = form.values[index] ?? "";
    const overridden = value.trim() !== "";
    const next: ScriptOverrideEntry = overridden ? { expected, actual: value } : { expected, preserved: true };
    if (previous?.savedCopy !== undefined) next.savedCopy = previous.savedCopy;
    form.scriptOverrides = { ...form.scriptOverrides, [field.dataKey]: next };
    return;
  }
  const column = form.fields[index]?.dataKey;
  if (!scripts.some((script) => script.targetColumn === column && script.enforcement === ScriptEnforcement.Overridable)) return;
  const previous = form.scriptOverrides?.[column];
  const expected = previous?.liveExpected ?? previous?.expected;
  form.scriptOverrides = { ...form.scriptOverrides, [column]: expected === undefined ? {} : { expected, liveExpected: previous?.liveExpected } };
}

export function resetScriptOverride(form: OverrideFields, index: number): void {
  const column = form.fields[index].dataKey;
  const override = form.scriptOverrides?.[column];
  if (!override) return;
  form.scriptOverrides = { ...form.scriptOverrides };
  delete form.scriptOverrides[column];
  if (isOverridableCopy(form.fields[index])) {
    const next: ScriptOverrideEntry = { expected: override.expected, preserved: true };
    if (override.savedCopy !== undefined) next.savedCopy = override.savedCopy;
    form.scriptOverrides[column] = next;
  }
  form.values[index] = override.liveExpected ?? override.expected ?? "";
}

/** Refreshing the source changes the copy underneath a manual value. */
export function applyCopiedValue(form: OverrideFields, index: number, copied: string): boolean {
  const column = form.fields[index].dataKey;
  const override = form.scriptOverrides?.[column];
  form.scriptOverrides = {
    ...form.scriptOverrides,
    [column]: { ...(override ?? { preserved: true }), expected: copied },
  };
  return !!override && !override.preserved;
}

/** Omit unchanged overrides. An explicit reset clears the override even if the amount stayed equal. */
export function copiedOverrideWrites(form: Pick<FormStateShape, "fields" | "values" | "baselineValues" | "scriptOverrides">): Record<string, string> {
  const writes: Record<string, string> = {};
  form.fields.forEach((field, index) => {
    if (!isOverridableCopy(field)) return;
    const override = form.scriptOverrides?.[field.dataKey];
    if (!override) return;
    if (override.preserved) {
      if (override.savedCopy !== undefined) writes[field.dataKey] = "";
    } else if (override.savedCopy === undefined || form.values[index] !== form.baselineValues[index]) {
      writes[field.dataKey] = form.values[index] ?? "";
    }
  });
  return writes;
}

export function initializeScriptOverrides(form: OverrideFields, scripts: readonly FormTableScript[], response?: Parameters<typeof scriptOverridesFromResponse>[0]): void {
  form.scriptOverrides = scriptOverridesFromResponse(response);
  form.baselineManualScripts = manualScriptColumns(form.scriptOverrides);
  for (const script of scripts) {
    if (script.enforcement !== ScriptEnforcement.Overridable || Object.hasOwn(form.scriptOverrides, script.targetColumn)) continue;
    if (form.fields.some((field) => field.dataKey === script.targetColumn)) {
      form.scriptOverrides[script.targetColumn] = { preserved: true };
    }
  }
  form.fields.forEach((field, index) => {
    if (isOverridableCopy(field) && !Object.hasOwn(form.scriptOverrides!, field.dataKey)) {
      form.scriptOverrides![field.dataKey] = { expected: form.values[index] ?? "", preserved: true };
    }
  });
}

export const SCRIPT_RECOMPUTE_DELAY = 150;

type ScriptForm = Pick<FormStateShape, "profileName" | "tableName" | "id" | "rowRevision" | "fields" | "values" | "scriptOverrides">;

/** Clearing an override submits Empty, but calculations and validation use the underlying copy. */
export function effectiveInput(form: OverrideFields, index: number): string {
  const field = form.fields[index];
  const value = form.values[index] ?? "";
  if (!field.linkedValue?.overridable || value.trim() !== "") return value;
  return form.scriptOverrides?.[field.dataKey]?.expected ?? "";
}

export type ScriptPreviewInput = {
  key: string;
  hydrationKey: string;
  profileName: string;
  tableName: string;
  rowId: string | null;
  rowData: Record<string, string>;
  targets: readonly string[];
  overridden: readonly string[];
};

export function scriptPreviewInput(form: ScriptForm, scripts: readonly FormTableScript[], scope: string): ScriptPreviewInput | null {
  const active = scripts.filter((script) => script.clientEvaluable);
  if (active.length === 0) return null;
  const targets = active.map((script) => script.targetColumn);
  const targetSet = new Set(targets);
  const rowData = Object.fromEntries(form.fields.flatMap((field, index) =>
    field.dataKey.startsWith("__") ? [] : [[field.dataKey, effectiveInput(form, index)]],
  ));
  const overridden = targets.filter((key) => Object.hasOwn(form.scriptOverrides ?? {}, key));
  const sources = Object.entries(rowData).filter(([key]) => !targetSet.has(key) || overridden.includes(key));
  const identity = [scope, form.profileName, form.tableName, form.id, form.rowRevision, active];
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
  if (scriptPreviewInput(form, scripts, scope)?.key !== input.key) return form;
  scriptPreviewValues(input, updates);
  const next = { ...form, values: [...form.values] };
  applyScriptUpdates(next, updates);
  return next.values.some((value, index) => value !== form.values[index])
    || JSON.stringify(next.scriptOverrides ?? {}) !== JSON.stringify(form.scriptOverrides ?? {}) ? next : form;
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
  scriptOverrides?: FormStateShape["scriptOverrides"];
};

type CleanPreviewNext = Pick<FormStateShape, "fields" | "values" | "baselineValues"> & {
  id?: string;
  autofilledValues?: string[];
  scriptOverrides?: FormStateShape["scriptOverrides"];
};

function hasNoUserEditsBeforePreview(previous: CleanPreviewPrevious): boolean {
  if (!previous.hasUnsavedChanges) return true;
  if (previous.id || !previous.autofilledValues) return false;
  if (Object.values(previous.companyQueries ?? {}).some((query) => query.length > 0)) return false;
  return !previous.values.some((value, index) => {
    const field = previous.fields?.[index];
    if (field && overrideModeChanged(field, previous.scriptOverrides?.[field.dataKey])) return true;
    if (
      previous.referenceDisplayFields?.has(index)
      || previous.childReferenceFields?.has(index)
      || previous.quantityLedgerFields?.has(index)
      || previous.serverOwnedFields?.has(index)
      || (field?.linkedValue && (!field.linkedValue.overridable || !hasVisibleScriptOverride(previous.scriptOverrides?.[field.dataKey])))
      || field?.isComputed
      || field?.fixedCurrency
      || field?.sourceCurrency
      || (field?.overridableScript && !Object.hasOwn(previous.scriptOverrides ?? {}, field.dataKey))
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
    if (Object.hasOwn(next.scriptOverrides ?? {}, field.dataKey)) return false;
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

export function applyScriptUpdates(form: OverrideFields, updates: Record<string, string>): void {
  form.scriptOverrides = { ...form.scriptOverrides };
  form.fields.forEach((field, index) => {
    const key = field.dataKey;
    if (!Object.hasOwn(updates, key)) return;
    const override = Object.hasOwn(form.scriptOverrides!, key) ? form.scriptOverrides![key] : undefined;
    if (!override) form.values[index] = updates[key];
    else if (override.preserved) form.scriptOverrides![key] = { ...override, liveExpected: updates[key] };
    else if (override.overriddenAt && override.actual === form.values[index]) {
      form.scriptOverrides![key] = { ...override, liveExpected: updates[key] };
    } else {
      form.scriptOverrides![key] = { ...override, expected: updates[key], liveExpected: updates[key] };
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
