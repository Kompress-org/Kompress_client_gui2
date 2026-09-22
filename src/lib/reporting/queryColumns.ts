import { DataType, NumberFormat, type Asset, type Definition, type DatasetColumn, type DatasetDefinition, type ResultColumn } from "./contracts.ts";
import { newColumn } from "./designer.ts";

export function queryKey(dataset: DatasetDefinition): string {
  return JSON.stringify([dataset.sql, dataset.max_rows, dataset.parameters, dataset.view_date ?? null]);
}

export function tableQuery(name: string): string {
  return `SELECT * FROM "${name.replace(/"/g, '""')}"`;
}

export function restylePreview(asset: Asset, definition: Definition): Asset | null {
  const identity = (value: Definition) => {
    const dataset = (data: DatasetDefinition) => [queryKey(data), data.columns.map((column) => [column.key, column.data_type])];
    if ("Dataset" in value.content) return ["Dataset", dataset(value.content.Dataset)];
    const dashboard = value.content.Dashboard;
    return ["Dashboard", dashboard.queries.map((query) => [query.key, dataset(query.definition)]), dashboard.dataset_versions,
      dashboard.filters, dashboard.period, dashboard.panels.map((panel) => [panel.id, panel.dataset_id, panel.actions])];
  };
  if (JSON.stringify(identity(asset.definition)) !== JSON.stringify(identity(definition))) return null;
  const dashboard = "Dashboard" in definition.content ? definition.content.Dashboard : null;
  return { ...asset, definition, datasets: asset.datasets.map((snapshot) => ({ ...snapshot,
    definition: dashboard?.queries.find((query) => query.key === snapshot.dataset_id)?.definition ?? snapshot.definition,
  })) };
}

export function inferColumns(result: ResultColumn[], previous: DatasetColumn[]): DatasetColumn[] {
  const names = new Set<string>();
  return result.map(({ name, data_type }) => {
    if (names.has(name)) throw new Error(`Column '${name}' appears twice. Give each SQL column a unique alias.`);
    names.add(name);
    let type: DataType;
    if (/^(?:Utf8|LargeUtf8|Utf8View)$/.test(data_type)) type = DataType.Text;
    else if (/^(?:U?Int)(?:8|16|32|64)$/.test(data_type)) type = DataType.Integer;
    else if (/^Decimal(?:128|256)\(/.test(data_type)) type = DataType.Decimal;
    else if (/^Date(?:32|64)$/.test(data_type)) type = DataType.Date;
    else if (/^Timestamp\(/.test(data_type)) type = DataType.Timestamp;
    else if (data_type === "Boolean") type = DataType.Boolean;
    else throw new Error(`Column '${name}' uses ${data_type}. Cast it in SQL to a supported report type, such as DECIMAL(28, 2) for numbers or TEXT for text.`);
    const existing = previous.find((column) => column.key === name);
    const compatible = existing?.data_type === type || existing?.data_type === DataType.Decimal && type === DataType.Integer;
    const column = existing && compatible ? { ...existing } : { ...newColumn(name), label: existing?.label ?? name, data_type: type };
    if (column.currency_field && !result.some((field) => field.name === column.currency_field && /^(?:Utf8|LargeUtf8|Utf8View)$/.test(field.data_type))) {
      return { ...column, number_format: NumberFormat.Number, currency_field: "", currency: "" };
    }
    return column;
  });
}
