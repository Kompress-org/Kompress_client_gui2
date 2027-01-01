import type { Int64 } from "../../shared/utils/int64.ts";

// Numeric discriminants and oneof keys follow common/proto/analytics.proto and its Rust serde bindings.
export const AssetKind = { Dataset: 1, Dashboard: 2 } as const;
export type AssetKind = typeof AssetKind[keyof typeof AssetKind];
export const ReadMode = { Published: 1, Draft: 2, Version: 3 } as const;
export type ReadMode = typeof ReadMode[keyof typeof ReadMode];
export const DataType = { Text: 1, Integer: 2, Decimal: 3, Date: 4, Timestamp: 5, Boolean: 6 } as const;
export type DataType = typeof DataType[keyof typeof DataType];
export const FilterControl = { Text: 1, Number: 2, Date: 3, Timestamp: 4, Select: 5, Multiselect: 6, Checkbox: 7 } as const;
export type FilterControl = typeof FilterControl[keyof typeof FilterControl];
export const DefaultKind = { Literal: 1, Today: 2, MonthStart: 3, YearStart: 4 } as const;
export type DefaultKind = typeof DefaultKind[keyof typeof DefaultKind];
export const NumberFormat = { Number: 1, Currency: 2, Percent: 3, Compact: 4 } as const;
export type NumberFormat = typeof NumberFormat[keyof typeof NumberFormat];
export const PanelKind = { Bar: 1, Line: 2, Area: 3, Pie: 4, Donut: 5, Scatter: 6, Heatmap: 7, Treemap: 8, Funnel: 9, Gauge: 10, Waterfall: 11, Table: 12, Kpi: 13 } as const;
export type PanelKind = typeof PanelKind[keyof typeof PanelKind];
export const Orientation = { Vertical: 1, Horizontal: 2 } as const;
export type Orientation = typeof Orientation[keyof typeof Orientation];
export const SortOrder = { Source: 1, Ascending: 2, Descending: 3 } as const;
export type SortOrder = typeof SortOrder[keyof typeof SortOrder];
export const NullPolicy = { Gap: 1, Zero: 2 } as const;
export type NullPolicy = typeof NullPolicy[keyof typeof NullPolicy];
export const ExecutionPurpose = { View: 1, Preview: 2, Export: 3, Drill: 4 } as const;
export type ExecutionPurpose = typeof ExecutionPurpose[keyof typeof ExecutionPurpose];

export type Scalar = { value: { NullValue: 0 } | { Text: string } | { Integer: string } | { Decimal: string } | { Date: string } | { Timestamp: string } | { Boolean: boolean } };
export type ParameterChoice = { label: string; value: Scalar };
export type ParameterLookup = { dataset_id: string; value_field: string; label_field: string };
export type Parameter = {
  key: string;
  label: string;
  data_type: DataType;
  control: FilterControl;
  required: boolean;
  multiple: boolean;
  default_values: Scalar[];
  default_kind: DefaultKind;
  choices: ParameterChoice[];
  lookup: ParameterLookup | null;
};
export type ParameterBinding = { key: string; values: Scalar[] };
export type DatasetColumn = {
  key: string;
  label: string;
  data_type: DataType;
  number_format: NumberFormat;
  currency: string;
  currency_field: string;
  fraction_digits: number | null;
};
export type ReportViewDate = { table_name: string; column_name: string };
export type ViewPeriod = { start: string; end: string };
export type DatasetDefinition = {
  title: string;
  description: string;
  sql: string;
  parameters: Parameter[];
  columns: DatasetColumn[];
  max_rows: number;
  view_date?: ReportViewDate | null;
};
export type FilterTarget = { dataset_id: string; parameter_key: string };
export type DashboardFilter = { parameter: Parameter; targets: FilterTarget[]; primary: boolean };
export const PeriodBoundary = { Inclusive: 1, Exclusive: 2 } as const;
export type PeriodBoundary = typeof PeriodBoundary[keyof typeof PeriodBoundary];
export type DateRange = { start_filter: string; end_filter: string; end_boundary: PeriodBoundary };
export type ReportPeriod = { date_basis: string; selection: { DateRange: DateRange } | { AccountingPeriodFilter: string } | { AsOfFilter: string } };
export type ActionBinding = { filter_key: string; column_key: string };
export type PanelAction = {
  label: string;
  target: { Filter: { bindings: ActionBinding[] } }
    | { Record: { table_name: string; id_field: string } }
    | { Dashboard: { dashboard_id: string; bindings: ActionBinding[] } };
};
export type Panel = {
  id: string;
  title: string;
  description: string;
  dataset_id: string;
  kind: PanelKind;
  x_field: string;
  y_fields: string[];
  series_field: string;
  size_field: string;
  table_fields: string[];
  orientation: Orientation;
  stacked: boolean;
  show_legend: boolean;
  show_labels: boolean;
  width: number;
  height: number;
  colors: string[];
  sort_order: SortOrder;
  sort_field: string;
  null_policy: NullPolicy;
  axis_min: number | null;
  axis_max: number | null;
  actions: PanelAction[];
};
/** Version "0" selects the latest published dataset. */
export type DatasetVersionRef = { dataset_id: string; version: Int64 };
export type ReportQuery = { key: string; definition: DatasetDefinition };
export type DashboardDefinition = {
  queries: ReportQuery[];
  title: string;
  description: string;
  filters: DashboardFilter[];
  panels: Panel[];
  refresh_seconds: number;
  dataset_versions: DatasetVersionRef[];
  period: ReportPeriod | null;
};
export type Definition = { schema_version: 1; content: { Dataset: DatasetDefinition } | { Dashboard: DashboardDefinition } };
export type DatasetSnapshot = { dataset_id: string; version: Int64; definition: DatasetDefinition };
export type AssetRef = { profile_name: string; asset_id: string };
export type AssetSummary = {
  id: string;
  title: string;
  description: string;
  kind: AssetKind;
  draft_revision: Int64;
  /** "0" until the report is published. */
  published_version: Int64;
  /** Out of active use. Its published versions stay. */
  retired: boolean;
  updated_at: string;
  can_edit: boolean;
};
export type Asset = { summary: AssetSummary; definition: Definition; datasets: DatasetSnapshot[]; profile_name: string; version: Int64 };
export type VersionSummary = { version: Int64; title: string; created_at: string; created_by: string };
export type PanelPreference = { panel_id: string; width: number; height: number; hidden: boolean };
export type PersonalView = { id: string; title: string; report_version: Int64; filters: ParameterBinding[]; panels: PanelPreference[]; revision: Int64 };
/** What is executed. The server refuses a draft or a published version that is another one by now. */
export type ExecutionSource = { DraftRevision: Int64 } | { PublishedVersion: Int64 } | { InlineDefinition: Definition };
export type ExecuteRequest = { asset: AssetRef; source: ExecutionSource; dataset_id: string; filters: ParameterBinding[]; purpose: ExecutionPurpose; panel_id: string; action_index: number; view_period?: ViewPeriod | null };

export function isPublished(asset: Pick<AssetSummary, "published_version">): boolean {
  return asset.published_version !== "0";
}

/** A preview runs what is on screen, which nobody saved yet. Everything else runs the published version that is shown. */
export function executionSource(asset: Pick<Asset, "definition" | "version">, preview: boolean): ExecutionSource {
  return preview ? { InlineDefinition: asset.definition } : { PublishedVersion: asset.version };
}

export type Cell = { kind: "null" }
  | { kind: "text" | "integer" | "unsigned" | "bytes"; value: string }
  | { kind: "boolean"; value: boolean }
  | { kind: "money"; value: { amount: string; currency: string } };
export type ResultColumn = { name: string; data_type: string; currency: string | null };
export type QueryResult = { columns: ResultColumn[]; rows: Cell[][]; row_count: number; elapsed_ms: number; truncated: boolean };

export function cellText(cell: Cell): string {
  if (cell.kind === "money") return `${cell.value.amount} ${cell.value.currency}`;
  return cell.kind === "null" ? "—" : String(cell.value);
}
