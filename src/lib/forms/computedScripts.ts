import type { FormStateShape } from "./state.ts";
import type { FormTableScript } from "./scripts.ts";

export const SCRIPT_RECOMPUTE_DELAY = 500;

type ScriptForm = Pick<FormStateShape, "profileName" | "tableName" | "id" | "rowRevision" | "fields" | "values">;

export type ScriptPreviewInput = {
  key: string;
  hydrationKey: string;
  profileName: string;
  tableName: string;
  rowId: string | null;
  rowData: Record<string, string>;
  targets: readonly string[];
};

export function scriptPreviewInput(form: ScriptForm, scripts: readonly FormTableScript[], scope: string): ScriptPreviewInput | null {
  const active = scripts.filter((script) => script.clientEvaluable);
  if (active.length === 0) return null;
  const targets = active.map((script) => script.targetColumn);
  const targetSet = new Set(targets);
  const rowData = Object.fromEntries(form.fields.flatMap((field, index) =>
    field.dataKey.startsWith("__") ? [] : [[field.dataKey, form.values[index] ?? ""]],
  ));
  const sources = Object.entries(rowData).filter(([key]) => !targetSet.has(key));
  const identity = [scope, form.profileName, form.tableName, form.id, form.rowRevision, active];
  const key = JSON.stringify([identity, sources]);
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
  const values = form.fields.map((field, index) => Object.hasOwn(updates, field.dataKey) ? updates[field.dataKey] : form.values[index]);
  return values.some((value, index) => value !== form.values[index]) ? { ...form, values } : form;
}

export type ScriptPreviewBridge = {
  prepare(input: ScriptPreviewInput): Promise<string>;
  calculate(snapshot: string, rowData: Record<string, string>): Promise<Record<string, string>>;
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
        const values = await this.bridge.calculate(snapshot, input.rowData);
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
