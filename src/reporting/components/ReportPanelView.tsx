import { formatTemporal } from "@/shared/temporal/temporal";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { BarChart3, Download, Maximize2, Table2 } from "lucide-react";
import { useTranslation, translateError } from "@/i18n";
import { FullscreenView } from "@/shared/layout/FullscreenView";
import { ReportChart } from "./ReportChart";
import { Button } from "@/shared/ui/button";
import { Hint } from "@/shared/ui/hint";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { panelRows } from "@/reporting/lib/charts";
import { DataType, PanelKind, cellText, type Cell, type DatasetDefinition, type Panel, type QueryResult } from "@/reporting/lib/contracts";
import { formatNumericCell } from "@/reporting/lib/numbers";
import { uiText } from "@/shared/utils/uiText";

export type PanelDataState = { status: "loading"; previous?: QueryResult } | { status: "error"; error: string } | { status: "ready"; result: QueryResult };
type Props = {
  panel: Panel;
  dataset: DatasetDefinition;
  state: PanelDataState;
  selectionKey?: string;
  actionsDisabled?: boolean;
  onAction?: (actionIndex: number, row: Cell[]) => void;
  onExport?: () => void;
};

export function ReportPanelView({ panel, dataset, state, selectionKey, actionsDisabled, onAction, onExport }: Props) {
  const { t, language } = useTranslation();
  const [fullscreen, setFullscreen] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const [selectedRow, setSelectedRow] = useState<number | null>(null);
  const [chartError, setChartError] = useState("");
  const [fullscreenError, setFullscreenError] = useState("");
  const [page, setPage] = useState(0);
  const [chartMinimumWidth, setChartMinimumWidth] = useState(0);
  const disableActions = actionsDisabled || state.status !== "ready";
  const fullscreenButtonRef = useRef<HTMLButtonElement>(null);
  const result = state.status === "ready" ? state.result : state.status === "loading" ? state.previous : null;
  const panelKey = JSON.stringify(panel);
  const table = showTable || panel.kind === PanelKind.Table;
  const formatted = (row: Cell[], key: string, exact = false) => {
    if (!result) return "";
    const index = result.columns.findIndex((column) => column.name === key);
    const cell = row[index];
    if (!cell) throw new Error(t("reports-field-missing", { field: key }));
    const column = dataset.columns.find((column) => column.key === key);
    if (column && (cell.kind === "money" || column.data_type === DataType.Integer || column.data_type === DataType.Decimal)) {
      const currencyIndex = result.columns.findIndex((field) => field.name === column.currency_field);
      const currencyCell = row[currencyIndex];
      return formatNumericCell(cell, column, language, cell.kind === "money" ? cell.value.currency : currencyCell ? cellText(currencyCell) : undefined, exact);
    }
    return column && (column.data_type === DataType.Date || column.data_type === DataType.Timestamp) ? formatTemporal(cellText(cell)) : cellText(cell);
  };
  const view = useMemo(() => {
    if (!result) return { rows: [], error: "" };
    try { return { rows: panelRows(panel, dataset, result), error: "" }; }
    catch (error) { return { rows: [], error: translateError(error) }; }
  }, [panelKey, dataset, result]);
  useEffect(() => { setSelectedRow(null); }, [result, panel.id]);
  useEffect(() => { setChartError(""); setFullscreenError(""); }, [result, panelKey, table]);
  useEffect(() => { setPage(0); }, [panel.id, selectionKey]);
  useEffect(() => { if (result) setPage((page) => Math.min(page, Math.max(0, Math.ceil(view.rows.length / 50) - 1))); }, [result, view.rows.length]);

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

  const graphActions = onExport && <Button size="icon" variant="ghost" onClick={onExport} disabled={disableActions} title={t("reports-export-data")} aria-label={t("reports-export-data")}><Download /></Button>;

  return <Card aria-busy={state.status === "loading"} className="layout-report-panel gap-3 overflow-hidden py-4" style={{
    "--report-span": panel.width,
    "--report-min-width": chartMinimumWidth ? `calc(${chartMinimumWidth}px + 2rem + 2px)` : undefined,
  } as CSSProperties}>
    <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 px-4">
      <div className="min-w-[min(100%,12rem)] flex-1 space-y-1 break-words">
        <CardTitle className="flex items-center gap-1.5 text-sm font-semibold"><span className="min-w-0 break-words">{panel.title}</span>{onAction && !table && panel.kind !== PanelKind.Kpi && panel.actions.length > 0 && !activeRow && result && !error && <Hint id="reports-chart-details-help" />}</CardTitle>
        {panel.description && <CardDescription>{panel.description}</CardDescription>}
      </div>
      <div className="ml-auto flex shrink-0 gap-1">
        {panel.kind !== PanelKind.Table && panel.kind !== PanelKind.Kpi && <Button ref={fullscreenButtonRef} size="icon" variant="ghost" onClick={() => setFullscreen(true)} title={t("reports-graph-fullscreen")} aria-label={t("reports-graph-fullscreen")}><Maximize2 /></Button>}
        {panel.kind !== PanelKind.Table && <Button size="icon" variant="ghost" onClick={() => setShowTable(!showTable)} title={t(table ? "reports-show-chart" : "reports-show-data")} aria-label={t(table ? "reports-show-chart" : "reports-show-data")}>
          {table ? <BarChart3 /> : <Table2 />}
        </Button>}
        {onExport && <Button size="icon" variant="ghost" onClick={onExport} disabled={disableActions} title={t("reports-export-data")} aria-label={t("reports-export-data")}><Download /></Button>}
      </div>
    </CardHeader>
    <CardContent className="min-h-0 flex-1 space-y-3 px-4">
      {state.status === "loading" && !result && <LoadingStatus className="min-h-36 justify-center" label={t("reports-loading-data")} />}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {result?.truncated && <FeedbackAlert tone="info">{t("reports-truncated", { count: result.row_count })}</FeedbackAlert>}
      {result && !error && result.rows.length === 0 && <div className="flex min-h-36 items-center justify-center text-sm text-muted-foreground">{t("reports-no-data")}</div>}
      {result && !error && result.rows.length > 0 && table && <>
        <div className="overflow-auto" style={{ maxHeight: `${Math.max(160, panel.height - 130) / 16}rem` }}>
          <Table aria-label={panel.title}>
            <TableHeader><TableRow>{onAction && panel.actions.length > 0 && <TableHead>{t("reports-details")}</TableHead>}{fields.map((key) => <TableHead key={key}>{dataset.columns.find((column) => column.key === key)?.label ?? key}</TableHead>)}</TableRow></TableHeader>
            <TableBody>{tableRows.map((row) => <TableRow key={row.index} data-state={selectedRow === row.index ? "selected" : undefined}>
              {onAction && panel.actions.length > 0 && <TableCell><div className="flex flex-wrap gap-1">{panel.actions.map((action, index) => <Button key={index} variant="outline" size="sm" disabled={disableActions} onClick={() => onAction(index, result.rows[row.index])}>{action.label}</Button>)}</div></TableCell>}
              {row.values.map((value, index) => <TableCell key={fields[index]} className="whitespace-nowrap tabular-nums" title={value.exact}>{value.text}</TableCell>)}
            </TableRow>)}</TableBody>
          </Table>
        </div>
        {view.rows.length > 50 && <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <Button variant="ghost" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>{t("reports-previous-page")}</Button>
          <span>{t("reports-page", { page: page + 1, pages: Math.ceil(view.rows.length / 50) })}</span>
          <Button variant="ghost" size="sm" disabled={(page + 1) * 50 >= view.rows.length} onClick={() => setPage(page + 1)}>{t("reports-next-page")}</Button>
        </div>}
      </>}
      {result && !error && !table && panel.kind === PanelKind.Kpi && kpi && <div className="flex min-h-28 flex-col justify-center gap-2">
        <div className="break-words text-4xl font-semibold tracking-tight tabular-nums" title={formatted(result.rows[0], panel.y_fields[0], true)}>{kpi}</div>
        <span className={uiText.hint}>{dataset.columns.find((column) => column.key === panel.y_fields[0])?.label}</span>
        {onAction && panel.actions.length > 0 && <div className="flex flex-wrap gap-2">{panel.actions.map((action, index) => <Button key={index} variant="outline" size="sm" disabled={disableActions} onClick={() => onAction(index, result.rows[0])}>{action.label}</Button>)}</div>}
      </div>}
      {result && !table && panel.kind !== PanelKind.Kpi && <ReportChart panel={panel} dataset={dataset} result={result} embedded onSelectRow={setSelectedRow} onError={setChartError} onMinimumWidthChange={setChartMinimumWidth} />}
      {onAction && !table && panel.kind !== PanelKind.Kpi && activeRow && panel.actions.length > 0 && <div className="flex flex-wrap items-center gap-2 border-t pt-3" aria-label={t("reports-details")}>
        {panel.x_field && <span className="text-sm">{formatted(activeRow, panel.x_field)}</span>}
        {panel.actions.map((action, index) => <Button key={index} size="sm" variant="outline" disabled={disableActions} onClick={() => onAction(index, activeRow)}>{action.label}</Button>)}
      </div>}
    </CardContent>
    <FullscreenView open={fullscreen} onOpenChange={setFullscreen} title={panel.title} description={panel.description} actions={graphActions} returnFocusRef={fullscreenButtonRef}>
      {(state.status === "error" || view.error || fullscreenError) && <ErrorAlert>{state.status === "error" ? state.error : view.error || fullscreenError}</ErrorAlert>}
      {result?.truncated && <FeedbackAlert tone="info">{t("reports-truncated", { count: result.row_count })}</FeedbackAlert>}
      {state.status === "loading" && !result && <LoadingStatus className="flex-1 justify-center" label={t("reports-loading-data")} />}
      {result && result.rows.length === 0 && <p className="flex flex-1 items-center justify-center text-muted-foreground">{t("reports-no-data")}</p>}
      {result && result.rows.length > 0 && <ReportChart panel={panel} dataset={dataset} result={result} className="min-h-64 flex-1" onSelectRow={setSelectedRow} onError={setFullscreenError} />}
      {onAction && activeRow && panel.actions.length > 0 && <div className="flex max-h-[25dvh] shrink-0 flex-wrap items-center gap-2 overflow-auto border-t pt-3" aria-label={t("reports-details")}>
        {panel.x_field && <span className="break-words text-sm">{formatted(activeRow, panel.x_field)}</span>}
        {panel.actions.map((action, index) => <Button key={index} size="sm" variant="outline" disabled={disableActions} onClick={() => onAction(index, activeRow)}>{action.label}</Button>)}
      </div>}
    </FullscreenView>
  </Card>;
}
