import { translate as uiMessage } from "../../i18n";
import { incrementTrailingNumber, midnightDateTime, todayDateString, todayForField, type FieldBehaviour } from "./behaviour.ts";
import { diagnosticsFor, semanticKindFor } from "./semantics.ts";
import type { FieldDefinition, FormStateShape } from "./state.ts";

export type CarryMapping = { rule: FieldBehaviour; source?: string };
export type CarryMappings = Record<string, CarryMapping>;
export type CarryTransfers = Record<string, CarryMappings>;
export type CarryDestination = { key: string; table: string; field?: string; kind: "self" | "child" | "link" };

export function carryDestinations(source: FormStateShape): CarryDestination[] {
  const destinations: CarryDestination[] = [{ key: "self", table: source.tableName, kind: "self" }];
  for (const field of source.fields) {
    if (field.childReference && source.id) {
      const { table, column } = field.childReference;
      if (column) destinations.push({ key: `child:${table}/${column}`, table, field: column, kind: "child" });
    } else if (field.linkTargetTable) {
      destinations.push({ key: `link:${field.linkTargetTable}/${field.dataKey}`, table: field.linkTargetTable, field: field.dataKey, kind: "link" });
    }
  }
  return destinations;
}

export function carrySourceFields(source: FormStateShape): FieldDefinition[] {
  return source.fields.filter((field, index) => !field.childReference && !field.linkedValue
    && !source.childReferenceFields.has(index) && !source.referenceDisplayFields.has(index));
}

export function carrySourceValues(source: FormStateShape, mappings: CarryMappings): Record<string, string> {
  const allowed = new Set(carrySourceFields(source).map((field) => field.dataKey));
  const values: Record<string, string> = {};
  for (const mapping of Object.values(mappings)) {
    if (mapping.rule !== "copy" && mapping.rule !== "+1") continue;
    if (!mapping.source || !allowed.has(mapping.source)) throw new Error(uiMessage("ui-final-1df05fe25e4b"));
    const index = source.fields.findIndex((field) => field.dataKey === mapping.source);
    const value = source.values[index] ?? "";
    const error = diagnosticsFor(semanticKindFor(source.fields[index].dataType), value).find((item) => item.level === "error");
    if (error) throw new Error(`${mapping.source}: ${error.message}`);
    values[mapping.source] = value;
  }
  return values;
}

export function carryMappingValue(mapping: CarryMapping, field: FieldDefinition, sources: Record<string, string>, sticky: Record<string, string>, timezone?: string): string | undefined {
  switch (mapping.rule) {
    case "copy": return mapping.source ? sources[mapping.source] : undefined;
    case "+1": {
      const value = mapping.source ? sources[mapping.source] : undefined;
      return value === undefined ? undefined : incrementTrailingNumber(value) ?? undefined;
    }
    case "sticky": return sticky[field.dataKey];
    case "today": {
      const today = todayDateString(timezone);
      return todayForField({ fieldType: field.dataType, todayDate: today, todayDateTime: midnightDateTime(today) });
    }
    case "clear": return "";
    case "unset": return undefined;
  }
}

export function carryRulesFingerprint(transfers: CarryTransfers): string {
  return JSON.stringify(Object.keys(transfers).sort().map((destination) => [destination,
    Object.keys(transfers[destination]).sort().map((field) => [field, transfers[destination][field].rule, transfers[destination][field].source ?? null]),
  ]));
}
