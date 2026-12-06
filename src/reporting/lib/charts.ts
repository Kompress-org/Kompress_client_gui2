import { translate as uiMessage } from "../../i18n";
import { formatTemporal } from "../../shared/temporal/temporal.ts";
import type { EChartsOption, SeriesOption } from "echarts";
import { DataType, NullPolicy, Orientation, PanelKind, SortOrder, cellText, type Cell, type DatasetDefinition, type Panel, type QueryResult } from "./contracts.ts";
import { chartNumber, compareExactDecimals, formatNumericCell, numericText } from "./numbers.ts";

export type ChartRow = { sourceIndex: number; cells: Cell[] };
export type ChartViewport = { width: number; height: number; measureText: (text: string) => number; embedded?: boolean; stackedLabels?: boolean; legendHeight?: number };
export type ChartTheme = { fontSize: number; fontFamily: string; text: string; muted: string; grid: string; background: string; colors: string[] };
export const defaultChartTheme: ChartTheme = {
  fontSize: 16, fontFamily: "sans-serif",
  text: "#172033", muted: "#64748b", grid: "#e2e8f0", background: "#ffffff",
  colors: ["#2563eb", "#0d9488", "#d97706", "#7c3aed", "#e11d48", "#0284c7", "#65a30d", "#c026d3"],
};

function wrapChartLabel(value: string, width: number, measureText: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const character of Array.from(value)) {
    if (character === "\n") { lines.push(line); line = ""; continue; }
    if (line && measureText(line + character) > width) { lines.push(line); line = ""; }
    line += character;
  }
  lines.push(line);
  return lines;
}

export function reportChartMinimumSize(panel: Panel, dataset: DatasetDefinition, result: QueryResult, font: number, measureText: (text: string) => number, availableWidth?: number) {
  const fieldLabel = (key: string) => dataset.columns.find((column) => column.key === key)?.label ?? key;
  const values = (key: string) => {
    const index = result.columns.findIndex((column) => column.name === key);
    const type = dataset.columns.find((column) => column.key === key)?.data_type;
    return index < 0 ? [] : [...new Set(result.rows.map((row) => {
      const value = cellText(row[index]);
      return type === DataType.Date || type === DataType.Timestamp ? formatTemporal(value) : value;
    }))];
  };
  const categories = values(panel.x_field);
  const groups = values(panel.series_field);
  const longest = (labels: string[]) => labels.reduce((width, label) => Math.max(width, measureText(label)), 0);
  const categoryWidth = longest(categories) + font;
  const cartesian = panel.kind === PanelKind.Bar || panel.kind === PanelKind.Line || panel.kind === PanelKind.Area || panel.kind === PanelKind.Waterfall;
  const horizontal = cartesian && panel.orientation === Orientation.Horizontal;
  const radial = panel.kind === PanelKind.Pie || panel.kind === PanelKind.Donut;
  const legendNames = cartesian && panel.kind !== PanelKind.Waterfall
    ? (groups.length ? groups : [""]).flatMap((group) => panel.y_fields.map((field) => [group, fieldLabel(field)].filter(Boolean).join(" · ")))
    : panel.kind === PanelKind.Scatter ? panel.y_fields.map(fieldLabel)
    : radial || panel.kind === PanelKind.Funnel ? categories : [];
  const legendWidth = panel.show_legend && legendNames.length ? longest(legendNames) + font * 8 : 0;
  const categorySlots = Math.max(categoryWidth, font * 4) * Math.min(categories.length, 6);
  const verticalLabels = panel.kind === PanelKind.Heatmap ? longest(groups) + font : font * 12;
  const baseWidth = font * (radial ? 16 : 32);
  let plotWidth = baseWidth;
  let plotHeight = font * 20;
  if (cartesian || panel.kind === PanelKind.Heatmap) {
    plotWidth = horizontal ? categoryWidth + font * 24 : categorySlots + verticalLabels;
    const rowCount = horizontal ? categories.length : panel.kind === PanelKind.Heatmap ? groups.length : 0;
    plotHeight = Math.max(plotHeight, Math.min(rowCount, 12) * font * 2 + font * 8);
  } else if (panel.show_labels && (radial || panel.kind === PanelKind.Funnel)) {
    plotWidth = categoryWidth * (radial ? 2 : 1) + font * 20;
  }
  const width = Math.ceil(Math.max(baseWidth, legendWidth, plotWidth));
  const stackedLabels = radial && (panel.show_labels || panel.show_legend) && availableWidth !== undefined && width > availableWidth;
  const chartWidth = Math.max(availableWidth ?? width, stackedLabels ? baseWidth : width);
  const labelWidth = Math.max(font, chartWidth - font * 5);
  const stackedLegendHeight = stackedLabels ? categories.reduce((height, value) => height + wrapChartLabel(value, labelWidth, measureText).length * font * 1.5 + font * 0.5, font * 2) : 0;
  return { width, height: Math.ceil(plotHeight + stackedLegendHeight), chartWidth, stackedLabels, legendHeight: stackedLegendHeight };
}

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
      ? compareExactDecimals(numericText(left)!, numericText(right)!)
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

export function buildReportChart(panel: Panel, dataset: DatasetDefinition, result: QueryResult, locale: string, theme = defaultChartTheme, viewport?: ChartViewport): EChartsOption | null {
  if (panel.kind === PanelKind.Table || panel.kind === PanelKind.Kpi) return null;
  const rows = panelRows(panel, dataset, result);
  const indices = new Map(result.columns.map((column, index) => [column.name, index]));
  const metadata = new Map(dataset.columns.map((column) => [column.key, column]));
  const cell = (row: ChartRow, key: string): Cell => {
    const index = indices.get(key);
    if (index === undefined) throw new Error(uiMessage("ui-final-2ecf9373895b"));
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
  if (!measure) throw new Error(uiMessage("ui-final-f83dc8c90712"));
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
        const formatted = column && (value.kind === "money" || column.data_type === DataType.Integer || column.data_type === DataType.Decimal)
          ? formatNumericCell(value, column, locale, value.kind === "money" ? value.value.currency : column.currency_field ? category(row, column.currency_field) : undefined, true)
          : category(row, key);
        return `${label(key)}: ${formatted}`;
      });
    }).join("\n");
  };
  const embedded = viewport?.embedded ?? false;
  const stackedLabels = embedded && (viewport?.stackedLabels ?? false);
  const font = theme.fontSize;
  const fontScale = font / defaultChartTheme.fontSize;
  const width = viewport?.width ?? 640;
  const height = viewport?.height ?? 400;
  const textWidth = viewport?.measureText ?? ((text: string) => text.length * font * 0.6);
  const fitLabel = (text: string, budget: number) => {
    if (embedded || textWidth(text) <= budget) return text;
    const characters = Array.from(text);
    let low = 0, high = characters.length;
    while (low < high) {
      const length = Math.ceil((low + high) / 2);
      if (textWidth(`${characters.slice(0, length).join("")}…`) <= budget) low = length;
      else high = length - 1;
    }
    return `${characters.slice(0, low).join("")}…`;
  };
  const padding = font;
  const hasLegend = (panel.show_legend || stackedLabels) && panel.kind !== PanelKind.Heatmap && panel.kind !== PanelKind.Treemap && panel.kind !== PanelKind.Gauge && panel.kind !== PanelKind.Waterfall;
  const legendSpace = stackedLabels ? viewport?.legendHeight ?? 0 : hasLegend ? font * 3 : 0;
  const scaleSpace = panel.kind === PanelKind.Heatmap ? font * 4 : 0;
  const plotBottom = padding + legendSpace + scaleSpace;
  const plotHeight = Math.max(font * 3, height - plotBottom - padding);
  const sideLabelWidth = Math.max(font * 2, Math.min(font * 14, width * 0.24));
  const categories = [...new Set(rows.map((row) => panel.x_field ? category(row, panel.x_field) : ""))];
  const numericFormat = new Intl.NumberFormat(locale, { maximumSignificantDigits: 15 });
  const categoryAxis = panel.kind === PanelKind.Bar || panel.kind === PanelKind.Line || panel.kind === PanelKind.Area || panel.kind === PanelKind.Waterfall || panel.kind === PanelKind.Heatmap;
  const numericX = panel.kind === PanelKind.Scatter || (categoryAxis && horizontal && panel.kind !== PanelKind.Heatmap);
  let edgeLabelWidth = 0;
  if (embedded && numericX) {
    const keys = panel.kind === PanelKind.Scatter ? [panel.x_field] : panel.y_fields;
    for (const row of rows) for (const key of keys) {
      const value = number(row, key);
      if (value !== null) edgeLabelWidth = Math.max(edgeLabelWidth, textWidth(numericFormat.format(value)));
    }
    if (panel.kind !== PanelKind.Scatter) for (const value of [panel.axis_min, panel.axis_max]) {
      if (value !== null) edgeLabelWidth = Math.max(edgeLabelWidth, textWidth(numericFormat.format(value)));
    }
  } else if (embedded && categoryAxis) {
    edgeLabelWidth = categories.reduce((width, value) => Math.max(width, textWidth(value)), 0);
  }
  const axisEdge = embedded ? Math.max(padding, edgeLabelWidth / 2 + font) : padding;
  const option: EChartsOption = {
    color: colors, backgroundColor: "transparent", animationDuration: 250, animationDurationUpdate: 0,
    textStyle: { color: theme.text, fontFamily: theme.fontFamily, fontSize: font },
    aria: { enabled: true, decal: { show: true } },
    tooltip: { trigger: "item", renderMode: "richText", confine: true, formatter: tooltip, backgroundColor: theme.background, textStyle: { color: theme.text, fontFamily: theme.fontFamily, fontSize: font }, borderColor: theme.grid },
    legend: { show: hasLegend, type: stackedLabels ? "plain" : "scroll", orient: stackedLabels ? "vertical" : "horizontal", padding: stackedLabels ? 0 : 5, left: padding, right: padding, bottom: padding / 2,
      itemWidth: font * 1.5, itemHeight: font, itemGap: stackedLabels ? font * 0.5 : font, pageIconSize: font,
      pageTextStyle: { color: theme.muted, fontSize: font },
      tooltip: { show: true },
      formatter: (name: string) => stackedLabels ? wrapChartLabel(name, Math.max(font, width - font * 5), textWidth).join("\n") : fitLabel(name, Math.max(font * 3, Math.min(font * 20, width * 0.4))),
      textStyle: { color: theme.muted, fontSize: font, lineHeight: stackedLabels ? font * 1.5 : undefined } },
    grid: { top: padding, left: axisEdge, right: axisEdge, bottom: plotBottom, containLabel: true },
  };
  const labels = { show: panel.show_labels, fontSize: font, color: theme.text, backgroundColor: theme.background, padding: 2 * fontScale,
    width: Math.min(font * 10, width * 0.25), overflow: embedded ? "none" as const : "truncate" as const };
  const numericLabelWidth = Math.max(font * 3, Math.min(font * 12, width * 0.22));
  const scientificFormat = new Intl.NumberFormat(locale, { notation: "scientific", maximumSignificantDigits: 4 });
  const compactFormat = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 2 });
  const axis = { type: "value" as const, min: panel.axis_min ?? undefined, max: panel.axis_max ?? undefined,
    splitNumber: Math.max(2, Math.min(8, Math.floor((horizontal ? width : plotHeight) / (font * 5)))),
    axisLabel: { color: theme.muted, fontSize: font, margin: font * 0.6, hideOverlap: true,
      formatter: (value: number) => {
        const formatted = numericFormat.format(value);
        if (embedded || textWidth(formatted) <= numericLabelWidth) return formatted;
        return Math.abs(value) > 0 && Math.abs(value) < 0.001 ? scientificFormat.format(value) : compactFormat.format(value);
      } },
    splitLine: { lineStyle: { color: theme.grid } } };
  const categoryAxisFor = (values: string[], vertical: boolean) => {
    const longest = values.reduce((longest, value) => Math.max(longest, textWidth(value)), 0);
    const labelWidth = vertical ? sideLabelWidth : Math.max(font * 3, Math.min(font * 12, width * 0.25, longest));
    return { type: "category" as const, data: values, triggerEvent: true, tooltip: { show: true },
      axisLabel: { color: theme.muted, fontSize: font, margin: font * 0.6, hideOverlap: true,
        width: embedded ? undefined : labelWidth, overflow: embedded ? "none" as const : "truncate" as const },
      axisTick: { alignWithLabel: true }, axisLine: { lineStyle: { color: theme.grid } } };
  };
  const cartesian = () => {
    const categoryAxis = categoryAxisFor(categories, horizontal);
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
          const shared = { name: [group, label(field)].filter(Boolean).join(" · "), data, label: labels, labelLayout: { hideOverlap: true }, stack: panel.stacked ? "report" : undefined };
          series.push(panel.kind === PanelKind.Bar
            ? { ...shared, type: "bar", barMaxWidth: 48 * fontScale }
            : { ...shared, type: "line", symbol: ["circle", "rect", "triangle", "diamond"][series.length % 4],
                lineStyle: { type: (["solid", "dashed", "dotted"] as const)[series.length % 3] },
                showSymbol: rows.length < 80, connectNulls: false, areaStyle: panel.kind === PanelKind.Area ? { opacity: 0.18 } : undefined });
        }
      }
      break;
    }
    case PanelKind.Pie:
    case PanelKind.Donut:
      series.push({ type: "pie", top: padding, bottom: plotBottom, left: padding, right: padding,
        radius: panel.kind === PanelKind.Donut ? ["38%", "62%"] : [0, "62%"],
        avoidLabelOverlap: true, labelLayout: { hideOverlap: true },
        label: { ...labels, show: panel.show_labels && !stackedLabels, width: embedded ? undefined : sideLabelWidth, overflow: embedded ? "none" : "truncate", alignTo: "edge", edgeDistance: padding },
        labelLine: { length: font, length2: font * 0.75 }, data: shapeData() });
      break;
    case PanelKind.Scatter: {
      option.grid = { top: font * 2.5, left: axisEdge, right: axisEdge, bottom: plotBottom + font * 2.5, containLabel: true };
      option.xAxis = { ...axis, name: label(panel.x_field), nameLocation: "middle", nameGap: font * 2.5,
        nameTextStyle: { fontSize: font, width: embedded ? undefined : width * 0.6, overflow: embedded ? "none" : "truncate" }, min: undefined, max: undefined };
      option.yAxis = { ...axis, name: label(measure), nameGap: font, nameTextStyle: { fontSize: font, width: embedded ? undefined : width * 0.4, overflow: embedded ? "none" : "truncate" } };
      for (const field of panel.y_fields) {
        series.push({ type: "scatter", name: label(field), label: labels, labelLayout: { hideOverlap: true }, symbol: ["circle", "rect", "triangle", "diamond"][series.length % 4],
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
      option.xAxis = categoryAxisFor(categories, false);
      option.yAxis = categoryAxisFor(groups, true);
      option.legend = { show: false };
      option.visualMap = { min, max: max === min ? min + 1 : max, calculable: true, orient: "horizontal", left: "center", bottom: padding / 2, itemHeight: Math.max(font * 3, Math.min(font * 12, width * 0.4)), itemWidth: font,
        textStyle: { color: theme.text, fontFamily: theme.fontFamily, fontSize: theme.fontSize }, inRange: { color: [theme.background, theme.text] },
        outOfRange: { color: theme.background }, borderColor: theme.grid,
        handleStyle: { color: theme.background, borderColor: theme.text, borderWidth: 2 },
        indicatorStyle: { color: theme.text, borderColor: theme.background } };
      series.push({ type: "heatmap", data, label: labels, labelLayout: { hideOverlap: true }, itemStyle: { borderColor: theme.grid, borderWidth: 1 } });
      break;
    }
    case PanelKind.Treemap:
      option.legend = { show: false };
      series.push({ type: "treemap", roam: false, nodeClick: false, breadcrumb: { show: false }, top: padding, bottom: padding, left: padding, right: padding,
        label: { ...labels, overflow: "truncate" }, labelLayout: { hideOverlap: true },
        data: shapeData() });
      break;
    case PanelKind.Funnel:
      series.push({ type: "funnel", sort: "none", gap: 3 * fontScale, top: padding, bottom: plotBottom,
        left: padding, right: panel.show_labels ? sideLabelWidth + font * 2 : padding,
        label: { ...labels, width: embedded ? undefined : sideLabelWidth, overflow: embedded ? "none" : "truncate" }, labelLayout: { hideOverlap: true },
        data: shapeData() });
      break;
    case PanelKind.Gauge:
      if (rows.length > 1 || result.truncated) throw new Error(uiMessage("ui-final-113544a62d66"));
      series.push({ type: "gauge", radius: Math.max(font * 2, Math.min(width, plotHeight) / 2 - font * 3), center: ["50%", "50%"],
        splitNumber: Math.max(2, Math.min(10, Math.floor(Math.min(width, plotHeight) / (font * 4)))), min: panel.axis_min ?? 0, max: panel.axis_max ?? 100,
        axisLine: { lineStyle: { color: [[1, theme.grid]], width: 6 * fontScale } },
        axisTick: { distance: 8 * fontScale, lineStyle: { color: theme.text } },
        splitLine: { distance: 8 * fontScale, lineStyle: { color: theme.text } },
        axisLabel: { color: theme.text, fontSize: theme.fontSize, distance: 22 * fontScale },
        pointer: { itemStyle: { color: colors[0], borderColor: theme.background, borderWidth: 1 } },
        anchor: { show: true, itemStyle: { color: theme.background, borderColor: theme.text, borderWidth: 2 } },
        progress: { show: true, width: 12 * fontScale, itemStyle: { color: colors[0] } }, detail: { show: false }, title: { show: false },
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
      series.push({ type: "bar", name: label(measure), stack: "waterfall", stackStrategy: "all", data: bars, label: { show: false }, barMaxWidth: 48 * fontScale });
      option.legend = { show: false };
      break;
    }
    default: throw new Error("Unsupported chart kind");
  }
  option.series = series;
  return option;
}
