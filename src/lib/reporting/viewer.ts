import { DataType, ExecutionPurpose, PeriodBoundary, type DashboardDefinition, type DateRange, type PanelPreference, type ParameterBinding, type PersonalView, type ReportPeriod, type Scalar } from "./contracts.ts";
import { defaultValues, inputScalar, scalarText } from "./runtime.ts";

export const CalendarUnit = { Month: 1, Quarter: 2, Year: 3, Custom: 4 } as const;
export type CalendarUnit = typeof CalendarUnit[keyof typeof CalendarUnit];
export type CalendarRange = { start: string; end: string };
export type ViewerSelection = {
  filters: ParameterBinding[];
  draft: ParameterBinding[];
  panels: PanelPreference[];
  selectedView: string;
  viewTitle: string;
  purpose: ExecutionPurpose;
  action: { panel_id: string; action_index: number };
  version: number;
};

function date(value: string): Date {
  inputScalar(DataType.Date, value);
  return new Date(`${value}T00:00:00Z`);
}
function iso(value: Date): string {
  const result = value.toISOString().slice(0, 10);
  inputScalar(DataType.Date, result);
  return result;
}
export function offsetDate(value: string, days: number): string {
  const result = date(value);
  result.setUTCDate(result.getUTCDate() + days);
  return iso(result);
}
export function calendarRange(anchor: string, unit: Exclude<CalendarUnit, typeof CalendarUnit.Custom>): CalendarRange {
  const start = date(anchor);
  const month = start.getUTCMonth();
  start.setUTCDate(1);
  start.setUTCMonth(unit === CalendarUnit.Year ? 0 : unit === CalendarUnit.Quarter ? Math.floor(month / 3) * 3 : month);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + (unit === CalendarUnit.Year ? 12 : unit === CalendarUnit.Quarter ? 3 : 1));
  end.setUTCDate(end.getUTCDate() - 1);
  return { start: iso(start), end: iso(end) };
}
export function rangeUnit(range: CalendarRange | null): CalendarUnit {
  if (!range) return CalendarUnit.Month;
  for (const unit of [CalendarUnit.Year, CalendarUnit.Quarter, CalendarUnit.Month]) {
    const candidate = calendarRange(range.start, unit);
    if (candidate.start === range.start && candidate.end === range.end) return unit;
  }
  return CalendarUnit.Custom;
}
export function shiftRange(range: CalendarRange, unit: CalendarUnit, direction: -1 | 1): CalendarRange {
  if (unit === CalendarUnit.Custom) {
    const days = (date(range.end).getTime() - date(range.start).getTime()) / 86400000 + 1;
    return { start: offsetDate(range.start, direction * days), end: offsetDate(range.end, direction * days) };
  }
  const next = date(range.start);
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + direction * (unit === CalendarUnit.Year ? 12 : unit === CalendarUnit.Quarter ? 3 : 1));
  return calendarRange(iso(next), unit);
}
export function periodKeys(period: ReportPeriod | null | undefined): string[] {
  const selection = period?.selection;
  if (!selection) return [];
  if ("DateRange" in selection) return [selection.DateRange.start_filter, selection.DateRange.end_filter];
  return ["AsOfFilter" in selection ? selection.AsOfFilter : selection.AccountingPeriodFilter];
}
export function bindingText(bindings: ParameterBinding[], key: string): string {
  return bindings.find((binding) => binding.key === key)?.values.map(scalarText).join(", ") ?? "";
}
export function readRange(config: DateRange, bindings: ParameterBinding[]): CalendarRange | null {
  try {
    const start = bindingText(bindings, config.start_filter);
    const rawEnd = bindingText(bindings, config.end_filter);
    date(start); date(rawEnd);
    const end = config.end_boundary === PeriodBoundary.Exclusive ? offsetDate(rawEnd, -1) : rawEnd;
    return start <= end ? { start, end } : null;
  } catch { return null; }
}
export function rangeBindings(config: DateRange, range: CalendarRange): ParameterBinding[] {
  date(range.start); date(range.end);
  if (range.start > range.end) throw new Error("The end date must be on or after the start date");
  return [
    { key: config.start_filter, values: [inputScalar(DataType.Date, range.start)] },
    { key: config.end_filter, values: [inputScalar(DataType.Date, config.end_boundary === PeriodBoundary.Exclusive ? offsetDate(range.end, 1) : range.end)] },
  ];
}
export function resolvedFilters(dashboard: DashboardDefinition, bindings: ParameterBinding[], timezone: string): ParameterBinding[] {
  return dashboard.filters.map(({ parameter }) => ({ key: parameter.key,
    values: bindings.find((binding) => binding.key === parameter.key)?.values ?? defaultValues(parameter, timezone),
  }));
}
export function sameFilters(left: ParameterBinding[], right: ParameterBinding[]): boolean {
  const canonical = (bindings: ParameterBinding[]) => [...bindings].sort((a, b) => a.key.localeCompare(b.key));
  return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
}
export function selectionValid(dashboard: DashboardDefinition, bindings: ParameterBinding[]): boolean {
  if (dashboard.filters.some(({ parameter }) => {
    const values = bindings.find((binding) => binding.key === parameter.key)?.values ?? [];
    return parameter.required && (!values.length || values.some((value) => "NullValue" in value.value || scalarText(value).trim() === ""));
  })) return false;
  const selection = dashboard.period?.selection;
  if (!selection) return true;
  if ("DateRange" in selection) return readRange(selection.DateRange, bindings) !== null;
  const text = bindingText(bindings, "AsOfFilter" in selection ? selection.AsOfFilter : selection.AccountingPeriodFilter);
  try { inputScalar("AsOfFilter" in selection ? DataType.Date : DataType.Integer, text); return "AsOfFilter" in selection || BigInt(text) > 0n; } catch { return false; }
}
function matchesType(value: Scalar, kind: DataType): boolean {
  if ("NullValue" in value.value) return true;
  const keys = { [DataType.Text]: "Text", [DataType.Integer]: "Integer", [DataType.Decimal]: "Decimal", [DataType.Date]: "Date", [DataType.Timestamp]: "Timestamp", [DataType.Boolean]: "Boolean" };
  try { return keys[kind] in value.value && JSON.stringify(inputScalar(kind, scalarText(value))) === JSON.stringify(value); } catch { return false; }
}
export function restoreView(dashboard: DashboardDefinition, view: Pick<PersonalView, "filters" | "panels">, timezone: string) {
  const compatible = view.filters.filter((binding) => {
    const parameter = dashboard.filters.find((filter) => filter.parameter.key === binding.key)?.parameter;
    return parameter && (parameter.multiple || binding.values.length <= 1) && binding.values.every((value) => matchesType(value, parameter.data_type) && (!parameter.required || !("NullValue" in value.value))
      && (!parameter.choices.length || parameter.choices.some((choice) => JSON.stringify(choice.value) === JSON.stringify(value))));
  });
  const panels = view.panels.filter((panel) => dashboard.panels.some((known) => known.id === panel.panel_id));
  return { filters: resolvedFilters(dashboard, compatible, timezone), panels, changed: compatible.length !== view.filters.length || panels.length !== view.panels.length };
}
export function inheritedPeriod(source: DashboardDefinition, target: DashboardDefinition, filters: ParameterBinding[]): ParameterBinding[] {
  const from = source.period?.selection, to = target.period?.selection;
  if (!from || !to) return [];
  if ("DateRange" in from && "DateRange" in to) {
    const range = readRange(from.DateRange, filters);
    return range ? rangeBindings(to.DateRange, range) : [];
  }
  const fromKey = "AsOfFilter" in from && "AsOfFilter" in to ? from.AsOfFilter : "AccountingPeriodFilter" in from && "AccountingPeriodFilter" in to ? from.AccountingPeriodFilter : null;
  const toKey = "AsOfFilter" in to ? to.AsOfFilter : "AccountingPeriodFilter" in to ? to.AccountingPeriodFilter : null;
  const binding = filters.find((binding) => binding.key === fromKey);
  return binding && toKey ? [{ key: toKey, values: binding.values }] : [];
}

// Keep only selections, never query results, and isolate them by authenticated workspace.
let activeScope = "";
const selections = new Map<string, ViewerSelection>();
export function reportSelections(scope: string) {
  if (scope !== activeScope) { selections.clear(); activeScope = scope; }
  return {
    get: (id: string) => scope === activeScope ? selections.get(id) : undefined,
    set: (id: string, selection: ViewerSelection) => {
      if (scope !== activeScope) return;
      selections.delete(id); selections.set(id, selection);
      if (selections.size > 30) selections.delete(selections.keys().next().value!);
    },
    open: (id: string, filters: ParameterBinding[], version: number) => {
      if (scope !== activeScope) return;
      const previous = selections.get(id);
      selections.set(id, { filters, draft: filters, panels: previous?.panels ?? [], selectedView: "", viewTitle: "", purpose: ExecutionPurpose.View, action: { panel_id: "", action_index: 0 }, version });
    },
  };
}
