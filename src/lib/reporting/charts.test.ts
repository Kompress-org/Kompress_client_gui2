import assert from "node:assert/strict";
import test from "node:test";
import { buildReportChart, chartRowIndex, panelRows, type ChartTheme } from "./charts.ts";
import { DataType, NullPolicy, NumberFormat, Orientation, PanelKind, SortOrder, type DatasetDefinition, type Panel, type QueryResult } from "./contracts.ts";

function fixture(kind: Panel["kind"] = PanelKind.Bar) {
  const dataset: DatasetDefinition = { title: "Sales", description: "", sql: "", max_rows: 1000, parameters: [],
    columns: [
      { key: "category", label: "Category", data_type: DataType.Text },
      { key: "amount", label: "Amount", data_type: DataType.Decimal },
      { key: "region", label: "Region", data_type: DataType.Text },
    ].map((column) => ({ ...column, number_format: NumberFormat.Number, currency: "", currency_field: "", fraction_digits: null })),
  };
  const panel: Panel = { id: "sales", title: "Sales", description: "", dataset_id: "dataset", kind,
    x_field: "category", y_fields: ["amount"], series_field: "", size_field: "", table_fields: [],
    orientation: Orientation.Vertical, stacked: false, show_legend: true, show_labels: false,
    width: 6, height: 320, colors: [], sort_order: SortOrder.Source, sort_field: "", null_policy: NullPolicy.Gap,
    axis_min: null, axis_max: null, actions: [],
  };
  const result: QueryResult = { columns: [{ name: "category", data_type: "Utf8" }, { name: "amount", data_type: "Decimal128(20, 2)" }, { name: "region", data_type: "Utf8" }],
    rows: [
      [{ kind: "text", value: "A" }, { kind: "text", value: "9007199254740993.02" }, { kind: "text", value: "West" }],
      [{ kind: "text", value: "B" }, { kind: "text", value: "9007199254740993.01" }, { kind: "text", value: "East" }],
    ], row_count: 2, elapsed_ms: 1, truncated: false,
  };
  return { dataset, panel, result };
}

const contrastThemes: ChartTheme[] = [
  { fontSize: 16, fontFamily: "sans-serif", text: "#ffffff", muted: "#cccccc", grid: "#999999", background: "#000000", colors: ["#99ccff"] },
  { fontSize: 24, fontFamily: "serif", text: "#000000", muted: "#333333", grid: "#666666", background: "#ffffff", colors: ["#003399"] },
];

test("chart theme controls heatmap luminance ramp, boundaries and legend handles", () => {
  const { panel, dataset, result } = fixture(PanelKind.Heatmap);
  panel.series_field = "region";
  panel.show_labels = true;
  for (const theme of contrastThemes) {
    const option = buildReportChart(panel, dataset, result, "en-US", theme)!;
    const map = option.visualMap as { inRange: { color: string[] }; outOfRange: { color: string }; handleStyle: { color: string; borderColor: string }; textStyle: { color: string } };
    assert.deepEqual(map.inRange.color, [theme.background, theme.text]);
    assert.equal(map.outOfRange.color, theme.background);
    assert.equal(map.handleStyle.borderColor, theme.text);
    assert.equal(map.handleStyle.color, theme.background);
    assert.equal(map.textStyle.color, theme.text);
    const series = option.series as { itemStyle: { borderColor: string; borderWidth: number }; label: { color: string; backgroundColor: string } }[];
    assert.equal(series[0].itemStyle.borderColor, theme.grid);
    assert.ok(series[0].itemStyle.borderWidth > 0);
    assert.equal(series[0].label.color, theme.text);
    assert.equal(series[0].label.backgroundColor, theme.background);
  }
});

test("chart theme controls every gauge marking in light and dark palettes", () => {
  const { panel, dataset, result } = fixture(PanelKind.Gauge);
  result.rows = result.rows.slice(0, 1);
  for (const theme of contrastThemes) {
    const option = buildReportChart(panel, dataset, result, "en-US", theme)!;
    const [gauge] = option.series as {
      axisLine: { lineStyle: { color: [number, string][] } };
      axisTick: { lineStyle: { color: string } }; splitLine: { lineStyle: { color: string } };
      axisLabel: { color: string }; pointer: { itemStyle: { color: string } };
      anchor: { show: boolean; itemStyle: { color: string; borderColor: string } };
      progress: { itemStyle: { color: string } };
    }[];
    assert.deepEqual(gauge.axisLine.lineStyle.color, [[1, theme.grid]]);
    assert.equal(gauge.axisTick.lineStyle.color, theme.text);
    assert.equal(gauge.splitLine.lineStyle.color, theme.text);
    assert.equal(gauge.axisLabel.color, theme.text);
    assert.equal(gauge.pointer.itemStyle.color, theme.colors[0]);
    assert.equal(gauge.progress.itemStyle.color, theme.colors[0]);
    assert.equal(gauge.anchor.show, true);
    assert.equal(gauge.anchor.itemStyle.color, theme.background);
    assert.equal(gauge.anchor.itemStyle.borderColor, theme.text);
  }
});

test("exact sort preserves original row indices for record navigation", () => {
  const { panel, dataset, result } = fixture();
  panel.sort_order = SortOrder.Ascending;
  panel.sort_field = "amount";
  assert.deepEqual(panelRows(panel, dataset, result).map((row) => row.sourceIndex), [1, 0]);
  const option = buildReportChart(panel, dataset, result, "en-US")!;
  const series = option.series as { data: unknown[] }[];
  assert.deepEqual(series[0].data.map(chartRowIndex), [1, 0]);
  assert.equal(result.rows[0][1].kind === "text" && result.rows[0][1].value, "9007199254740993.02");
});

test("chart tooltips retain exact values and use text rendering", () => {
  const { panel, dataset, result } = fixture();
  const option = buildReportChart(panel, dataset, result, "en-US")!;
  const tooltip = option.tooltip as { renderMode: string; formatter: (value: unknown) => string };
  assert.equal(tooltip.renderMode, "richText");
  assert.match(tooltip.formatter({ data: { reportRow: 0 } }), /9,007,199,254,740,993\.02/);
});

test("duplicate category rows require explicit aggregation in the dataset query", () => {
  const { panel, dataset, result } = fixture();
  result.rows[1][0] = { kind: "text", value: "A" };
  assert.throws(() => buildReportChart(panel, dataset, result, "en-US"), /group the dataset/);
  panel.series_field = "region";
  assert.doesNotThrow(() => buildReportChart(panel, dataset, result, "en-US"));
});

test("null points remain gaps unless the administrator explicitly chooses zero", () => {
  const { panel, dataset, result } = fixture();
  result.rows[0][1] = { kind: "null" };
  let series = buildReportChart(panel, dataset, result, "en-US")!.series as { data: { value: number | null }[] }[];
  assert.equal(series[0].data[0].value, null);
  panel.null_policy = NullPolicy.Zero;
  series = buildReportChart(panel, dataset, result, "en-US")!.series as typeof series;
  assert.equal(series[0].data[0].value, 0);
});

test("all supported chart families construct a model and table or KPI render separately", () => {
  for (const kind of Object.values(PanelKind)) {
    const { panel, dataset, result } = fixture(kind);
    if (kind === PanelKind.Gauge) result.rows = result.rows.slice(0, 1);
    if (kind === PanelKind.Scatter) panel.x_field = "amount";
    if (kind === PanelKind.Heatmap) panel.series_field = "region";
    const option = buildReportChart(panel, dataset, result, "en-US");
    if (kind === PanelKind.Table || kind === PanelKind.Kpi) assert.equal(option, null);
    else assert.ok(option?.series);
  }
});

test("signed accounting values cannot silently disappear from nonnegative chart types", () => {
  for (const kind of [PanelKind.Pie, PanelKind.Donut, PanelKind.Treemap, PanelKind.Funnel]) {
    const { panel, dataset, result } = fixture(kind);
    result.rows[0][1] = { kind: "text", value: "-20" };
    assert.throws(() => buildReportChart(panel, dataset, result, "en-US"), /nonnegative/);
  }
});

test("a gauge never silently selects the first row of a multirow result", () => {
  const { panel, dataset, result } = fixture(PanelKind.Gauge);
  assert.throws(() => buildReportChart(panel, dataset, result, "en-US"), /one row/);
  result.rows = result.rows.slice(0, 1);
  result.truncated = true;
  assert.throws(() => buildReportChart(panel, dataset, result, "en-US"), /complete dataset/);
});
