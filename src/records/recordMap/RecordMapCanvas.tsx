import { memo, useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Ellipsis, LocateFixed } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import type { MapCamera, MapRow, RecordMapCanvasProps } from "./canvasTypes";
import {
  centerOn, FOOTER, HEADER, intersects, layoutGraph, mapWires, OVERVIEW, paged, reanchor,
  revealSource, selectionAnchor, traceInputs, viewport, visibleFields, type Box, type FieldSlot, type TableBox, type Trace, type Wire,
} from "./layout";
import { useMapCamera } from "./useMapCamera";
import "./canvas.css";

function FieldDetails({ row, source }: { row: MapRow; source: string }) {
  const title = tr("record-map-details");
  return <Popover>
    <PopoverTrigger asChild>
      <button type="button" className="map-action" aria-label={title} title={title}><Ellipsis /></button>
    </PopoverTrigger>
    <PopoverContent className="max-h-72 overflow-auto break-words [overflow-wrap:anywhere]">
      <p className="text-muted-foreground">{source}</p>
      <strong>{row.label}</strong>
      {row.value && <p className="whitespace-pre-wrap">{row.value}</p>}
      {row.formula && <pre className="mt-1 whitespace-pre-wrap text-sm">{row.formula}</pre>}
      {row.detail && <p>{row.detail}</p>}
      {row.status && <p className="text-muted-foreground">{row.status}</p>}
    </PopoverContent>
  </Popover>;
}

function Curves({ paths, view, tracing }: { paths: Wire[]; view: Box; tracing: boolean }) {
  const id = useId();
  return <svg className="map-curves" aria-hidden="true" viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}>
    {[false, true].map(active => {
      const marker = id + (active ? "-selected" : "-other");
      return <g key={marker} className={active ? "map-live" : tracing ? "map-faint" : undefined}>
        <defs>
          <marker id={marker} markerUnits="userSpaceOnUse" markerWidth="7" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0 0L7 4L0 8Z" fill="currentColor" />
          </marker>
        </defs>
        {paths.map(({ path, bounds, active: lit }, i) => lit === active && intersects(bounds, view) &&
          <path key={i} d={path} stroke="currentColor" fill="none" strokeWidth={active ? 1.9 : 1.2}
            vectorEffect="non-scaling-stroke" markerEnd={`url(#${marker})`} />)}
      </g>;
    })}
  </svg>;
}

type TableProps = Pick<RecordMapCanvasProps, "onSelect" | "onOpen" | "onPage" | "selected"> & {
  table: TableBox; view: Box; zoom: number; trace: Trace; center: () => void;
};

// Pan by moving the containing layer. A visible field needs no new translation,
// event handlers or text when only the camera coordinates have changed.
const Field = memo(function Field({ slot, selected, active, trace, detail, onSelect, onOpen, title }:
  Pick<TableProps, "onSelect" | "onOpen" | "selected" | "trace"> & {
    slot: FieldSlot; active: boolean; detail: boolean; title: string;
  }) {
  const { row, top, height } = slot;
  const focused = row.id === selected;
  const note = row.formula && (!trace.rows.size || focused) ? row.formula : detail || focused ? row.detail : undefined;
  const action = row.open && tr(row.open === "expand" ? "record-map-open" : "record-map-collapse");
  return <div className="map-field" style={{ top, height }}
    data-source={trace.rows.has(row.id) || undefined} data-dim={active && !trace.rows.has(row.id) || undefined}>
    <button type="button" className="map-field-main" aria-pressed={focused} onClick={() => onSelect(focused ? null : row.id)}>
      <span className="map-pair">
        <span>{row.label}</span>
        {row.value !== undefined && <b>{row.value}</b>}
      </span>
      {note && <small>{note}</small>}
      {row.status && <small className="map-status">{row.status}</small>}
    </button>
    {focused && <FieldDetails row={row} source={title} />}
    {action && <button type="button" className="map-action" title={action} aria-label={`${action} ${row.label}`}
      aria-expanded={row.open === "collapse"} onClick={() => row.open === "expand" ? onSelect(row.id) : onOpen(row.id)}>
      {row.open === "expand" ? <ChevronRight /> : <ChevronDown />}
    </button>}
  </div>;
});

function Table({ table, view, zoom, selected, trace, onSelect, onOpen, onPage, center }: TableProps) {
  const { node, width, height } = table;
  const overview = zoom < OVERVIEW;
  const active = trace.tables.has(table), tracing = trace.rows.size > 0;
  const title = [node.title, node.subtitle].filter(Boolean).join(" · ");
  if (overview) {
    // Keep names readable even when the table would be only a few pixels high.
    return <button type="button" className="map-table map-overview" data-dim={tracing && !active || undefined}
      style={{ left: (table.x - view.x) * zoom, top: (table.y + height / 2 - view.y) * zoom - 15, width: width * zoom }}
      title={title} onClick={center}>{node.title}</button>;
  }
  // Do not create a full-height backing surface for a many-column table.
  const top = Math.max(0, view.y - table.y - 64);
  const bottom = Math.min(height, view.y + view.height - table.y + 64);
  const style = {
    left: (table.x - view.x) * zoom, top: (table.y - view.y + top) * zoom,
    width, height: bottom - top, transform: `scale(${zoom})`,
  };
  const headerTop = Math.max(0, Math.min(height - HEADER, view.y - table.y)) - top;
  return <section className="map-table" data-dim={tracing && !active || undefined} style={style} aria-label={title}>
    <button type="button" className="map-heading" style={{ top: headerTop, height: HEADER }} title={title} onClick={center}>
      <strong>{node.title}</strong>
      {node.subtitle && <span>{node.subtitle}</span>}
    </button>
    <div style={{ position: "relative", top: -top }}>
      {visibleFields(table, view).map(slot => <Field key={slot.row.id} slot={slot} title={title} active={active} trace={trace}
        selected={selected} detail={zoom >= 1.25} onSelect={onSelect} onOpen={onOpen} />)}
    </div>
    {paged(node) && height - FOOTER < bottom && <div className="map-page" style={{ top: height - FOOTER - top, height: FOOTER }}>
      <button type="button" disabled={!node.offset} onClick={() => onPage(node.id, -1)}><ChevronLeft />{tr("record-map-previous")}</button>
      <button type="button" disabled={!node.hasNext} onClick={() => onPage(node.id, 1)}>{tr("record-map-next")}<ChevronRight /></button>
    </div>}
  </section>;
}

export function RecordMapCanvas({ graph, camera: initial, selected, onSelect, onOpen, onPage, onCameraChange }: RecordMapCanvasProps) {
  const anchor = useRef<ReturnType<typeof selectionAnchor>>(initial?.anchor ?? null);
  const rootAnchor = useRef(initial?.anchor);
  const remember = useCallback(({ x, y, zoom }: MapCamera) => {
    onCameraChange({ x, y, zoom, anchor: rootAnchor.current });
  }, [onCameraChange]);
  const { stage, size, camera, move, keyboard } = useMapCamera(initial, remember);
  const overview = !!camera && camera.zoom < OVERVIEW;
  const [result, setResult] = useState(selected);
  const layout = useMemo(() => layoutGraph(graph, overview), [graph, overview]);
  const trace = useMemo(() => traceInputs(layout, selected, result), [layout, selected, result]);
  const paths = useMemo(() => mapWires(layout, trace, overview), [layout, trace, overview]);
  const paging = useRef<{ id: string; offset: number } | null>(null);
  const opening = useRef<string | null>(null);
  const firstView = useRef(true);

  useLayoutEffect(() => {
    if (!size.width || !size.height || !layout.root) return;
    const end = selected !== null ? layout.ends.get(selected) : undefined;
    const next = selectionAnchor(layout, selected);
    let adjusted = camera ? reanchor(camera, anchor.current, next, size) : centerOn(end?.table ?? layout.root, size, end?.field);
    if (camera && !anchor.current && !layout.tables.some(t => intersects(t, viewport(camera, size)))) {
      adjusted = centerOn(end?.table ?? layout.root, size, end?.field);
    }
    if (opening.current && opening.current === selected && end?.field.row.open === "collapse") {
      if (!overview) adjusted = revealSource(layout, opening.current, adjusted, size);
      opening.current = null;
    }
    if (paging.current) {
      const request = paging.current;
      const page = layout.tables.find(t => t.node.id === request.id);
      if (!page || request.offset !== (page.node.offset ?? 0)) {
        paging.current = null;
        if (page && !overview) adjusted = centerOn(page, size);
      }
    }
    const changed = anchor.current?.id !== next?.id;
    anchor.current = next;
    rootAnchor.current = end?.table === layout.root ? next ?? undefined : undefined;
    if (adjusted !== camera) move(adjusted, true);
    else if (changed) remember(adjusted);
  }, [layout, selected, size, camera, move, remember]);

  useLayoutEffect(() => {
    if (!firstView.current || !camera || !stage.current) return;
    firstView.current = false;
    // Keep focus on a switch or navigation button if the user moved there during the read.
    if (document.activeElement !== stage.current.closest('[role="dialog"]')) return;
    const field = stage.current.querySelector<HTMLButtonElement>('.map-field-main[aria-pressed="true"]');
    (field ?? stage.current).focus({ preventScroll: true });
  }, [camera, stage]);

  const select = useCallback((id: string | null) => {
    if (id === null || selected === null || result === null || !traceInputs(layout, result).rows.has(id)) setResult(id);
    onSelect(id);
    opening.current = id && layout.ends.get(id)?.field.row.open === "expand" ? id : null;
    if (opening.current) onOpen(opening.current);
  }, [selected, result, layout, onSelect, onOpen]);

  function page(id: string, direction: -1 | 1) {
    const node = graph.nodes.find(n => n.id === id);
    paging.current = { id, offset: node?.offset ?? 0 };
    onPage(id, direction);
  }

  function center(table = layout.root) {
    const end = selected !== null ? layout.ends.get(selected) : undefined;
    // In the overview each table has just its header. Resolve the real slot
    // before entering detail to avoid centering a tall table on an empty area.
    const actual = overview ? layoutGraph(graph) : layout;
    const target = actual.tables.find(item => item.node.id === table?.node.id);
    const field = end && table === end.table ? actual.ends.get(end.field.row.id)?.field : undefined;
    anchor.current = selectionAnchor(actual, selected);
    move(centerOn(target, size, field), true);
  }
  const view = camera && size.width && size.height ? viewport(camera, size) : null;
  const centerLabel = tr("record-map-center");
  return <div className="record-map-stage" ref={stage} role="group" aria-label={tr("record-map-canvas")} tabIndex={0}
    onClick={event => { if (event.target === event.currentTarget) select(null); }}
    onFocusCapture={event => {
      // The window includes a few rows outside the visible area. Bring a
      // keyboard target into view without making this a scrolling container.
      if (!camera || !view || !event.currentTarget.contains(event.target) || !event.target.matches("button:focus-visible")) return;
      const bounds = event.currentTarget.getBoundingClientRect(), button = event.target.getBoundingClientRect();
      const top = bounds.top + (event.target.closest(".map-field") ? HEADER * camera.zoom : 0);
      const dx = Math.min(button.left - bounds.left, 0) + Math.max(button.right - bounds.right, 0);
      const dy = Math.min(button.top - top, 0) + Math.max(button.bottom - bounds.bottom, 0);
      if ((dx || dy) && bounds.width && bounds.height) move({
        zoom: camera.zoom, x: camera.x + dx * view.width / bounds.width, y: camera.y + dy * view.height / bounds.height,
      });
    }}
    onKeyDown={event => {
      if (!event.currentTarget.contains(event.target as Node) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "0") center();
      else if (!keyboard(event.key)) return;
      event.currentTarget.focus({ preventScroll: true });
      event.preventDefault();
      event.stopPropagation();
    }}>
    {camera && view && <>
      <Curves paths={paths} view={view} tracing={trace.rows.size > 0} />
      {layout.tables.map(table => intersects(table, view) &&
        <Table key={table.node.id} table={table} view={view} zoom={camera.zoom} trace={trace} selected={selected}
          center={() => center(table)} onSelect={select} onOpen={onOpen} onPage={page} />)}
      <button type="button" className="map-center" aria-label={centerLabel} title={centerLabel} onClick={() => center()}>
        <LocateFixed />
      </button>
    </>}
  </div>;
}
