// Port of `client/src/pages/forms/scripts.rs` data shapes + dependency helpers.
// Tauri evaluates draft previews. The server calculates the committed values.
// The browser uses metadata to mark computed fields and clear dependents on edit.

import { conversionDependents } from "../../modules/exchange_rates/rateFields.ts";
import { hasManualValue, scriptApplies } from "./computedScripts.ts";
import type { FormStateShape } from "./state";
import {
  AggregateOperation, LedgerEffectOperation, ScriptDependencyKind, ScriptEnforcement, parseScriptEnforcement,
  parseAggregateOperation, parseLedgerEffectOperation, parseScriptDependencyKind,
} from "../../shared/utils/protocolEnums.ts";

export type FormScriptDependencyKind =
  | { kind: "columnAccess"; column: string }
  | { kind: "relatedAggregate"; operation: AggregateOperation; column?: string; viaTable: string }
  | { kind: "quantityEffect"; operation: LedgerEffectOperation; column: string };

export type FormScriptDependency = {
  targetTable: string;
  linkColumn: string; // foreign-key column that selects the related row; empty = self
  nameInScript: string; // e.g. "invoice" in (steel_get_column "invoice" "amount")
  kind: FormScriptDependencyKind;
};

export type FormTableScript = {
  id: number;
  targetColumn: string;
  targetColumnType: string;
  appliesAfterId?: string;
  script: string;
  description: string;
  displayEquation: string;
  dependencies: FormScriptDependency[];
  clientEvaluable: boolean;
  enforcement: ScriptEnforcement;
};

// Mirrors From<StoredTableScript> client_evaluable check.
export function formScriptsFromResponse(scripts: unknown): FormTableScript[] {
  const response = scripts as any;
  const list: any[] = Array.isArray(response) ? response : (response?.scripts ?? response?.table_scripts ?? []);
  return (list as any[]).map((value: any): FormTableScript => {
    const deps: FormScriptDependency[] = (value.dependencies ?? []).map((dep: any) => {
      const dependency_type = parseScriptDependencyKind(dep.dependency_type ?? dep.dependencyType);
      const target_table: string = dep.target_table ?? dep.targetTable ?? "";
      const link_column: string = dep.link_column ?? dep.linkColumn ?? "";
      const name_in_script: string = dep.name_in_script ?? dep.nameInScript ?? target_table;
      const column: string = dep.column ?? "";
      const operation = dep.operation;
      const via_table: string = dep.via_table ?? dep.viaTable ?? "";
      let kind: FormScriptDependencyKind;
      if (dependency_type === ScriptDependencyKind.RelatedAggregate) {
        if (!operation || typeof operation !== "object" || Array.isArray(operation) || Object.keys(operation).length !== 1 || !("AggregateOperation" in operation)) {
          throw new Error("Aggregate dependency requires an aggregate operation");
        }
        const aggregateOperation = parseAggregateOperation(operation.AggregateOperation);
        const rowOperation = aggregateOperation === AggregateOperation.CountRows || aggregateOperation === AggregateOperation.Exists;
        if (rowOperation !== !column) throw new Error("Aggregate dependency has invalid column arguments");
        kind = { kind: "relatedAggregate", operation: aggregateOperation, column: column || undefined, viaTable: via_table };
      } else if (dependency_type === ScriptDependencyKind.ColumnAccess) {
        if (operation != null) throw new Error("Column dependency cannot have an operation");
        kind = { kind: "columnAccess", column };
      } else {
        if (!operation || typeof operation !== "object" || Array.isArray(operation) || Object.keys(operation).length !== 1 || !("LedgerOperation" in operation)) {
          throw new Error("Ledger dependency requires a ledger operation");
        }
        kind = { kind: "quantityEffect", operation: parseLedgerEffectOperation(operation.LedgerOperation), column };
      }
      return { targetTable: target_table, linkColumn: link_column, nameInScript: name_in_script, kind };
    });
    const clientEvaluable = deps.every((dep) =>
      dep.kind.kind === "columnAccess" || dep.kind.kind === "relatedAggregate" || dep.kind.kind === "quantityEffect"
    );
    return {
      id: Number(value.id ?? 0),
      targetColumn: value.target_column ?? value.targetColumn ?? "",
      appliesAfterId: value.applies_after_id,
      targetColumnType: value.target_column_type ?? value.targetColumnType ?? "",
      script: value.script ?? "",
      description: value.description ?? "",
      displayEquation: value.display_equation ?? value.displayEquation ?? "",
      dependencies: deps,
      clientEvaluable,
      enforcement: parseScriptEnforcement(value.enforcement),
    };
  });
}

export function isOverridableScript(script: FormTableScript): boolean {
  return script.enforcement === ScriptEnforcement.Overridable;
}

export function isStrictScript(script: FormTableScript): boolean {
  return script.enforcement === ScriptEnforcement.Strict;
}

function scriptDependsOnField(script: FormTableScript, currentTable: string, changedFieldKey: string): boolean {
  return script.dependencies.some((dep) => {
    if (dep.kind.kind === "columnAccess" && !dep.linkColumn && dep.targetTable === currentTable) {
      return dep.kind.column === changedFieldKey;
    }
    if (dep.kind.kind === "columnAccess" || dep.kind.kind === "quantityEffect") {
      return dep.linkColumn === changedFieldKey;
    }
    return false;
  });
}

// Mirrors `clear_dependent_script_fields` — transitively clears computed targets
// when a dependency changes, without marking them dirty.
export function clearDependentScriptFields(state: Pick<FormStateShape, "fields" | "values" | "tableName" | "valueOverrides"> & Partial<Pick<FormStateShape, "baselineValues" | "id">>, changedFieldIndex: number, scripts: FormTableScript[]): void {
  const changedField = state.fields[changedFieldIndex];
  if (!changedField) return;
  const clientScripts = scripts.filter(s => s.clientEvaluable && scriptApplies(s.appliesAfterId, state.id));
  // map targetColumn -> field index for quick lookup
  const targetIndexByKey = new Map<string, number>();
  for (let idx = 0; idx < state.fields.length; idx++) {
    const key = state.fields[idx].dataKey;
    targetIndexByKey.set(key, idx);
  }
  const currentTable = state.tableName;
  const queue: string[] = [changedField.dataKey];
  const visited = new Set<string>();
  const cleared = new Set<number>([changedFieldIndex]);
  while (queue.length > 0) {
    const changedKey = queue.shift()!;
    if (visited.has(changedKey)) continue;
    visited.add(changedKey);
    for (const { index, inputs } of conversionDependents(state.fields, changedKey, state.values)) {
      const baseline = state.baselineValues;
      const reverted = baseline && inputs.every(input => {
        const i = targetIndexByKey.get(input);
        return i !== undefined && state.values[i] === baseline[i];
      });
      state.values[index] = reverted ? baseline[index] ?? "" : "";
      queue.push(state.fields[index].dataKey);
    }
    for (const script of clientScripts) {
      if (!scriptDependsOnField(script, currentTable, changedKey)) continue;
      const targetIndex = targetIndexByKey.get(script.targetColumn);
      if (targetIndex === undefined || cleared.has(targetIndex)) continue;
      const override = state.valueOverrides?.[script.targetColumn];
      // Recalculate the suggestion, but a manual field still supplies its
      // own value to downstream scripts until the user resets it.
      if (hasManualValue(override)) continue;
      cleared.add(targetIndex);
      // clear without marking unsaved — same as Rust's set_field_value_with_mode(..., false)
      state.values[targetIndex] = "";
      if (override?.intent === "omitted") {
        state.valueOverrides = { ...state.valueOverrides };
        // A recalculated owner or reference must participate in move review.
        if (state.fields[targetIndex].isLink) {
          state.valueOverrides[script.targetColumn] = { ...override, intent: "automatic" };
        } else {
          delete state.valueOverrides[script.targetColumn];
        }
      }
      queue.push(script.targetColumn);
    }
  }
}

export function computedFieldIndices(state: FormStateShape, scripts: FormTableScript[]): Set<number> {
  const targets = new Set(scripts.filter(s => s.clientEvaluable && scriptApplies(s.appliesAfterId, state.id)).map((s) => s.targetColumn));
  const out = new Set<number>();
  state.fields.forEach((field, idx) => {
    if (targets.has(field.dataKey)) out.add(idx);
  });
  return out;
}
