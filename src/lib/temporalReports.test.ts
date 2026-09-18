import assert from "node:assert/strict";
import test from "node:test";
import { configureDateOrder, getDateOrder } from "./temporal.ts";
import { buildReportChart, panelRows } from "./reporting/charts.ts";
import { actionFilters, defaultValues, lookupChoices, resultCsv } from "./reporting/runtime.ts";
import { DataType, DefaultKind, FilterControl, NullPolicy, NumberFormat, Orientation, PanelKind, SortOrder, type DashboardDefinition, type DatasetDefinition, type Panel, type Parameter, type QueryResult } from "./reporting/contracts.ts";

const parameter: Parameter = { key: "date", label: "Date", data_type: DataType.Date, control: FilterControl.Date, required: true, multiple: false,
  choices: [], default_kind: DefaultKind.Today, default_values: [], lookup: { dataset_id: "dates", value_field: "date", label_field: "date" } };
const result: QueryResult = { columns: [{ name: "date", data_type: "Date32" }, { name: "amount", data_type: "Int64" }], rows: [
  [{ kind: "text", value: "2026-10-01" }, { kind: "integer", value: "10" }],
  [{ kind: "text", value: "2026-09-18" }, { kind: "integer", value: "20" }],
], row_count: 2, elapsed_ms: 1, truncated: false };
const dataset: DatasetDefinition = { title: "Dates", description: "", sql: "", max_rows: 100, parameters: [parameter], columns: [
  { key: "date", label: "Date", data_type: DataType.Date }, { key: "amount", label: "Amount", data_type: DataType.Integer },
].map((column) => ({ ...column, number_format: NumberFormat.Number, currency: "", currency_field: "", fraction_digits: null })) };
const panel: Panel = { id: "dates", title: "Dates", description: "", dataset_id: "dates", kind: PanelKind.Bar, x_field: "date", y_fields: ["amount"],
  series_field: "", size_field: "", table_fields: [], orientation: Orientation.Vertical, stacked: false, show_legend: false, show_labels: false,
  width: 6, height: 320, colors: [], sort_order: SortOrder.Ascending, sort_field: "date", null_policy: NullPolicy.Gap, axis_min: null, axis_max: null, actions: [] };
const dashboard: DashboardDefinition = { title: "Dates", description: "", filters: [{ parameter, targets: [], primary: false }], panels: [panel], refresh_seconds: 0, dataset_versions: [], queries: [], period: null };

for (const order of ["day-month-year", "year-month-day"] as const) {
  test(`${order}: chart labels and tooltips follow config; chronology and drill filters stay canonical`, () => {
    const previous = getDateOrder();
    try {
      configureDateOrder(order);
      const before = JSON.stringify(result);
      const chart: any = buildReportChart(panel, dataset, result, "en-US");
      const labels = order === "day-month-year" ? ["18-09-2026", "01-10-2026"] : ["2026-09-18", "2026-10-01"];
      assert.deepEqual(chart.xAxis.data, labels);
      assert.match(chart.tooltip.formatter({ data: { reportRow: 1 } }), new RegExp(labels[0]));
      assert.deepEqual(panelRows(panel, dataset, result).map((row) => row.sourceIndex), [1, 0]);
      assert.deepEqual(actionFilters([{ column_key: "date", filter_key: "date" }], result.rows[0], result.columns, dashboard),
        [{ key: "date", values: [{ value: { Date: "2026-10-01" } }] }]);
      assert.equal(JSON.stringify(result), before);
    } finally { configureDateOrder(previous); }
  });
  test(`${order}: lookup labels are formatted without changing choice IDs, relative defaults or CSV exports`, () => {
    const previous = getDateOrder();
    try {
      configureDateOrder(order);
      const choices = lookupChoices(parameter, result);
      assert.equal(choices[0].label, order === "day-month-year" ? "01-10-2026" : "2026-10-01");
      assert.deepEqual(choices[0].value, { value: { Date: "2026-10-01" } });
      assert.deepEqual(defaultValues(parameter, "America/New_York", new Date("2026-01-01T00:30:00Z")), [{ value: { Date: "2025-12-31" } }]);
      assert.equal(resultCsv(result, ["date"]), '"date"\r\n"2026-10-01"\r\n"2026-09-18"');
      const textDataset = { ...dataset, columns: dataset.columns.map((column) => column.key === "date" ? { ...column, data_type: DataType.Text } : column) };
      const textChart: any = buildReportChart(panel, textDataset, result, "sk");
      assert.deepEqual(textChart.xAxis.data, ["2026-09-18", "2026-10-01"]);
    } finally { configureDateOrder(previous); }
  });
}
