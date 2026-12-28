import { useEffect, useRef, useSyncExternalStore } from "react";
import { getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { translateError, useTranslation } from "@/i18n";
import { buildReportChart, chartRowIndex, defaultChartTheme, reportChartMinimumSize, type ChartTheme } from "@/reporting/lib/charts";
import type { DatasetDefinition, Panel, QueryResult } from "@/reporting/lib/contracts";
import { cn } from "@/shared/utils/utils";

type Props = {
  panel: Panel;
  dataset: DatasetDefinition;
  result: QueryResult;
  className?: string;
  embedded?: boolean;
  onSelectRow: (index: number) => void;
  onError: (error: string) => void;
  onMinimumWidthChange?: (width: number) => void;
};

export function ReportChart({ panel, dataset, result, className, embedded = false, onSelectRow, onError, onMinimumWidthChange }: Props) {
  const { language } = useTranslation();
  const dateOrder = useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const frameRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const paletteRef = useRef<HTMLSpanElement>(null);
  const callbacks = useRef({ onSelectRow, onError, onMinimumWidthChange });
  callbacks.current = { onSelectRow, onError, onMinimumWidthChange };
  const panelKey = JSON.stringify([panel, dataset]);

  useEffect(() => {
    if (!embedded) return;
    return () => { callbacks.current.onMinimumWidthChange?.(0); };
  }, [panelKey, embedded]);

  useEffect(() => {
    const host = frameRef.current;
    const container = containerRef.current;
    const palette = paletteRef.current;
    if (!host || !container || !palette) return;
    let disposed = false;
    let instance: import("echarts").ECharts | undefined;
    let frame = 0;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    const render = () => {
      if (!instance || disposed || !host.clientWidth) return;
      try {
        const style = getComputedStyle(container);
        const paletteStyle = getComputedStyle(palette);
        const colors = Array.from({ length: 6 }, (_, index) => style.getPropertyValue(`--chart-${index + 1}`).trim()
          .replace(/hsl\((\S+) (\S+) (\S+)\)/, "hsl($1, $2, $3)"));
        const theme: ChartTheme = {
          ...defaultChartTheme,
          fontSize: parseFloat(style.fontSize), fontFamily: style.fontFamily,
          colors: colors.every(Boolean) ? colors : defaultChartTheme.colors,
          text: style.color, muted: paletteStyle.color, grid: paletteStyle.borderTopColor,
          background: style.backgroundColor,
        };
        if (context) context.font = `${theme.fontSize}px ${theme.fontFamily}`;
        const measureText = (text: string) => context?.measureText(text).width ?? text.length * theme.fontSize * 0.6;
        const minimum = embedded ? reportChartMinimumSize(panel, dataset, result, theme.fontSize, measureText, host.clientWidth) : null;
        if (minimum) {
          callbacks.current.onMinimumWidthChange?.(minimum.width);
          container.style.width = `${minimum.chartWidth}px`;
          container.style.height = `${Math.max(minimum.height, (panel.height - 120) * theme.fontSize / 16)}px`;
        }
        const option = buildReportChart(panel, dataset, result, language, theme, {
          width: container.clientWidth, height: container.clientHeight,
          measureText, embedded, stackedLabels: minimum?.stackedLabels, legendHeight: minimum?.legendHeight,
        });
        instance.resize();
        if (option) instance.setOption(option, { lazyUpdate: true });
        callbacks.current.onError("");
      } catch (error) { callbacks.current.onError(translateError(error)); }
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(render);
    };
    const resize = new ResizeObserver(schedule);
    resize.observe(host);
    const themeObserver = new MutationObserver(schedule);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
    document.fonts.addEventListener("loadingdone", schedule);
    void document.fonts.ready.then(() => { if (!disposed) schedule(); });
    void import("echarts").then((echarts) => {
      if (disposed) return;
      instance = echarts.init(container, undefined, { renderer: "svg" });
      instance.on("click", (event) => {
        const index = chartRowIndex(event.data);
        if (index !== null && result.rows[index]) callbacks.current.onSelectRow(index);
      });
      render();
    }).catch((error) => { if (!disposed) callbacks.current.onError(translateError(error)); });
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      themeObserver.disconnect();
      document.fonts.removeEventListener("loadingdone", schedule);
      instance?.dispose();
    };
  }, [panelKey, result, language, dateOrder, embedded]);

  return <div ref={frameRef} data-report-chart="" tabIndex={embedded ? 0 : undefined} role={embedded ? "region" : undefined} aria-label={embedded ? panel.title : undefined} className={cn("relative min-h-0 min-w-0", embedded && "overflow-auto focus-visible:outline-2 focus-visible:outline-ring", className)}>
    <span ref={paletteRef} className="pointer-events-none invisible absolute border-border text-muted-foreground" aria-hidden="true" />
    <div ref={containerRef} className={cn("bg-card text-card-foreground", embedded ? "relative min-h-80" : "absolute inset-0")} role="img" aria-label={panel.title} />
  </div>;
}
