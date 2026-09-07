import { parseFieldBehaviour, type FieldBehaviour } from "./behaviour.ts";
import { ManagedTableKind, parseManagedTableKind } from "../protocolEnums.ts";

export type SetupSourceState = "available" | "unavailable" | "malformed" | "not-found";

export type EffectiveNavigation =
  | {
      state: "available";
      globalMode: "id" | "position";
      tableOverride: "id" | "position" | null;
      effectiveMode: "id" | "position";
      source: "table override" | "global default";
    }
  | { state: "unavailable" | "malformed" };

export type EffectiveSetupColumn = {
  name: string;
  logicalType?: string;
  physicalType?: string;
  required?: boolean;
  nullable?: boolean;
  readOnly?: boolean;
  generated?: boolean;
  generatedFrom?: string | null;
  quantityLedger?: boolean;
  currency?: string | null;
  linkTarget?: string;
  carryRule?: FieldBehaviour;
  hiddenFromForms?: boolean;
};

export type EffectiveTableSetup = {
  tableName: string;
  selectedProfile: string;
  sources: {
    structure: SetupSourceState;
    profileDetails: SetupSourceState;
    carryRules: SetupSourceState | "none";
  };
  tableKind?: ManagedTableKind;
  global?: boolean;
  ownerProfile?: string;
  rowDisplayColumns?: string[];
  navigation: EffectiveNavigation;
  columns: EffectiveSetupColumn[];
};

export type EffectiveTableSetupInput = {
  tableName: string;
  selectedProfile: string;
  structure?: unknown;
  profileDetails?: unknown;
  navigation?: unknown;
  carryRules?: unknown;
};

export function isCarryEligibleColumn(column: EffectiveSetupColumn): boolean {
  return column.readOnly === false && column.hiddenFromForms !== true;
}

export type ProfileAliasResolution = {
  profile: string;
  conflict: boolean;
  malformed: boolean;
  values: string[];
};

type UnknownRecord = Record<string, unknown>;
type ValueRead = { present: boolean; value?: unknown };

function record(value: unknown): UnknownRecord | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as UnknownRecord
    : undefined;
}

function read(value: unknown, names: string[]): ValueRead {
  const source = record(value);
  if (!source) return { present: false };
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(source, name)) return { present: true, value: source[name] };
  }
  return { present: false };
}

function aliasReads(value: unknown, names: string[]): ValueRead[] {
  const source = record(value);
  if (!source) return [];
  return names
    .filter((name) => Object.prototype.hasOwnProperty.call(source, name))
    .map((name) => ({ present: true, value: source[name] }));
}

export function resolveProfileAlias(source: unknown, fallback: string): ProfileAliasResolution {
  const reads = aliasReads(source, ["profile_name", "profileName"]);
  const values = reads
    .filter((item) => typeof item.value === "string" && item.value.trim())
    .map((item) => (item.value as string).trim());
  const uniqueValues = [...new Set(values)];
  return {
    profile: uniqueValues.length === 1 ? uniqueValues[0] : fallback,
    conflict: uniqueValues.length > 1,
    malformed: reads.some((item) => item.value !== undefined && typeof item.value !== "string"),
    values: uniqueValues,
  };
}

function aliasBoolean(value: unknown, names: string[]): boolean | undefined {
  const values = aliasReads(value, names).map((item) => item.value);
  if (values.some((item) => item === true)) return true;
  return values.length > 0 && values.every((item) => item === false) ? false : undefined;
}

function aliasString(value: unknown, names: string[]): string | undefined {
  for (const item of aliasReads(value, names)) {
    if (typeof item.value === "string" && item.value.trim()) return item.value.trim();
  }
  return undefined;
}

function tableKindRead(value: unknown): { value?: ManagedTableKind; malformed: boolean } {
  const values = aliasReads(value, ["table_kind", "tableKind"]).map((item) => item.value);
  if (values.length === 0) return { malformed: false };
  try {
    const kinds = values.map(parseManagedTableKind);
    if (new Set(kinds).size !== 1) return { malformed: true };
    return { value: kinds[0], malformed: false };
  } catch {
    return { malformed: true };
  }
}

function aliasOptionalString(value: unknown, names: string[]): string | null | undefined {
  const values = aliasReads(value, names).map((item) => item.value);
  const positive = values.find((item) => typeof item === "string" && item.trim());
  if (typeof positive === "string") return positive.trim();
  return values.length > 0 && values.every((item) => typeof item === "string") ? null : undefined;
}

function aliasMalformed(value: unknown, names: string[], kind: "boolean" | "string" | "number"): boolean {
  const values = aliasReads(value, names).map((item) => item.value);
  if (values.length === 0) return false;
  if (kind === "boolean") {
    return values.some((item) => typeof item !== "boolean") || new Set(values).size > 1;
  }
  if (kind === "number") {
    return values.some((item) => typeof item !== "number" || !Number.isFinite(item))
      || new Set(values).size > 1;
  }
  if (values.some((item) => typeof item !== "string")) return true;
  const positive = (values as string[]).map((item) => item.trim()).filter(Boolean);
  return new Set(positive).size > 1;
}

function columnAliasesMalformed(column: unknown): boolean {
  return aliasMalformed(column, ["data_type", "dataType"], "string")
    || aliasMalformed(column, ["field_type", "fieldType"], "string")
    || aliasMalformed(column, ["is_nullable", "isNullable"], "boolean")
    || aliasMalformed(column, ["read_only", "readOnly"], "boolean")
    || aliasMalformed(column, ["quantity_ledger", "quantityLedger"], "boolean")
    || aliasMalformed(column, ["generated_from", "generatedFrom"], "string");
}

function boolValue(value: ValueRead): boolean | undefined {
  return value.present && typeof value.value === "boolean" ? value.value : undefined;
}

function stringValue(value: ValueRead): string | undefined {
  return value.present && typeof value.value === "string" && value.value.trim()
    ? value.value.trim()
    : undefined;
}

function optionalString(value: ValueRead): string | null | undefined {
  if (!value.present || typeof value.value !== "string") return undefined;
  const normalized = value.value.trim();
  return normalized || null;
}

function sameStringArray(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

type RowDisplayNormalization = { value?: string[]; malformed: boolean };

function normalizeRowDisplayColumns(detail: unknown): RowDisplayNormalization {
  const reads = aliasReads(detail, ["row_display_columns", "rowDisplayColumns"]);
  if (reads.length === 0) return { value: undefined, malformed: false };

  const candidates = reads.map((item) => {
    if (!Array.isArray(item.value) || !item.value.every((entry) => typeof entry === "string")) {
      return { valid: false, values: [] as string[] };
    }
    return {
      valid: true,
      values: item.value.map((entry) => entry.trim()).filter(Boolean),
    };
  });
  const valid = candidates.filter((candidate) => candidate.valid);
  const positive = candidates.filter((candidate) => candidate.valid && candidate.values.length > 0);
  if (positive.length > 0) {
    const chosen = positive[0].values;
    return {
      value: chosen,
      malformed: positive.some((candidate) => !sameStringArray(candidate.values, chosen)),
    };
  }
  return {
    value: valid.length > 0 ? [] : undefined,
    malformed: valid.length === 0,
  };
}

function namedRecords(value: unknown): { records: UnknownRecord[]; malformed: boolean } {
  if (!Array.isArray(value)) return { records: [], malformed: false };
  const records = value.filter((item) => {
    const candidate = record(item);
    return candidate && typeof candidate.name === "string" && candidate.name.trim().length > 0;
  }) as UnknownRecord[];
  return { records, malformed: records.length !== value.length };
}

function structureColumns(payload: unknown): { state: SetupSourceState; columns: UnknownRecord[] } {
  if (payload === undefined) return { state: "unavailable", columns: [] };
  const root = record(payload);
  const nested = record(root?.table_structure ?? root?.tableStructure);
  const rawColumns = root?.columns ?? nested?.columns;
  if (!root || !Array.isArray(rawColumns)) return { state: "malformed", columns: [] };
  const normalized = namedRecords(rawColumns);
  const malformed = normalized.malformed || normalized.records.some(columnAliasesMalformed);
  return { state: malformed ? "malformed" : "available", columns: normalized.records };
}

function tableDetail(payload: unknown, tableName: string): { state: SetupSourceState; detail?: UnknownRecord; columns: UnknownRecord[] } {
  if (payload === undefined) return { state: "unavailable", columns: [] };
  const root = record(payload);
  if (!root || !Array.isArray(root.tables)) return { state: "malformed", columns: [] };
  const detail = root.tables
    .map(record)
    .find((item) => item && item.name === tableName);
  if (!detail) return { state: "not-found", columns: [] };
  const columnsRead = read(detail, ["columns"]);
  const normalized = namedRecords(columnsRead.value);
  const rowDisplay = normalizeRowDisplayColumns(detail);
  const aliasesMalformed = aliasMalformed(detail, ["profile_name", "profileName"], "string")
    || tableKindRead(detail).malformed
    || normalized.records.some(columnAliasesMalformed)
    || rowDisplay.malformed;
  return {
    state: !columnsRead.present || !Array.isArray(columnsRead.value) || normalized.malformed || aliasesMalformed
      ? "malformed"
      : "available",
    detail,
    columns: normalized.records,
  };
}

function normalizeBehaviorMap(detail: unknown): { behaviors: UnknownRecord; malformed: boolean } {
  const behaviorMapReads = aliasReads(detail, ["column_behaviors", "columnBehaviors"]);
  if (behaviorMapReads.length === 0) return { behaviors: {}, malformed: false };

  const behaviors: UnknownRecord = {};
  let malformed = false;
  for (const behaviorMapRead of behaviorMapReads) {
    const source = record(behaviorMapRead.value);
    if (!source) {
      malformed = true;
      continue;
    }
    for (const [name, value] of Object.entries(source)) {
      const behavior = record(value);
      if (!name.trim() || !behavior) {
        malformed = true;
        continue;
      }
      const prior = record(behaviors[name]) ?? {};
      const merged = { ...prior };
      for (const [field, fieldValue] of Object.entries(behavior)) {
        if (Object.prototype.hasOwnProperty.call(merged, field) && merged[field] !== fieldValue) {
          malformed = true;
          const priorValue = merged[field];
          if (priorValue === true || fieldValue === true) merged[field] = true;
          else if (typeof priorValue === "string" && priorValue.trim()) merged[field] = priorValue;
          else merged[field] = fieldValue;
        } else {
          merged[field] = fieldValue;
        }
      }
      behaviors[name] = merged;
    }
  }

  for (const [name, value] of Object.entries(behaviors)) {
    const behavior = record(value)!;
    const normalized = { ...behavior };
    const booleanFields = ["generated", "read_only", "readOnly", "quantity_ledger", "quantityLedger", "renameable", "hidden_from_forms", "hiddenFromForms"];
    const stringFields = ["generated_from", "generatedFrom"];
    const numberFields = ["column_id", "columnId"];
    for (const field of booleanFields) {
      if (Object.prototype.hasOwnProperty.call(behavior, field) && typeof behavior[field] !== "boolean") {
        malformed = true;
        delete normalized[field];
      }
    }
    for (const field of stringFields) {
      if (Object.prototype.hasOwnProperty.call(behavior, field) && typeof behavior[field] !== "string") {
        malformed = true;
        delete normalized[field];
      }
    }
    for (const field of numberFields) {
      if (Object.prototype.hasOwnProperty.call(behavior, field)
        && (typeof behavior[field] !== "number" || !Number.isFinite(behavior[field]))) {
        malformed = true;
        delete normalized[field];
      }
    }
    if (aliasMalformed(behavior, ["read_only", "readOnly"], "boolean")
      || aliasMalformed(behavior, ["quantity_ledger", "quantityLedger"], "boolean")
      || aliasMalformed(behavior, ["hidden_from_forms", "hiddenFromForms"], "boolean")
      || aliasMalformed(behavior, ["generated_from", "generatedFrom"], "string")
      || aliasMalformed(behavior, ["column_id", "columnId"], "number")) {
      malformed = true;
    }
    behaviors[name] = normalized;
  }
  return { behaviors, malformed };
}

function normalizeNavigation(payload: unknown): EffectiveNavigation {
  if (payload === undefined) return { state: "unavailable" };
  const source = record(payload);
  const modes = new Set(["id", "position"]);
  if (!source
    || !modes.has(source.global as string)
    || !(source.table_override === null || modes.has(source.table_override as string))
    || !modes.has(source.effective as string)) {
    return { state: "malformed" };
  }
  const expected = source.table_override ?? source.global;
  if (source.effective !== expected) return { state: "malformed" };
  return {
    state: "available",
    globalMode: source.global as "id" | "position",
    tableOverride: source.table_override as "id" | "position" | null,
    effectiveMode: source.effective as "id" | "position",
    source: source.table_override === null ? "global default" : "table override",
  };
}

function normalizeCarryRules(payload: unknown): {
  state: SetupSourceState | "none";
  rules: Record<string, FieldBehaviour>;
} {
  if (payload === undefined) return { state: "unavailable", rules: {} };
  const source = record(payload);
  if (!source) return { state: "malformed", rules: {} };
  const rules: Record<string, FieldBehaviour> = {};
  let invalid = false;
  for (const [name, rawRule] of Object.entries(source)) {
    const rule = typeof rawRule === "string" ? parseFieldBehaviour(rawRule) : null;
    if (!name.trim() || !rule) {
      invalid = true;
      continue;
    }
    if (rule !== "unset") rules[name] = rule;
  }
  if (Object.keys(rules).length > 0) return { state: invalid ? "malformed" : "available", rules };
  return { state: invalid ? "malformed" : "none", rules };
}

function linkTarget(logicalType?: string): string | undefined {
  if (!logicalType) return undefined;
  const match = /^link\(([^()]+)\)$/i.exec(logicalType.trim());
  return match?.[1].trim() || undefined;
}

function conservativeBoolean(sources: unknown[], names: string[]): boolean | undefined {
  const values = sources.flatMap((source) => aliasReads(source, names).map((item) => item.value));
  if (values.some((value) => value === true)) return true;
  if (values.length > 0 && values.every((value) => value === false)) return false;
  return undefined;
}

function conservativeGeneratedFrom(sources: unknown[]): string | null | undefined {
  const values = sources.flatMap((source) => aliasReads(source, ["generated_from", "generatedFrom"]));
  for (const valueRead of values) {
    const value = optionalString(valueRead);
    if (value) return value;
  }
  if (values.length > 0 && values.every((value) => optionalString(value) === null)) return null;
  return undefined;
}

function conservativeReadOnly(sources: unknown[]): boolean | undefined {
  const hasServerOwnedSignal = sources.some((source) => (
    aliasBoolean(source, ["read_only", "readOnly"]) === true
    || aliasBoolean(source, ["generated"]) === true
    || aliasBoolean(source, ["quantity_ledger", "quantityLedger"]) === true
    || aliasOptionalString(source, ["generated_from", "generatedFrom"]) != null
  ));
  if (hasServerOwnedSignal) return true;
  return conservativeBoolean(sources, ["read_only", "readOnly"]);
}

export function effectiveTableSetup(input: EffectiveTableSetupInput): EffectiveTableSetup {
  const physical = structureColumns(input.structure);
  const logical = tableDetail(input.profileDetails, input.tableName);
  const carry = normalizeCarryRules(input.carryRules);
  const detail = logical.detail;
  const behaviorMap = normalizeBehaviorMap(detail);

  const physicalByName = new Map(physical.columns.map((column) => [String(column.name), column]));
  const logicalByName = new Map(logical.columns.map((column) => [String(column.name), column]));
  const orderedNames = [
    ...physical.columns.map((column) => String(column.name)),
    ...logical.columns.map((column) => String(column.name)),
  ].filter((name, index, all) => all.indexOf(name) === index);

  const columns = orderedNames.map((name): EffectiveSetupColumn => {
    const physicalColumn = physicalByName.get(name);
    const logicalColumn = logicalByName.get(name);
    const behavior = record(behaviorMap.behaviors[name]);
    const metadataSources = [physicalColumn, behavior, logicalColumn];
    const logicalType = aliasString(logicalColumn, ["field_type", "fieldType"]);
    const generatedFrom = conservativeGeneratedFrom(metadataSources);
    const hiddenFromForms = conservativeBoolean([behavior], ["hidden_from_forms", "hiddenFromForms"]);
    return {
      name,
      logicalType,
      physicalType: aliasString(physicalColumn, ["data_type", "dataType"]),
      required: boolValue(read(logicalColumn, ["required"])),
      nullable: aliasBoolean(physicalColumn, ["is_nullable", "isNullable"]),
      readOnly: conservativeReadOnly(metadataSources),
      generated: generatedFrom ? true : conservativeBoolean(metadataSources, ["generated"]),
      generatedFrom,
      quantityLedger: conservativeBoolean(metadataSources, ["quantity_ledger", "quantityLedger"]),
      currency: optionalString(read(logicalColumn, ["currency"])),
      linkTarget: linkTarget(logicalType),
      carryRule: carry.rules[name],
      ...(hiddenFromForms === undefined ? {} : { hiddenFromForms }),
    };
  });

  const rowDisplayColumns = normalizeRowDisplayColumns(detail).value;
  const ownerResolution = resolveProfileAlias(detail, "");

  return {
    tableName: input.tableName,
    selectedProfile: input.selectedProfile,
    sources: {
      structure: physical.state,
      profileDetails: logical.state === "available" && behaviorMap.malformed
        ? "malformed"
        : logical.state,
      carryRules: carry.state,
    },
    tableKind: tableKindRead(detail).value,
    global: boolValue(read(detail, ["global"])),
    ownerProfile: ownerResolution.conflict ? undefined : ownerResolution.profile || undefined,
    rowDisplayColumns,
    navigation: normalizeNavigation(input.navigation),
    columns,
  };
}
