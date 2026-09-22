import { formatTemporal } from "../temporal.ts";
import type { EChartsOption, SeriesOption } from "echarts";
import { DataType, NullPolicy, Orientation, PanelKind, SortOrder, cellText, type Cell, type DatasetDefinition, type Panel, type QueryResult } from "./contracts.ts";
import { chartNumber, compareExactDecimals, formatNumericCell } from "./numbers.ts";

export type ChartRow = { sourceIndex: number; cells: Cell[] };
export type ChartTheme = { fontSize: number; fontFamily: string; text: string; muted: string; grid: string; background: string; colors: string[] };
export const defaultChartTheme: ChartTheme = {
  fontSize: 16, fontFamily: "sans-serif",
  text: "#172033", muted: "#64748b", grid: "#e2e8f0", background: "#ffffff",
  colors: ["#2563eb", "#0d9488", "#d97706", "#7c3aed", "#e11d48", "#0284c7", "#65a30d", "#c026d3"],
};

export function panelRows(panel: Panel, dataset: DatasetDefinition, result: QueryResult): ChartRow[] {
  if (result.rows.some((row) => row.length !== result.columns.length)) throw new Error("Result row does not match its columns");
  const rows = result.rows.map((cells, sourceIndex) => ({ cells, sourceIndex }));
  if (panel.sort_order === SortOrder.Source) return rows;
  const index = result.columns.findIndex((column) => column.name === panel.sort_field);
  const column = dataset.columns.find((column) => column.key === panel.sort_field);
  if (index < 0 || !column) throw new Error("Unknown sort field");
  const direction = panel.sort_order === SortOrder.Ascending ? 1 : -1;
  return rows.sort((a, b) => {
    const left = a.cells[index];
    const right = b.cells[index];
    if (left.kind === "null") return right.kind === "null" ? 0 : 1;
    if (right.kind === "null") return -1;
    const order = column.data_type === DataType.Integer || column.data_type === DataType.Decimal
      ? compareExactDecimals(cellText(left), cellText(right))
      : column.data_type === DataType.Timestamp
        ? Date.parse(cellText(left)) - Date.parse(cellText(right))
        : cellText(left).localeCompare(cellText(right));
    return direction * order;
  });
}

export function chartRowIndex(data: unknown): number | null {
  if (!data || typeof data !== "object" || !("reportRow" in data)) return null;
  return typeof data.reportRow === "number" && Number.isSafeInteger(data.reportRow) && data.reportRow >= 0 ? data.reportRow : null;
}

export function buildReportChart(panel: Panel, dataset: DatasetDefinition, result: QueryResult, locale: string, theme = defaultChartTheme): EChartsOption | null {
  if (panel.kind === PanelKind.Table || panel.kind === PanelKind.Kpi) return null;
  const rows = panelRows(panel, dataset, result);
  const indices = new Map(result.columns.map((column, index) => [column.name, index]));
  const metadata = new Map(dataset.columns.map((column) => [column.key, column]));
  const cell = (row: ChartRow, key: string): Cell => {
    const index = indices.get(key);
    if (index === undefined) throw new Error(`Unknown chart field: ${key}`);
    return row.cells[index];
  };
  const label = (key: string) => metadata.get(key)?.label ?? key;
  const category = (row: ChartRow, key: string) => {
    const type = metadata.get(key)?.data_type;
    const text = cellText(cell(row, key));
    return type === DataType.Date || type === DataType.Timestamp ? formatTemporal(text) : text;
  };
  const number = (row: ChartRow, key: string) => {
    const value = chartNumber(cell(row, key));
    return value === null && panel.null_policy === NullPolicy.Zero ? 0 : value;
  };
  const colors = panel.colors.length ? panel.colors : theme.colors;
  const point = <T extends number | null | (number | null)[]>(row: ChartRow, value: T, name?: string) => ({ value, reportRow: row.sourceIndex, name });
  const measure = panel.y_fields[0];
  if (!measure) throw new Error("A chart needs a measure");
  const horizontal = panel.orientation === Orientation.Horizontal;
  const tooltip = (data: unknown): string => {
    const entries = Array.isArray(data) ? data : [data];
    const seen = new Set<number>();
    return entries.flatMap((entry) => {
      if (!entry || typeof entry !== "object" || !("data" in entry)) return [];
      const index = chartRowIndex(entry.data);
      if (index === null || seen.has(index) || !result.rows[index]) return [];
      seen.add(index);
      const row = { sourceIndex: index, cells: result.rows[index] };
      return [...new Set([panel.x_field, panel.series_field, ...panel.y_fields])].filter(Boolean).map((key) => {
        const column = metadata.get(key);
        const value = cell(row, key);
        const formatted = column && (column.data_type === DataType.Integer || column.data_type === DataType.Decimal)
          ? formatNumericCell(value, column, locale, column.currency_field ? category(row, column.currency_field) : undefined, true)
          : category(row, key);
        return `${label(key)}: ${formatted}`;
      });
    }).join("\n");
  };
  const option: EChartsOption = {
    color: colors, backgroundColor: "transparent", animationDuration: 250,
    textStyle: { color: theme.text, fontFamily: theme.fontFamily, fontSize: theme.fontSize },
    aria: { enabled: true, decal: { show: true } },
    tooltip: { trigger: "item", renderMode: "richText", confine: true, formatter: tooltip, backgroundColor: theme.background, textStyle: { color: theme.text, fontFamily: theme.fontFamily, fontSize: theme.fontSize }, borderColor: theme.grid },
    legend: { show: panel.show_legend, type: "scroll", bottom: 0, textStyle: { color: theme.muted, fontSize: theme.fontSize } },
    grid: { top: 24, left: 16, right: 24, bottom: panel.show_legend ? 60 : 32, containLabel: true },
  };
  const labels = { show: panel.show_labels, fontSize: theme.fontSize, color: theme.text, backgroundColor: theme.background, padding: 2 };
  const categories = [...new Set(rows.map((row) => panel.x_field ? category(row, panel.x_field) : ""))];
  const axis = { type: "value" as const, min: panel.axis_min ?? undefined, max: panel.axis_max ?? undefined,
    axisLabel: { color: theme.muted, fontSize: theme.fontSize }, splitLine: { lineStyle: { color: theme.grid } } };
  const categoryAxis = { type: "category" as const, data: categories, axisLabel: { color: theme.muted, fontSize: theme.fontSize }, axisTick: { alignWithLabel: true }, axisLine: { lineStyle: { color: theme.grid } } };
  const cartesian = () => {
    option.xAxis = horizontal ? axis : categoryAxis;
    option.yAxis = horizontal ? categoryAxis : axis;
    option.dataZoom = [{ type: "inside", ...(horizontal ? { yAxisIndex: 0 } : { xAxisIndex: 0 }), filterMode: "none" }];
  };
  const nonnegative = (row: ChartRow) => {
    const value = number(row, measure);
    if (value !== null && value < 0) throw new Error("This chart needs nonnegative values; choose a bar or line chart for signed amounts");
    return value;
  };
  const shapeData = () => rows.flatMap((row) => {
    const value = nonnegative(row);
    return value === null ? [] : [point(row, value, category(row, panel.x_field))];
  });
  const series: SeriesOption[] = [];
  switch (panel.kind) {
    case PanelKind.Bar:
    case PanelKind.Line:
    case PanelKind.Area: {
      cartesian();
      const groups = panel.series_field ? [...new Set(rows.map((row) => category(row, panel.series_field)))] : [""];
      for (const group of groups) {
        const matching = rows.filter((row) => !panel.series_field || category(row, panel.series_field) === group);
        const byCategory = new Map<string, ChartRow>();
        for (const row of matching) {
          const key = category(row, panel.x_field);
          if (byCategory.has(key)) throw new Error("Multiple rows share a chart category and series; group the dataset query first");
          byCategory.set(key, row);
        }
        for (const field of panel.y_fields) {
          const data = categories.map((key) => {
            const row = byCategory.get(key);
            return row ? point(row, number(row, field)) : { value: null };
          });
          const shared = { name: [group, label(field)].filter(Boolean).join(" · "), data, label: labels, stack: panel.stacked ? "report" : undefined };
          series.push(panel.kind === PanelKind.Bar
            ? { ...shared, type: "bar", barMaxWidth: 48 }
            : { ...shared, type: "line", symbol: ["circle", "rect", "triangle", "diamond"][series.length % 4],
                lineStyle: { type: (["solid", "dashed", "dotted"] as const)[series.length % 3] },
                showSymbol: rows.length < 80, connectNulls: false, areaStyle: panel.kind === PanelKind.Area ? { opacity: 0.18 } : undefined });
        }
      }
      break;
    }
    case PanelKind.Pie:
    case PanelKind.Donut:
      series.push({ type: "pie", radius: panel.kind === PanelKind.Donut ? ["42%", "68%"] : [0, "68%"],
        label: labels, data: shapeData() });
      break;
    case PanelKind.Scatter: {
      option.xAxis = { ...axis, name: label(panel.x_field), min: undefined, max: undefined };
      option.yAxis = { ...axis, name: label(measure) };
      for (const field of panel.y_fields) {
        series.push({ type: "scatter", name: label(field), label: labels, symbol: ["circle", "rect", "triangle", "diamond"][series.length % 4],
          data: rows.map((row) => ({ ...point(row, [number(row, panel.x_field), number(row, field)]),
            symbolSize: panel.size_field ? Math.max(4, Math.min(48, Math.sqrt(Math.max(0, number(row, panel.size_field) ?? 0)) * 4)) : 9 })) });
      }
      option.dataZoom = [{ type: "inside", xAxisIndex: 0 }, { type: "inside", yAxisIndex: 0 }];
      break;
    }
    case PanelKind.Heatmap: {
      const groups = [...new Set(rows.map((row) => category(row, panel.series_field)))];
      const keys = new Set<string>();
      const data = rows.map((row) => {
        const x = categories.indexOf(category(row, panel.x_field));
        const y = groups.indexOf(category(row, panel.series_field));
        const key = `${x}:${y}`;
        if (keys.has(key)) throw new Error("Multiple rows share a heatmap cell; group the dataset query first");
        keys.add(key);
        return point(row, [x, y, number(row, measure)]);
      });
      const values = rows.map((row) => number(row, measure)).filter((value): value is number => value !== null);
      const min = values.length ? Math.min(...values) : 0;
      const max = values.length ? Math.max(...values) : 1;
      option.xAxis = categoryAxis;
      option.yAxis = { ...categoryAxis, data: groups };
      option.legend = { show: false };
      option.visualMap = { min, max: max === min ? min + 1 : max, calculable: true, orient: "horizontal", bottom: 0,
        textStyle: { color: theme.text, fontFamily: theme.fontFamily, fontSize: theme.fontSize }, inRange: { color: [theme.background, theme.text] },
        outOfRange: { color: theme.background }, borderColor: theme.grid,
        handleStyle: { color: theme.background, borderColor: theme.text, borderWidth: 2 },
        indicatorStyle: { color: theme.text, borderColor: theme.background } };
      series.push({ type: "heatmap", data, label: labels, itemStyle: { borderColor: theme.grid, borderWidth: 1 } });
      break;
    }
    case PanelKind.Treemap:
      option.legend = { show: false };
      series.push({ type: "treemap", roam: false, nodeClick: false, breadcrumb: { show: false }, label: labels,
        data: shapeData() });
      break;
    case PanelKind.Funnel:
      series.push({ type: "funnel", sort: "none", gap: 3, label: labels,
        data: shapeData() });
      break;
    case PanelKind.Gauge:
      if (rows.length > 1 || result.truncated) throw new Error("A gauge needs a complete dataset with one row");
      series.push({ type: "gauge", min: panel.axis_min ?? 0, max: panel.axis_max ?? 100,
        axisLine: { lineStyle: { color: [[1, theme.grid]], width: 6 } },
        axisTick: { distance: 8, lineStyle: { color: theme.text } },
        splitLine: { distance: 8, lineStyle: { color: theme.text } },
        axisLabel: { color: theme.text, fontSize: theme.fontSize, distance: 22 },
        pointer: { itemStyle: { color: colors[0], borderColor: theme.background, borderWidth: 1 } },
        anchor: { show: true, itemStyle: { color: theme.background, borderColor: theme.text, borderWidth: 2 } },
        progress: { show: true, width: 12, itemStyle: { color: colors[0] } }, detail: { show: false }, title: { show: false },
        data: rows.flatMap((row) => {
          const value = number(row, measure);
          return value === null ? [] : [point(row, value, label(measure))];
        }) });
      break;
    case PanelKind.Waterfall: {
      cartesian();
      let total = 0;
      const bases: (number | null)[] = [];
      const bars = rows.map((row) => {
        const delta = number(row, measure);
        if (delta === null) { bases.push(null); return point(row, null); }
        const next = total + delta;
        if (!Number.isFinite(next)) throw new Error("Waterfall is outside the chart coordinate range");
        bases.push(Math.min(total, next));
        total = next;
        return { ...point(row, Math.abs(delta), category(row, panel.x_field)), itemStyle: { color: delta < 0 ? colors[1 % colors.length] : colors[0] } };
      });
      if (categories.length !== rows.length) throw new Error("Waterfall categories must be unique");
      series.push({ type: "bar", stack: "waterfall", stackStrategy: "all", silent: true, itemStyle: { color: "transparent" }, emphasis: { itemStyle: { color: "transparent" } }, data: bases });
      series.push({ type: "bar", name: label(measure), stack: "waterfall", stackStrategy: "all", data: bars, label: { show: false }, barMaxWidth: 48 });
      option.legend = { show: false };
      break;
    }
    default: throw new Error("Unsupported chart kind");
  }
  option.series = series;
  return option;
}
