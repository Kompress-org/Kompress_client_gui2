// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_table_definition from "../proto/table_definition.ts";

export type AnalyticsCatalogColumn = {
  name: string;
  field_type: string;
  is_system: boolean;
  rounding: proto_table_definition.MoneyRounding;
  currency: string | null;
};

export type AnalyticsResultColumn = {
  name: string;
  data_type: string;
  currency: string | null;
};

export type AnalyticsTable = {
  table_definition_id: Int64;
  name: string;
  columns: AnalyticsCatalogColumn[];
  links: AnalyticsTableLink[];
  excluded_money_columns: string[];
};

export type AnalyticsTableLink = {
  source_column: string;
  linked_table: string;
  required: boolean;
};

export type DeleteReportAssetRequestInput = {
  asset?: ReportAssetRef | null;
  expected_revision: Int64;
};

export type DeleteReportPersonalViewRequestInput = {
  asset?: ReportAssetRef | null;
  view_id: string;
  expected_revision: Int64;
};

export type ExecuteReportDatasetRequestInput = {
  asset?: ReportAssetRef | null;
  dataset_id: string;
  filters: ReportParameterBindingInput[];
  purpose: ReportExecutionPurpose;
  panel_id: string;
  action_index: number;
  view_period?: ReportViewPeriod | null;
  source?: ExecuteReportDatasetRequestSourceInput | null;
};

export type ExecuteReportDatasetRequestSourceInput = { DraftRevision: Int64 } | { PublishedVersion: Int64 } | { InlineDefinition: ReportDefinitionInput };

export type GetAnalyticsCatalogResponse = {
  profile_name: string;
  tables: AnalyticsTable[];
};

export type GetReportAssetRequestInput = {
  asset?: ReportAssetRef | null;
  mode: ReportReadMode;
  version: Int64;
};

export type GetReportPersonalViewsResponse = {
  views: ReportPersonalView[];
};

export type ListReportAssetsRequest = {
  profile_name: string;
  include_retired: boolean;
};

export type ListReportAssetsResponse = {
  assets: ReportAssetSummary[];
  can_manage: boolean;
};

export type ListReportVersionsResponse = {
  versions: ReportVersionSummary[];
};

export type PublishReportRequestInput = {
  asset?: ReportAssetRef | null;
  expected_revision: Int64;
};

export type ReportActionBinding = {
  filter_key: string;
  column_key: string;
};

export type ReportAsset = {
  summary: ReportAssetSummary | null;
  definition: ReportDefinition | null;
  datasets: ReportDatasetSnapshot[];
  profile_name: string;
  version: Int64;
};

export const ReportAssetKind = { Unspecified: 0, Dataset: 1, Dashboard: 2 } as const;
export type ReportAssetKind = (typeof ReportAssetKind)[keyof typeof ReportAssetKind];

export type ReportAssetRef = {
  profile_name: string;
  asset_id: string;
};

export type ReportAssetSummary = {
  id: string;
  title: string;
  description: string;
  kind: ReportAssetKind;
  draft_revision: Int64;
  published_version: Int64;
  retired: boolean;
  updated_at: string;
  can_edit: boolean;
};

export type ReportDashboardAction = {
  dashboard_id: string;
  bindings: ReportActionBinding[];
};

export type ReportDashboardDefinition = {
  title: string;
  description: string;
  filters: ReportDashboardFilter[];
  panels: ReportPanel[];
  refresh_seconds: number;
  dataset_versions: ReportDatasetVersionRef[];
  period: ReportPeriod | null;
  queries: ReportQuery[];
};

export type ReportDashboardDefinitionInput = {
  title: string;
  description: string;
  filters: ReportDashboardFilterInput[];
  panels: ReportPanelInput[];
  refresh_seconds: number;
  dataset_versions: ReportDatasetVersionRef[];
  period?: ReportPeriodInput | null;
  queries?: ReportQueryInput[];
};

export type ReportDashboardDefinitionRounded = {
  title: string;
  description: string;
  filters: ReportDashboardFilter[];
  panels: ReportPanel[];
  refresh_seconds: number;
  dataset_versions: ReportDatasetVersionRefRounded[];
  period: ReportPeriod | null;
  queries: ReportQuery[];
};

export type ReportDashboardFilter = {
  parameter: ReportParameter | null;
  targets: ReportFilterTarget[];
  primary: boolean;
};

export type ReportDashboardFilterInput = {
  parameter?: ReportParameterInput | null;
  targets: ReportFilterTarget[];
  primary?: boolean;
};

export const ReportDataType = { Unspecified: 0, Text: 1, Integer: 2, Decimal: 3, Date: 4, Timestamp: 5, Boolean: 6 } as const;
export type ReportDataType = (typeof ReportDataType)[keyof typeof ReportDataType];

export type ReportDatasetColumn = {
  key: string;
  label: string;
  data_type: ReportDataType;
  number_format: ReportNumberFormat;
  currency: string;
  currency_field: string;
  fraction_digits: number | null;
};

export type ReportDatasetColumnInput = {
  key: string;
  label: string;
  data_type: ReportDataType;
  number_format: ReportNumberFormat;
  currency: string;
  currency_field: string;
  fraction_digits?: number | null;
};

export type ReportDatasetDefinition = {
  title: string;
  description: string;
  sql: string;
  parameters: ReportParameter[];
  columns: ReportDatasetColumn[];
  max_rows: number;
  view_date: ReportViewDate | null;
};

export type ReportDatasetDefinitionInput = {
  title: string;
  description: string;
  sql: string;
  parameters: ReportParameterInput[];
  columns: ReportDatasetColumnInput[];
  max_rows: number;
  view_date?: ReportViewDate | null;
};

export type ReportDatasetSnapshot = {
  dataset_id: string;
  version: Int64;
  definition: ReportDatasetDefinition | null;
};

export type ReportDatasetVersionRef = {
  dataset_id: string;
  version: Int64;
};

export type ReportDatasetVersionRefRounded = {
  dataset_id: string;
  version: number;
};

export type ReportDateRange = {
  start_filter: string;
  end_filter: string;
  end_boundary: ReportPeriodBoundary;
};

export const ReportDefaultKind = { Unspecified: 0, Literal: 1, Today: 2, MonthStart: 3, YearStart: 4 } as const;
export type ReportDefaultKind = (typeof ReportDefaultKind)[keyof typeof ReportDefaultKind];

export type ReportDefinition = {
  schema_version: number;
  content: ReportDefinitionContent | null;
};

export type ReportDefinitionContent = { Dataset: ReportDatasetDefinition } | { Dashboard: ReportDashboardDefinition };

export type ReportDefinitionContentInput = { Dataset: ReportDatasetDefinitionInput } | { Dashboard: ReportDashboardDefinitionInput };

export type ReportDefinitionContentRounded = { Dataset: ReportDatasetDefinition } | { Dashboard: ReportDashboardDefinitionRounded };

export type ReportDefinitionInput = {
  schema_version: number;
  content?: ReportDefinitionContentInput | null;
};

export type ReportDefinitionRounded = {
  schema_version: number;
  content: ReportDefinitionContentRounded | null;
};

export const ReportExecutionPurpose = { Unspecified: 0, View: 1, Preview: 2, Export: 3, Drill: 4 } as const;
export type ReportExecutionPurpose = (typeof ReportExecutionPurpose)[keyof typeof ReportExecutionPurpose];

export type ReportFilterAction = {
  bindings: ReportActionBinding[];
};

export const ReportFilterControl = { Unspecified: 0, Text: 1, Number: 2, Date: 3, Timestamp: 4, Select: 5, Multiselect: 6, Checkbox: 7 } as const;
export type ReportFilterControl = (typeof ReportFilterControl)[keyof typeof ReportFilterControl];

export type ReportFilterTarget = {
  dataset_id: string;
  parameter_key: string;
};

export type ReportMutationResult = {
  success: boolean;
};

export const ReportNullPolicy = { Unspecified: 0, Gap: 1, Zero: 2 } as const;
export type ReportNullPolicy = (typeof ReportNullPolicy)[keyof typeof ReportNullPolicy];

export const ReportNumberFormat = { Unspecified: 0, Number: 1, Currency: 2, Percent: 3, Compact: 4 } as const;
export type ReportNumberFormat = (typeof ReportNumberFormat)[keyof typeof ReportNumberFormat];

export const ReportOrientation = { Unspecified: 0, Vertical: 1, Horizontal: 2 } as const;
export type ReportOrientation = (typeof ReportOrientation)[keyof typeof ReportOrientation];

export type ReportPanel = {
  id: string;
  title: string;
  description: string;
  dataset_id: string;
  kind: ReportPanelKind;
  x_field: string;
  y_fields: string[];
  series_field: string;
  size_field: string;
  table_fields: string[];
  orientation: ReportOrientation;
  stacked: boolean;
  show_legend: boolean;
  show_labels: boolean;
  width: number;
  height: number;
  colors: string[];
  sort_order: ReportSortOrder;
  sort_field: string;
  null_policy: ReportNullPolicy;
  axis_min: number | null;
  axis_max: number | null;
  actions: ReportPanelAction[];
};

export type ReportPanelAction = {
  label: string;
  target: ReportPanelActionTarget | null;
};

export type ReportPanelActionInput = {
  label: string;
  target?: ReportPanelActionTarget | null;
};

export type ReportPanelActionTarget = { Filter: ReportFilterAction } | { Record: ReportRecordAction } | { Dashboard: ReportDashboardAction };

export type ReportPanelInput = {
  id: string;
  title: string;
  description: string;
  dataset_id: string;
  kind: ReportPanelKind;
  x_field: string;
  y_fields: string[];
  series_field: string;
  size_field: string;
  table_fields: string[];
  orientation: ReportOrientation;
  stacked: boolean;
  show_legend: boolean;
  show_labels: boolean;
  width: number;
  height: number;
  colors: string[];
  sort_order: ReportSortOrder;
  sort_field: string;
  null_policy: ReportNullPolicy;
  axis_min?: number | null;
  axis_max?: number | null;
  actions: ReportPanelActionInput[];
};

export const ReportPanelKind = { Unspecified: 0, Bar: 1, Line: 2, Area: 3, Pie: 4, Donut: 5, Scatter: 6, Heatmap: 7, Treemap: 8, Funnel: 9, Gauge: 10, Waterfall: 11, Table: 12, Kpi: 13 } as const;
export type ReportPanelKind = (typeof ReportPanelKind)[keyof typeof ReportPanelKind];

export type ReportPanelPreference = {
  panel_id: string;
  width: number;
  height: number;
  hidden: boolean;
};

export type ReportParameter = {
  key: string;
  label: string;
  data_type: ReportDataType;
  control: ReportFilterControl;
  required: boolean;
  multiple: boolean;
  default_values: ReportScalar[];
  default_kind: ReportDefaultKind;
  choices: ReportParameterChoice[];
  lookup: ReportParameterLookup | null;
};

export type ReportParameterBinding = {
  key: string;
  values: ReportScalar[];
};

export type ReportParameterBindingInput = {
  key: string;
  values: ReportScalarInput[];
};

export type ReportParameterChoice = {
  label: string;
  value: ReportScalar | null;
};

export type ReportParameterChoiceInput = {
  label: string;
  value?: ReportScalarInput | null;
};

export type ReportParameterInput = {
  key: string;
  label: string;
  data_type: ReportDataType;
  control: ReportFilterControl;
  required: boolean;
  multiple: boolean;
  default_values: ReportScalarInput[];
  default_kind: ReportDefaultKind;
  choices: ReportParameterChoiceInput[];
  lookup?: ReportParameterLookup | null;
};

export type ReportParameterLookup = {
  dataset_id: string;
  value_field: string;
  label_field: string;
};

export type ReportPeriod = {
  date_basis: string;
  selection: ReportPeriodSelection | null;
};

export const ReportPeriodBoundary = { Unspecified: 0, Inclusive: 1, Exclusive: 2 } as const;
export type ReportPeriodBoundary = (typeof ReportPeriodBoundary)[keyof typeof ReportPeriodBoundary];

export type ReportPeriodInput = {
  date_basis: string;
  selection?: ReportPeriodSelection | null;
};

export type ReportPeriodSelection = { DateRange: ReportDateRange } | { AccountingPeriodFilter: string } | { AsOfFilter: string };

export type ReportPersonalView = {
  id: string;
  title: string;
  report_version: Int64;
  filters: ReportParameterBinding[];
  panels: ReportPanelPreference[];
  revision: Int64;
};

export type ReportPersonalViewInput = {
  id: string;
  title: string;
  report_version: Int64;
  filters: ReportParameterBindingInput[];
  panels: ReportPanelPreference[];
  revision: Int64;
};

export type ReportQuery = {
  key: string;
  definition: ReportDatasetDefinition | null;
};

export type ReportQueryInput = {
  key: string;
  definition?: ReportDatasetDefinitionInput | null;
};

export const ReportReadMode = { Unspecified: 0, Published: 1, Draft: 2, Version: 3 } as const;
export type ReportReadMode = (typeof ReportReadMode)[keyof typeof ReportReadMode];

export type ReportRecordAction = {
  table_name: string;
  id_field: string;
};

export type ReportScalar = {
  value: ReportScalarValue | null;
};

export type ReportScalarInput = {
  value?: ReportScalarValue | null;
};

export type ReportScalarValue = { NullValue: number } | { Text: string } | { Integer: string } | { Decimal: string } | { Date: string } | { Timestamp: string } | { Boolean: boolean };

export const ReportSortOrder = { Unspecified: 0, Source: 1, Ascending: 2, Descending: 3 } as const;
export type ReportSortOrder = (typeof ReportSortOrder)[keyof typeof ReportSortOrder];

export type ReportVersionSummary = {
  version: Int64;
  title: string;
  created_at: string;
  created_by: string;
};

export type ReportViewDate = {
  table_name: string;
  column_name: string;
};

export type ReportViewPeriod = {
  start: string;
  end: string;
};

export type RestoreReportDraftRequestInput = {
  asset?: ReportAssetRef | null;
  expected_revision: Int64;
  version: Int64;
};

export type SaveReportDraftRequestInput = {
  asset?: ReportAssetRef | null;
  expected_revision: Int64;
  definition?: ReportDefinitionInput | null;
};

export type SaveReportPersonalViewRequestInput = {
  asset?: ReportAssetRef | null;
  view?: ReportPersonalViewInput | null;
};

export type SetReportRetiredRequestInput = {
  asset?: ReportAssetRef | null;
  expected_revision: Int64;
  retired: boolean;
};

export type ValidateReportRequestInput = {
  asset?: ReportAssetRef | null;
  expected_revision: Int64;
};
