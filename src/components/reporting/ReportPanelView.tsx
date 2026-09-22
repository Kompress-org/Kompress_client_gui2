import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/lib/temporal";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BarChart3, Download, Table2 } from "lucide-react";
import { useTranslation, translateError } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { LoadingStatus } from "@/components/layout/LoadingStatus";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { buildReportChart, chartRowIndex, defaultChartTheme, panelRows, type ChartTheme } from "@/lib/reporting/charts";
import { DataType, PanelKind, cellText, type Cell, type DatasetDefinition, type Panel, type QueryResult } from "@/lib/reporting/contracts";
import { formatNumericCell } from "@/lib/reporting/numbers";
import { uiText } from "@/lib/uiText";

export type PanelDataState = { status: "loading" } | { status: "error"; error: string } | { status: "ready"; result: QueryResult };
type Props = {
  panel: Panel;
  dataset: DatasetDefinition;
  state: PanelDataState;
  selectionKey?: string;
  onAction?: (actionIndex: number, row: Cell[]) => void;
  onExport?: () => void;
};

function themeFor(element: HTMLElement): ChartTheme {
  const style = getComputedStyle(element);
  const colors = Array.from({ length: 6 }, (_, index) => style.getPropertyValue(`--chart-${index + 1}`).trim()
    .replace(/hsl\((\S+) (\S+) (\S+)\)/, "hsl($1, $2, $3)"));
  return {
    ...defaultChartTheme,
    fontSize: parseFloat(style.fontSize),
    fontFamily: style.fontFamily,
    colors: colors.every(Boolean) ? colors : defaultChartTheme.colors,
    text: style.color,
    background: style.backgroundColor,
    muted: style.color,
    grid: style.borderColor || defaultChartTheme.grid,
  };
}

export function ReportPanelView({ panel, dataset, state, selectionKey, onAction, onExport }: Props) {
  const { t, language } = useTranslation();
  const dateOrder = useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [showTable, setShowTable] = useState(false);
  const [selectedRow, setSelectedRow] = useState<number | null>(null);
  const [chartError, setChartError] = useState("");
  const [page, setPage] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const result = state.status === "ready" ? state.result : null;
  const panelKey = JSON.stringify(panel);
  const table = showTable || panel.kind === PanelKind.Table;
  const formatted = (row: Cell[], key: string, exact = false) => {
    if (!result) return "";
    const index = result.columns.findIndex((column) => column.name === key);
    const cell = row[index];
    if (!cell) throw new Error(t("reports-field-missing", { field: key }));
    const column = dataset.columns.find((column) => column.key === key);
    if (column && (column.data_type === DataType.Integer || column.data_type === DataType.Decimal)) {
      const currencyIndex = result.columns.findIndex((field) => field.name === column.currency_field);
      const currencyCell = row[currencyIndex];
      return formatNumericCell(cell, column, language, currencyCell ? cellText(currencyCell) : undefined, exact);
    }
    return column && (column.data_type === DataType.Date || column.data_type === DataType.Timestamp) ? formatTemporal(cellText(cell)) : cellText(cell);
  };
  const view = useMemo(() => {
    if (!result) return { rows: [], error: "" };
    try { return { rows: panelRows(panel, dataset, result), error: "" }; }
    catch (error) { return { rows: [], error: translateError(error) }; }
  }, [panelKey, dataset, result]);
  useEffect(() => { setSelectedRow(null); }, [result, panel.id]);
  useEffect(() => { setPage(0); }, [panel.id, selectionKey]);
  useEffect(() => { if (result) setPage((page) => Math.min(page, Math.max(0, Math.ceil(view.rows.length / 50) - 1))); }, [result, view.rows.length]);

  useEffect(() => {
    setChartError("");
    if (!result || table || panel.kind === PanelKind.Kpi || !chartRef.current || !cardRef.current) return;
    let disposed = false;
    let instance: import("echarts").ECharts | undefined;
    const container = chartRef.current;
    const card = cardRef.current;
    let themeObserver: MutationObserver | undefined;
    const resize = new ResizeObserver(() => instance?.resize());
    resize.observe(container);
    void import("echarts").then((echarts) => {
      if (disposed) return;
      instance = echarts.init(container, undefined, { renderer: "svg" });
      const render = () => {
        try {
          const option = buildReportChart(panel, dataset, result, language, themeFor(card));
          if (option) instance?.setOption(option, { notMerge: true });
          setChartError("");
        } catch (error) { setChartError(translateError(error)); }
      };
      instance.on("click", (event) => {
        const index = chartRowIndex(event.data);
        if (index !== null && result.rows[index]) setSelectedRow(index);
      });
      render();
      themeObserver = new MutationObserver(render);
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
    }).catch((error) => { if (!disposed) setChartError(translateError(error)); });
    return () => { disposed = true; resize.disconnect(); themeObserver?.disconnect(); instance?.dispose(); };
  }, [panelKey, dataset, result, language, table, dateOrder]);

  const fields = panel.table_fields.length ? panel.table_fields : dataset.columns.map((column) => column.key);
  const visibleRows = view.rows.slice(page * 50, page * 50 + 50);
  let contentError = "";
  let tableRows: { index: number; values: { text: string; exact: string }[] }[] = [];
  let kpi = "";
  try {
    if (table && result) tableRows = visibleRows.map((row) => ({ index: row.sourceIndex,
      values: fields.map((key) => ({ text: formatted(row.cells, key), exact: formatted(row.cells, key, true) })),
    }));
    if (!table && panel.kind === PanelKind.Kpi && result?.rows.length) {
      if (result.rows.length !== 1 || result.truncated) throw new Error(t("reports-single-value-required"));
      kpi = formatted(result.rows[0], panel.y_fields[0]);
    }
  } catch (error) { contentError = translateError(error); }
  const error = state.status === "error" ? state.error : contentError || view.error || chartError;
  const activeRow = selectedRow !== null ? result?.rows[selectedRow] : undefined;

  return <Card ref={cardRef} className="h-full min-w-0 gap-3 overflow-hidden py-4">
    <CardHeader className="flex flex-row items-start justify-between gap-3 px-4">
      <div className="min-w-0 space-y-1">
        <CardTitle className="text-sm font-semibold">{panel.title}</CardTitle>
        {panel.description && <CardDescription>{panel.description}</CardDescription>}
      </div>
      <div className="flex shrink-0 gap-1">
        {panel.kind !== PanelKind.Table && <Button size="icon" variant="ghost" onClick={() => setShowTable(!showTable)} title={t(table ? "reports-show-chart" : "reports-show-data")} aria-label={t(table ? "reports-show-chart" : "reports-show-data")}>
          {table ? <BarChart3 /> : <Table2 />}
        </Button>}
        {onExport && <Button size="icon" variant="ghost" onClick={onExport} disabled={!result} title={t("reports-export-data")} aria-label={t("reports-export-data")}><Download /></Button>}
      </div>
    </CardHeader>
    <CardContent className="min-h-0 flex-1 space-y-3 px-4">
      {state.status === "loading" && <LoadingStatus className="min-h-36 justify-center" label={t("reports-loading-data")} />}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {result?.truncated && <FeedbackAlert tone="info">{t("reports-truncated", { count: result.row_count })}</FeedbackAlert>}
      {result && !error && result.rows.length === 0 && <div className="flex min-h-36 items-center justify-center text-sm text-muted-foreground">{t("reports-no-data")}</div>}
      {result && !error && result.rows.length > 0 && table && <>
        <div className="overflow-auto" style={{ maxHeight: Math.max(160, panel.height - 130) }}>
          <Table aria-label={panel.title}>
            <TableHeader><TableRow>{onAction && panel.actions.length > 0 && <TableHead>{t("reports-details")}</TableHead>}{fields.map((key) => <TableHead key={key}>{dataset.columns.find((column) => column.key === key)?.label ?? key}</TableHead>)}</TableRow></TableHeader>
            <TableBody>{tableRows.map((row) => <TableRow key={row.index} data-state={selectedRow === row.index ? "selected" : undefined}>
              {onAction && panel.actions.length > 0 && <TableCell><div className="flex flex-wrap gap-1">{panel.actions.map((action, index) => <Button key={index} variant="outline" size="sm" onClick={() => onAction(index, result.rows[row.index])}>{action.label}</Button>)}</div></TableCell>}
              {row.values.map((value, index) => <TableCell key={fields[index]} className="whitespace-nowrap tabular-nums" title={value.exact}>{value.text}</TableCell>)}
            </TableRow>)}</TableBody>
          </Table>
        </div>
        {view.rows.length > 50 && <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <Button variant="ghost" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>{t("reports-previous-page")}</Button>
          <span>{t("reports-page", { page: page + 1, pages: Math.ceil(view.rows.length / 50) })}</span>
          <Button variant="ghost" size="sm" disabled={(page + 1) * 50 >= view.rows.length} onClick={() => setPage(page + 1)}>{t("reports-next-page")}</Button>
        </div>}
      </>}
      {result && !error && !table && panel.kind === PanelKind.Kpi && kpi && <div className="flex min-h-28 flex-col justify-center gap-2">
        <div className="break-words text-4xl font-semibold tracking-tight tabular-nums" title={formatted(result.rows[0], panel.y_fields[0], true)}>{kpi}</div>
        <span className={uiText.hint}>{dataset.columns.find((column) => column.key === panel.y_fields[0])?.label}</span>
        {onAction && panel.actions.length > 0 && <div className="flex flex-wrap gap-2">{panel.actions.map((action, index) => <Button key={index} variant="outline" size="sm" onClick={() => onAction(index, result.rows[0])}>{action.label}</Button>)}</div>}
      </div>}
      {result && !table && panel.kind !== PanelKind.Kpi && <div ref={chartRef} role="img" aria-label={panel.title} style={{ height: Math.max(160, panel.height - 120), display: error ? "none" : undefined }} />}
      {onAction && !table && panel.kind !== PanelKind.Kpi && panel.actions.length > 0 && !activeRow && result && !error && <p className={uiText.hint}>{t("reports-chart-details-help")}</p>}
      {onAction && !table && panel.kind !== PanelKind.Kpi && activeRow && panel.actions.length > 0 && <div className="flex flex-wrap items-center gap-2 border-t pt-3" aria-label={t("reports-details")}>
        {panel.x_field && <span className="text-sm">{formatted(activeRow, panel.x_field)}</span>}
        {panel.actions.map((action, index) => <Button key={index} size="sm" variant="outline" onClick={() => onAction(index, activeRow)}>{action.label}</Button>)}
      </div>}
    </CardContent>
  </Card>;
}
