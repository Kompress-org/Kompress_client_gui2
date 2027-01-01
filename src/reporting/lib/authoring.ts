import { translate as uiMessage } from "../../i18n";
import { DataType, DefaultKind, FilterControl, NullPolicy, NumberFormat, Orientation, PanelKind, PeriodBoundary, SortOrder, type Definition, type DatasetDefinition, type DatasetSnapshot, type Panel, type Parameter, type Scalar, type DashboardDefinition, type ReportQuery } from "./contracts.ts";
import { newDataset, newPanel } from "./designer.ts";
import type { Int64 } from "../../shared/utils/int64.ts";

export const EditorTab = { Sql: "sql", Charts: "charts", Controls: "controls", Save: "save" } as const;
export type EditorTab = typeof EditorTab[keyof typeof EditorTab];
export const SourceSection = { Report: "report", Charts: "charts" } as const;
export type SourceSection = typeof SourceSection[keyof typeof SourceSection];

type ObjectValue = Record<string, unknown>;
function object(value: unknown, path: string, fields?: string[]): ObjectValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(uiMessage("ui-final-639238c713a5"));
  const unknown = fields && Object.keys(value).find((key) => !fields.includes(key));
  if (unknown) throw new Error(uiMessage("ui-final-58b47482d217"));
  return value as ObjectValue;
}
function text(value: unknown, path: string, fallback = ""): string {
  if (value === undefined) return fallback;
  if (typeof value !== "string") throw new Error(uiMessage("ui-final-babf115f1ce6"));
  return value;
}
function number(value: unknown, path: string, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(uiMessage("ui-final-6d7a49caa505"));
  return value;
}
function unsigned(value: unknown, path: string, fallback: number): number {
  const parsed = number(value, path, fallback);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 4294967295) throw new Error(uiMessage("ui-final-31ad9934fc5f"));
  return parsed;
}
/** A definition file holds the version as a number for as long as a number is exact, and as text beyond that. */
function version(value: unknown, path: string): Int64 {
  if (typeof value === "string" && /^(0|[1-9][0-9]*)$/.test(value)) return value;
  const parsed = number(value, path, 0);
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new Error(uiMessage("ui-final-6d7a49caa505"));
  return String(parsed);
}
function boolean(value: unknown, path: string, fallback = false): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") throw new Error(uiMessage("ui-final-9b82c4bfc53b"));
  return value;
}
function list<T>(value: unknown, path: string, decode: (value: unknown, path: string) => T): T[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(uiMessage("ui-final-a651d8a744f5"));
  return value.map((item, index) => decode(item, `${path}[${index}]`));
}
function enumeration<T extends number>(value: unknown, values: Record<string, T>, path: string, fallback: T): T {
  if (value === undefined) return fallback;
  const parsed = Object.entries(values).find(([name, code]) => name === value || code === value)?.[1];
  if (parsed === undefined) throw new Error(uiMessage("ui-final-b7246dc7b430"));
  return parsed;
}
function optionalNumber(value: unknown, path: string): number | null {
  return value == null ? null : number(value, path, 0);
}
function variant(value: unknown, path: string, names: string[]): [string, unknown] {
  const entries = Object.entries(object(value, path));
  if (entries.length !== 1 || !names.includes(entries[0][0])) throw new Error(uiMessage("ui-final-a03051a563d8"));
  return entries[0];
}
function scalar(value: unknown, path: string): Scalar {
  const [kind, raw] = variant(object(value, path, ["value"]).value, `${path}.value`, ["NullValue", "Text", "Integer", "Decimal", "Date", "Timestamp", "Boolean"]);
  if (kind === "NullValue") { if (raw !== 0) throw new Error(uiMessage("ui-final-0d1304eaff39")); return { value: { NullValue: 0 } }; }
  if (kind === "Boolean") return { value: { Boolean: boolean(raw, path) } };
  if (typeof raw !== "string") throw new Error(uiMessage("ui-final-bba235071952"));
  return { value: { [kind]: raw } } as Scalar;
}
function parameter(value: unknown, path: string): Parameter {
  const p = object(value, path, ["key", "label", "data_type", "control", "required", "multiple", "default_kind", "default_values", "choices", "lookup"]);
  const data_type = enumeration(p.data_type, DataType, `${path}.data_type`, DataType.Text);
  const defaultControl = { [DataType.Text]: FilterControl.Text, [DataType.Integer]: FilterControl.Number, [DataType.Decimal]: FilterControl.Number,
    [DataType.Date]: FilterControl.Date, [DataType.Timestamp]: FilterControl.Timestamp, [DataType.Boolean]: FilterControl.Checkbox }[data_type];
  const control = enumeration(p.control, FilterControl, `${path}.control`, defaultControl);
  const key = text(p.key, `${path}.key`);
  const lookup = p.lookup == null ? null : object(p.lookup, `${path}.lookup`, ["dataset_id", "value_field", "label_field"]);
  return { key, label: text(p.label, `${path}.label`, key), data_type, control, required: boolean(p.required, `${path}.required`),
    multiple: boolean(p.multiple, `${path}.multiple`, control === FilterControl.Multiselect),
    default_kind: enumeration(p.default_kind, DefaultKind, `${path}.default_kind`, DefaultKind.Literal),
    default_values: list(p.default_values, `${path}.default_values`, scalar),
    choices: list(p.choices, `${path}.choices`, (value, path) => { const c = object(value, path, ["label", "value"]); return { label: text(c.label, `${path}.label`), value: scalar(c.value, `${path}.value`) }; }),
    lookup: lookup ? { dataset_id: text(lookup.dataset_id, `${path}.lookup.dataset_id`), value_field: text(lookup.value_field, `${path}.lookup.value_field`), label_field: text(lookup.label_field, `${path}.lookup.label_field`) } : null };
}
function dataset(value: unknown, path: string): DatasetDefinition {
  const d = object(value, path, ["title", "description", "sql", "max_rows", "parameters", "columns", "view_date"]);
  const viewDate = d.view_date == null ? null : object(d.view_date, `${path}.view_date`, ["table_name", "column_name"]);
  return { title: text(d.title, `${path}.title`), description: text(d.description, `${path}.description`), sql: text(d.sql, `${path}.sql`),
    ...(d.view_date !== undefined ? { view_date: viewDate ? { table_name: text(viewDate.table_name, `${path}.view_date.table_name`), column_name: text(viewDate.column_name, `${path}.view_date.column_name`) } : null } : {}),
    max_rows: unsigned(d.max_rows, `${path}.max_rows`, 1000), parameters: list(d.parameters, `${path}.parameters`, parameter),
    columns: list(d.columns, `${path}.columns`, (value, path) => { const c = object(value, path, ["key", "label", "data_type", "number_format", "currency", "currency_field", "fraction_digits"]); const key = text(c.key, `${path}.key`); return {
      key, label: text(c.label, `${path}.label`, key), data_type: enumeration(c.data_type, DataType, `${path}.data_type`, DataType.Text),
      number_format: enumeration(c.number_format, NumberFormat, `${path}.number_format`, NumberFormat.Number), currency: text(c.currency, `${path}.currency`),
      currency_field: text(c.currency_field, `${path}.currency_field`), fraction_digits: c.fraction_digits == null ? null : unsigned(c.fraction_digits, `${path}.fraction_digits`, 0) };
    }) };
}
export function parsePanels(value: unknown): Panel[] {
  let index = 0;
  return list(value, "charts", (value, path) => {
    const p = object(value, path, ["id", "title", "description", "dataset_id", "kind", "x_field", "y_fields", "series_field", "size_field", "table_fields", "orientation", "stacked", "show_legend", "show_labels", "width", "height", "colors", "sort_order", "sort_field", "null_policy", "axis_min", "axis_max", "actions"]);
    const panel = newPanel(text(p.dataset_id, `${path}.dataset_id`), text(p.title, `${path}.title`));
    panel.id = text(p.id, `${path}.id`, `chart_${++index}`);
    for (const field of ["description", "x_field", "series_field", "size_field", "sort_field"] as const) panel[field] = text(p[field], `${path}.${field}`);
    for (const field of ["y_fields", "table_fields", "colors"] as const) panel[field] = list(p[field], `${path}.${field}`, text);
    for (const field of ["stacked", "show_legend", "show_labels"] as const) panel[field] = boolean(p[field], `${path}.${field}`, panel[field]);
    for (const field of ["width", "height"] as const) panel[field] = unsigned(p[field], `${path}.${field}`, panel[field]);
    for (const field of ["axis_min", "axis_max"] as const) panel[field] = optionalNumber(p[field], `${path}.${field}`);
    panel.kind = enumeration(p.kind, PanelKind, `${path}.kind`, PanelKind.Table);
    panel.orientation = enumeration(p.orientation, Orientation, `${path}.orientation`, Orientation.Vertical);
    panel.sort_order = enumeration(p.sort_order, SortOrder, `${path}.sort_order`, SortOrder.Source);
    panel.null_policy = enumeration(p.null_policy, NullPolicy, `${path}.null_policy`, NullPolicy.Gap);
    panel.actions = list(p.actions, `${path}.actions`, (value, path) => {
      const a = object(value, path, ["label", "target"]); const [kind, raw] = variant(a.target, `${path}.target`, ["Record", "Filter", "Dashboard"]); const target = object(raw, `${path}.target.${kind}`, kind === "Record" ? ["table_name", "id_field"] : kind === "Filter" ? ["bindings"] : ["dashboard_id", "bindings"]);
      const label = text(a.label, `${path}.label`);
      if (kind === "Record") return { label, target: { Record: { table_name: text(target.table_name, `${path}.table_name`), id_field: text(target.id_field, `${path}.id_field`) } } };
      const bindings = list(target.bindings, `${path}.bindings`, (value, path) => { const b = object(value, path, ["filter_key", "column_key"]); return { filter_key: text(b.filter_key, `${path}.filter_key`), column_key: text(b.column_key, `${path}.column_key`) }; });
      return kind === "Filter" ? { label, target: { Filter: { bindings } } } : { label, target: { Dashboard: { dashboard_id: text(target.dashboard_id, `${path}.dashboard_id`), bindings } } };
    });
    return panel;
  });
}
export function parseDefinition(source: string): Definition {
  if (new TextEncoder().encode(source).length > 1024 * 1024) throw new Error("Report definition exceeds 1 MiB");
  const root = object(JSON.parse(source), "report", ["schema_version", "content"]);
  if (root.schema_version !== 1) throw new Error(uiMessage("ui-final-e19606b40c92"));
  const [kind, value] = variant(root.content, "content", ["Dataset", "Dashboard"]);
  if (kind === "Dataset") return { schema_version: 1, content: { Dataset: dataset(value, "SQL") } };
  const d = object(value, "report", ["title", "description", "queries", "panels", "refresh_seconds", "period", "dataset_versions", "filters"]);
  const dashboard: DashboardDefinition = { title: text(d.title, "title"), description: text(d.description, "description"),
    queries: list(d.queries, "queries", (value, path) => { const q = object(value, path, ["key", "definition"]); return { key: text(q.key, `${path}.key`), definition: dataset(q.definition, `${path}.definition`) }; }),
    panels: parsePanels(d.panels), refresh_seconds: unsigned(d.refresh_seconds, "refresh_seconds", 0), period: null,
    dataset_versions: list(d.dataset_versions, "dataset_versions", (value, path) => { const v = object(value, path, ["dataset_id", "version"]); return { dataset_id: text(v.dataset_id, `${path}.dataset_id`), version: version(v.version, `${path}.version`) }; }),
    filters: list(d.filters, "filters", (value, path) => { const f = object(value, path, ["parameter", "primary", "targets"]); return { parameter: parameter(f.parameter, `${path}.parameter`), primary: boolean(f.primary, `${path}.primary`),
      targets: list(f.targets, `${path}.targets`, (value, path) => { const target = object(value, path, ["dataset_id", "parameter_key"]); return { dataset_id: text(target.dataset_id, `${path}.dataset_id`), parameter_key: text(target.parameter_key, `${path}.parameter_key`) }; }) }; }),
  };
  if (d.period != null) {
    const p = object(d.period, "period", ["date_basis", "selection"]); const [kind, raw] = variant(p.selection, "period.selection", ["DateRange", "AccountingPeriodFilter", "AsOfFilter"]);
    const date_basis = text(p.date_basis, "period.date_basis");
    if (kind === "DateRange") { const r = object(raw, "period.selection.DateRange", ["start_filter", "end_filter", "end_boundary"]); dashboard.period = { date_basis, selection: { DateRange: {
      start_filter: text(r.start_filter, "period.start_filter"), end_filter: text(r.end_filter, "period.end_filter"), end_boundary: enumeration(r.end_boundary, PeriodBoundary, "period.end_boundary", PeriodBoundary.Inclusive) } } }; }
    else dashboard.period = { date_basis, selection: kind === "AsOfFilter" ? { AsOfFilter: text(raw, "period.selection") } : { AccountingPeriodFilter: text(raw, "period.selection") } };
  }
  return { schema_version: 1, content: { Dashboard: dashboard } };
}

// Export symbolic enum names while preserving exact decimal/integer strings and SQL verbatim.
export function definitionText(value: unknown): string {
  const enums: Record<string, Record<string, number>> = { data_type: DataType, control: FilterControl, default_kind: DefaultKind, number_format: NumberFormat,
    kind: PanelKind, orientation: Orientation, sort_order: SortOrder, null_policy: NullPolicy, end_boundary: PeriodBoundary };
  const name = (value: unknown, values: Record<string, number>) => Object.entries(values).find(([, code]) => code === value)?.[0] ?? value;
  return JSON.stringify(value, (key, value) => Object.hasOwn(enums, key) ? name(value, enums[key])
    : key === "version" && Number.isSafeInteger(Number(value)) ? Number(value) : value, 2);
}
export function newReport(title: string): Definition {
  const definition = newDataset("query_1");
  if (!("Dataset" in definition.content)) throw new Error("Expected dataset");
  return { schema_version: 1, content: { Dashboard: { title, description: "", queries: [{ key: "query_1", definition: definition.content.Dataset }],
    panels: [{ ...newPanel("query_1", title), id: "chart_1", width: 12 }], filters: [], refresh_seconds: 0, dataset_versions: [], period: null } } };
}
export function completeDefinition(definition: Definition, snapshots: DatasetSnapshot[], strict = true): Definition {
  const copy = structuredClone(definition);
  if (!("Dashboard" in copy.content)) return copy;
  const d = copy.content.Dashboard;
  d.queries ??= [];
  const ids = new Set([...d.panels.map((p) => p.dataset_id), ...d.filters.flatMap((f) => [...f.targets.map((t) => t.dataset_id), ...(f.parameter.lookup ? [f.parameter.lookup.dataset_id] : [])])]);
  for (const id of ids) {
    if (d.queries.some((q) => q.key === id)) continue;
    const snapshot = snapshots.find((s) => s.dataset_id === id);
    if (!snapshot) { if (strict) throw new Error(uiMessage("ui-final-ef10d9fd0f56")); continue; }
    d.queries.push({ key: id, definition: structuredClone(snapshot.definition) });
  }
  d.dataset_versions = d.dataset_versions.filter((reference) => !d.queries.some((q) => q.key === reference.dataset_id));
  return copy;
}
export function renameQuery(dashboard: DashboardDefinition, from: string, to: string): DashboardDefinition {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(to) || dashboard.queries.some((q) => q.key === to && q.key !== from)) throw new Error("Choose a unique query key using letters, numbers and underscores");
  return { ...dashboard, queries: dashboard.queries.map((q) => q.key === from ? { ...q, key: to } : q),
    panels: dashboard.panels.map((p) => p.dataset_id === from ? { ...p, dataset_id: to } : p),
    filters: dashboard.filters.map((f) => ({ ...f, targets: f.targets.map((t) => t.dataset_id === from ? { ...t, dataset_id: to } : t),
      parameter: { ...f.parameter, lookup: f.parameter.lookup?.dataset_id === from ? { ...f.parameter.lookup, dataset_id: to } : f.parameter.lookup } })) };
}
export function queryUsed(d: DashboardDefinition, key: string): boolean {
  return d.panels.some((p) => p.dataset_id === key) || d.filters.some((f) => f.parameter.lookup?.dataset_id === key || f.targets.some((t) => t.dataset_id === key));
}
export function querySnapshots(queries: ReportQuery[]): DatasetSnapshot[] {
  return queries.map((q) => ({ dataset_id: q.key, version: "0", definition: q.definition }));
}


export function temporaryAsset(profile: string, definition: Definition): import("./contracts.ts").Asset {
  definition = structuredClone(definition);
  const content = "Dashboard" in definition.content ? definition.content.Dashboard : definition.content.Dataset;
  return { profile_name: profile, version: "0", definition,
    datasets: "Dashboard" in definition.content ? querySnapshots(definition.content.Dashboard.queries) : [],
    summary: { id: "", title: content.title, description: content.description,
      kind: "Dashboard" in definition.content ? 2 : 1, draft_revision: "0", published_version: "0",
      retired: false, updated_at: "", can_edit: true } };
}
