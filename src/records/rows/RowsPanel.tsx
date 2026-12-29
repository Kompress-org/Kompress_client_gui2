import { useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Grip, GripVertical, LayoutList, X } from "lucide-react";
import { translate as tr } from "@/i18n";
import { focusRecordPane } from "@/records/panes/paneLayout";
import { Button } from "@/shared/ui/button";
import { changeBounds, rowsLayout, windowBounds, type RowsBounds, type RowsLayout, type RowsPosition } from "./layout";

export type RowsPanelState = {
  host: HTMLElement;
  position: RowsPosition;
  bounds: RefObject<RowsBounds | undefined>;
  focusFilter: RefObject<boolean>;
  close: () => void;
  keepSource: boolean;
};

export function useRowsPanel(host: HTMLElement | null, layout: RowsLayout) {
  const [open, setOpen] = useState(false);
  const bounds = useRef<RowsBounds>(undefined);
  const focusFilter = useRef(false);
  const { grid, slot, direction, canSplit } = layout;
  const close = useCallback(() => {
    setOpen(false);
    const target = host?.querySelector<HTMLElement>(':scope > [role="tabpanel"][data-state="active"]:not([hidden])');
    if (target) focusRecordPane(target);
  }, [host]);
  const panel = useMemo(() => {
    const placement = rowsLayout(open, { grid, slot, direction, canSplit });
    return host && placement ? { host, ...placement, bounds, focusFilter, close } : undefined;
  }, [host, open, grid, slot, direction, canSplit, close]);

  const label = tr("record-rail-heading");
  const button = (
    <span title={grid ? tr("record-rail-grid") : label}>
      <Button
        type="button" variant="ghost" size="sm" aria-label={label} aria-expanded={!!panel} disabled={grid}
        className="aria-expanded:bg-bufferline-active aria-expanded:text-bufferline-active-foreground"
        onClick={() => {
          if (open) close();
          else {
            focusFilter.current = true;
            setOpen(true);
          }
        }}
      >
        <LayoutList /><span className="hidden xl:inline">{label}</span>
      </Button>
    </span>
  );
  return { button, panel };
}

const rootSize = () => parseFloat(getComputedStyle(document.documentElement).fontSize);

function useRowsWindow({ host, position, bounds }: RowsPanelState) {
  const [rect, setRect] = useState<RowsBounds>();
  const drag = useRef<{ x: number; y: number; from: RowsBounds }>(undefined);
  useLayoutEffect(() => {
    if (position === "docked") return;
    const fit = () => setRect(windowBounds(host.getBoundingClientRect(), rootSize(), position, bounds.current));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(host);
    return () => observer.disconnect();
  }, [host, position, bounds]);

  function handle(action: "move" | "resize") {
    function adjust(from: RowsBounds, dx: number, dy: number) {
      bounds.current = changeBounds(from, action, dx, dy, host.getBoundingClientRect(), rootSize());
      setRect(bounds.current);
    }
    return {
      onPointerDown(event: PointerEvent) {
        if (!rect || event.button !== 0 || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, y: event.clientY, from: rect };
      },
      onPointerMove(event: PointerEvent) {
        const start = drag.current;
        if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        adjust(start.from, event.clientX - start.x, event.clientY - start.y);
      },
      onKeyDown(event: KeyboardEvent) {
        if (!rect || event.altKey || event.ctrlKey || event.metaKey) return;
        const dx = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
        const dy = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
        if (!dx && !dy) return;
        event.preventDefault();
        event.stopPropagation();
        adjust(rect, dx * rootSize(), dy * rootSize());
      },
    };
  }
  return { rect, handle };
}

export function RowsPanel({ panel, table, tools, children, onEscape }: {
  panel: RowsPanelState;
  table: string;
  tools: ReactNode;
  children: ReactNode;
  onEscape: () => void;
}) {
  const { position, host, close } = panel;
  const { rect, handle } = useRowsWindow(panel);
  const floating = position !== "docked";
  const label = tr("record-rail-heading");
  const title = floating ? `${label} · ${tr(`record-rail-${position}`)} · ${table}` : label;
  const content = (
    <aside
      data-record-search=""
      aria-label={title}
      className={`flex min-h-0 flex-col bg-card text-card-foreground ${floating
        ? "absolute z-30 overflow-hidden rounded-lg border shadow-xl" : "record-row-rail border-r"}`}
      style={floating ? rect : undefined}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        onEscape();
      }}
    >
      <div className={`flex shrink-0 items-center gap-1 border-b px-2 py-1 ${floating
        ? "bg-bufferline-active text-bufferline-active-foreground" : "flex-wrap"}`}>
        {floating ? (
          <button type="button" {...handle("move")} title={tr("record-rail-move")} aria-label={tr("record-rail-move")}
            className="flex min-h-8 min-w-0 flex-1 cursor-move touch-none items-center gap-1 text-left text-xs font-medium select-none">
            <GripVertical className="size-4 shrink-0" />
            <span className="line-clamp-2 [overflow-wrap:anywhere]" title={title}>{title}</span>
          </button>
        ) : (
          <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{label}</span>
        )}
        {tools}
        <Button type="button" size="icon-sm" variant="ghost" aria-label={tr("common-dismiss")} title={tr("common-dismiss")} onClick={close}>
          <X />
        </Button>
      </div>
      {children}
      {floating && (
        <button type="button" {...handle("resize")} title={tr("record-rail-resize")} aria-label={tr("record-rail-resize")}
          className="flex h-5 w-7 shrink-0 cursor-nwse-resize touch-none items-center justify-center self-end text-muted-foreground">
          <Grip className="size-4" />
        </button>
      )}
    </aside>
  );
  return floating ? createPortal(content, host) : content;
}
