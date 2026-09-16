import { DataType, DefaultKind, FilterControl, NullPolicy, NumberFormat, Orientation, PanelKind, SortOrder, type DatasetColumn, type Definition, type Panel, type Parameter, type Scalar } from "./contracts.ts";

export function scalarDraft(type: DataType, value: string): Scalar {
  switch (type) {
    case DataType.Text: return { value: { Text: value } };
    case DataType.Integer: return { value: { Integer: value } };
    case DataType.Decimal: return { value: { Decimal: value } };
    case DataType.Date: return { value: { Date: value } };
    case DataType.Timestamp: return { value: { Timestamp: value } };
    case DataType.Boolean: return { value: { Boolean: value === "true" } };
  }
}
export function newParameter(key: string): Parameter {
  return { key, label: key, data_type: DataType.Text, control: FilterControl.Text, required: false, multiple: false,
    default_values: [], default_kind: DefaultKind.Literal, choices: [], lookup: null };
}
export function newColumn(key: string): DatasetColumn {
  return { key, label: key, data_type: DataType.Text, number_format: NumberFormat.Number, currency: "", currency_field: "", fraction_digits: null };
}
export function newPanel(datasetId: string, title: string): Panel {
  return { id: crypto.randomUUID(), title, description: "", dataset_id: datasetId, kind: PanelKind.Table,
    x_field: "", y_fields: [], series_field: "", size_field: "", table_fields: [], orientation: Orientation.Vertical,
    stacked: false, show_legend: true, show_labels: false, width: 6, height: 360, colors: [],
    sort_order: SortOrder.Source, sort_field: "", null_policy: NullPolicy.Gap, axis_min: null, axis_max: null, actions: [] };
}
export function newDataset(title: string): Definition {
  return { schema_version: 1, content: { Dataset: { title, description: "", sql: "SELECT CAST(0 AS DECIMAL(28, 2)) AS value", parameters: [],
    columns: [{ ...newColumn("value"), data_type: DataType.Decimal }], max_rows: 1000 } } };
}
export function newDashboard(title: string, datasetId: string): Definition {
  return { schema_version: 1, content: { Dashboard: { title, description: "", filters: [], panels: [newPanel(datasetId, title)], queries: [], grants: [], refresh_seconds: 0, dataset_versions: [], period: null } } };
}
export function replaceAt<T>(items: T[], index: number, value: T): T[] {
  return items.map((item, current) => current === index ? value : item);
}

export function nextKey(prefix: string, used: string[]): string {
  const keys = new Set(used);
  let index = 1;
  while (keys.has(`${prefix}_${index}`)) index++;
  return `${prefix}_${index}`;
}
