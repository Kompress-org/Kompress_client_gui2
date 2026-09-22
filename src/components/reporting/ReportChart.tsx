import { useEffect, useRef, useSyncExternalStore } from "react";
import { getDateOrder, subscribeDateOrder } from "@/lib/temporal";
import { translateError, useTranslation } from "@/i18n";
import { buildReportChart, chartRowIndex, defaultChartTheme, type ChartTheme } from "@/lib/reporting/charts";
import type { DatasetDefinition, Panel, QueryResult } from "@/lib/reporting/contracts";
import { cn } from "@/lib/utils";

type Props = {
  panel: Panel;
  dataset: DatasetDefinition;
  result: QueryResult;
  className?: string;
  onSelectRow: (index: number) => void;
  onError: (error: string) => void;
};

export function ReportChart({ panel, dataset, result, className, onSelectRow, onError }: Props) {
  const { language } = useTranslation();
  const dateOrder = useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const containerRef = useRef<HTMLDivElement>(null);
  const paletteRef = useRef<HTMLSpanElement>(null);
  const callbacks = useRef({ onSelectRow, onError });
  callbacks.current = { onSelectRow, onError };
  const panelKey = JSON.stringify(panel);

  useEffect(() => {
    const container = containerRef.current;
    const palette = paletteRef.current;
    if (!container || !palette) return;
    let disposed = false;
    let instance: import("echarts").ECharts | undefined;
    let frame = 0;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    const render = () => {
      if (!instance || disposed || !container.clientWidth || !container.clientHeight) return;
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
        const option = buildReportChart(panel, dataset, result, language, theme, {
          width: container.clientWidth, height: container.clientHeight,
          measureText: (text) => context?.measureText(text).width ?? text.length * theme.fontSize * 0.6,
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
    resize.observe(container);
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
  }, [panelKey, dataset, result, language, dateOrder]);

  return <div className={cn("relative min-h-0 min-w-0", className)}>
    <span ref={paletteRef} className="pointer-events-none invisible absolute border-border text-muted-foreground" aria-hidden="true" />
    <div ref={containerRef} className="absolute inset-0 bg-card text-card-foreground" role="img" aria-label={panel.title} />
  </div>;
}
