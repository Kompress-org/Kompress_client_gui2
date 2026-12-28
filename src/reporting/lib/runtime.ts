import { formatTemporal, isCanonicalDate } from "../../shared/temporal/temporal.ts";
import { calendarToday, calendarYearStart, shiftCalendarMonth } from "../../shared/temporal/temporalCalendar.ts";
import { DataType, DefaultKind, cellText, type ActionBinding, type Cell, type DashboardDefinition, type Parameter, type ParameterBinding, type ParameterChoice, type QueryResult, type Scalar } from "./contracts.ts";

export function scalarText(scalar: Scalar): string {
  const value = scalar.value;
  if ("NullValue" in value) return "";
  return String(Object.values(value)[0]);
}

export function inputScalar(type: DataType, text: string): Scalar {
  switch (type) {
    case DataType.Text: return { value: { Text: text } };
    case DataType.Integer: {
      if (!/^-?(?:0|[1-9]\d*)$/.test(text) || text === "-0") throw new Error("Enter a whole number");
      const value = BigInt(text);
      if (value < -9223372036854775808n || value > 9223372036854775807n) throw new Error("Integer is outside the supported range");
      return { value: { Integer: text } };
    }
    case DataType.Decimal:
      if (!/^-?\d+(?:\.\d+)?$/.test(text) || text.length > 128) throw new Error("Enter a decimal using a dot as the separator");
      return { value: { Decimal: text } };
    case DataType.Date:
      if (!isCanonicalDate(text)) throw new Error("Enter a valid date");
      return { value: { Date: text } };
    case DataType.Timestamp:
      if (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(text) || !Number.isFinite(Date.parse(text))) throw new Error("Enter a timestamp including its time zone");
      return { value: { Timestamp: text } };
    case DataType.Boolean:
      if (text !== "true" && text !== "false") throw new Error("Choose true or false");
      return { value: { Boolean: text === "true" } };
    default: throw new Error("Unknown parameter type");
  }
}

export function cellScalar(cell: Cell, type: DataType): Scalar {
  if (cell.kind === "null") return { value: { NullValue: 0 } };
  if (cell.kind === "bytes" || cell.kind === "money") throw new Error("This value cannot be used as an exact report filter");
  return inputScalar(type, cellText(cell));
}

export function defaultValues(parameter: Parameter, timezone: string, now = new Date()): Scalar[] {
  if (parameter.default_kind === DefaultKind.Literal) return parameter.default_values;
  const today = calendarToday(timezone || "UTC", now);
  const value = parameter.default_kind === DefaultKind.Today ? today
    : parameter.default_kind === DefaultKind.YearStart ? calendarYearStart(today) : shiftCalendarMonth(today, 0);
  return [inputScalar(DataType.Date, value)];
}

export function lookupChoices(parameter: Parameter, result: QueryResult): ParameterChoice[] {
  const lookup = parameter.lookup;
  if (!lookup) return parameter.choices;
  if (result.truncated) throw new Error("Choice list is incomplete; narrow its dataset query");
  const valueIndex = result.columns.findIndex((column) => column.name === lookup.value_field);
  const labelIndex = result.columns.findIndex((column) => column.name === lookup.label_field);
  if (valueIndex < 0 || labelIndex < 0) throw new Error("Choice fields are missing from the result");
  const seen = new Set<string>();
  return result.rows.flatMap((row) => {
    const value = cellScalar(row[valueIndex], parameter.data_type);
    if ("NullValue" in value.value) return [];
    const key = JSON.stringify(value);
    if (seen.has(key)) return [];
    seen.add(key);
    const label = cellText(row[labelIndex]);
    const temporalLabel = /^(?:Date32|Date64|Timestamp(?:\(|$))/.test(result.columns[labelIndex].data_type);
    return [{ value, label: temporalLabel ? formatTemporal(label) : label }];
  });
}

export function actionFilters(bindings: ActionBinding[], row: Cell[], columns: QueryResult["columns"], target: DashboardDefinition): ParameterBinding[] {
  const keys = new Set<string>();
  return bindings.map((binding) => {
    if (keys.has(binding.filter_key)) throw new Error("Action repeats a target filter");
    keys.add(binding.filter_key);
    const parameter = target.filters.find((filter) => filter.parameter.key === binding.filter_key)?.parameter;
    const index = columns.findIndex((column) => column.name === binding.column_key);
    if (!parameter || index < 0 || !row[index]) throw new Error("Action refers to an unavailable field or filter");
    return { key: parameter.key, values: [cellScalar(row[index], parameter.data_type)] };
  });
}

export function mergeFilters(current: ParameterBinding[], changes: ParameterBinding[]): ParameterBinding[] {
  const merged = new Map(current.map((binding) => [binding.key, binding]));
  for (const binding of changes) merged.set(binding.key, binding);
  return [...merged.values()];
}

export type DatasetState = { status: "loading"; previous?: QueryResult } | { status: "ready"; result: QueryResult; completedAt: number } | { status: "error"; error: unknown };

export type ReportResults = { key: string; refresh: number; results: Record<string, DatasetState> };

export function resultsForRequest(state: ReportResults, key: string, refresh: number): Record<string, DatasetState> {
  if (state.key !== key) return {};
  if (state.refresh === refresh) return state.results;
  // Only a refresh of identical inputs may keep the last result visible. It is still loading for actions and lookups.
  return Object.fromEntries(Object.entries(state.results).map(([id, entry]) => [
    id, { status: "loading" as const, previous: entry.status === "ready" ? entry.result : entry.status === "loading" ? entry.previous : undefined },
  ]));
}

export async function loadDatasets(ids: string[], execute: (id: string) => Promise<QueryResult>, publish: (id: string, state: DatasetState) => void, current: () => boolean): Promise<void> {
  const pending = [...new Set(ids)];
  const worker = async () => {
    while (current()) {
      const id = pending.shift();
      if (id === undefined) return;
      publish(id, { status: "loading" });
      try {
        const result = await execute(id);
        if (current()) publish(id, { status: "ready", result, completedAt: Date.now() });
      } catch (error) {
        if (current()) publish(id, { status: "error", error });
      }
    }
  };
  await Promise.all([worker(), worker()]);
}

export function resultCsv(result: QueryResult, fields: string[]): string {
  const escape = (value: string, protect: boolean) => {
    const safe = protect && /^[\s]*[=+\-@\t\r\n]/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const indices = fields.map((field) => {
    const index = result.columns.findIndex((column) => column.name === field);
    if (index < 0) throw new Error("Export field is missing from the result");
    return index;
  });
  return [fields.map((field) => escape(field, true)).join(","), ...result.rows.map((row) => indices.map((index) => {
    const cell = row[index];
    const text = cell.kind === "null" ? "" : cellText(cell);
    const numeric = /^(?:Int|UInt|Float|Decimal)/.test(result.columns[index].data_type);
    return escape(text, !numeric);
  }).join(","))].join("\r\n");
}
