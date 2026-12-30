import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Ellipsis, LocateFixed } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import type { MapCamera, MapRow, RecordMapCanvasProps } from "./canvasTypes";
import {
  centerOn, FOOTER, HEADER, intersects, mapWires, paged,
  revealSource, selectionAnchor, traceInputs, viewport, visibleFields, type Box, type FieldSlot, type TableBox, type Trace,
} from "./layout";
import { cameraForGraph, focusCamera, graphLayouts, inOverview, tableBounds } from "./camera";
import { Curves } from "./Curves";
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

type TableProps = Pick<RecordMapCanvasProps, "onSelect" | "onOpen" | "onPage" | "selected"> & {
  table: TableBox; view: Box; zoom: number; overview: boolean; visibleTop: number; trace: Trace; center: () => void;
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

function Table({ table, view, zoom, overview, visibleTop, selected, trace, onSelect, onOpen, onPage, center }: TableProps) {
  const { node, width, height } = table;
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
    left: table.x - view.x, top: table.y - view.y + top, width, height: bottom - top,
  };
  const headerTop = Math.max(0, Math.min(height - HEADER, visibleTop - table.y)) - top;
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

export function RecordMapCanvas({ graph, partial, camera: initial, selected, onSelect, onOpen, onPage, onCameraChange }: RecordMapCanvasProps) {
  const anchor = useRef<ReturnType<typeof selectionAnchor>>(initial?.anchor ?? null);
  const layouts = useMemo(() => graphLayouts(graph), [graph]);
  const source = useRef({ layouts, selected });
  useLayoutEffect(() => { source.current = { layouts, selected }; }, [layouts, selected]);
  const remember = useCallback((next: MapCamera) => {
    const { layouts, selected } = source.current;
    const layout = layouts(inOverview(next));
    const rootField = selected !== null && layout.ends.get(selected)?.table === layout.root;
    onCameraChange({ ...next, anchor: rootField ? selectionAnchor(layout, selected) ?? undefined : undefined });
  }, [onCameraChange]);
  const { stage, layer, size, bounds, camera, current, move, keyboard, paint } = useMapCamera(initial, remember, layouts);
  const overview = !!camera && inOverview(camera);
  const previousOverview = useRef(overview);
  const restore = useRef(initial?.anchor ? null : initial);
  const [result, setResult] = useState(selected);
  const layout = layouts(overview);
  const trace = useMemo(() => traceInputs(layout, selected, result), [layout, selected, result]);
  const paths = useMemo(() => mapWires(layout, trace, overview), [layout, trace, overview]);
  const paging = useRef<{ id: string; offset: number } | null>(null);
  const opening = useRef<string | null>(null);
  const firstView = useRef(true);

  useLayoutEffect(() => {
    if (!size.width || !size.height || !layout.root) return;
    const end = selected !== null ? layout.ends.get(selected) : undefined;
    const next = selectionAnchor(layout, selected);
    const live = current.current;
    const switched = previousOverview.current !== overview;
    previousOverview.current = overview;
    // A zoom-driven switch has already anchored the table under the pointer.
    // Reflow caused by data or formulas instead follows the selected field.
    let adjusted = cameraForGraph(layout, size, selected, live, switched ? null : anchor.current, restore.current, partial);
    if (!adjusted) return;
    restore.current = null;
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
    if (adjusted !== live) move({ ...adjusted, overview });
    else if (changed || switched) remember(adjusted);
  }, [layout, selected, size, partial, overview, current, move, remember]);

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
    const actual = layouts(false);
    const target = actual.tables.find(item => item.node.id === table?.node.id);
    const field = end && table === end.table ? actual.ends.get(end.field.row.id)?.field : undefined;
    anchor.current = selectionAnchor(actual, selected);
    move(centerOn(target, size, field));
  }
  const view = camera && size.width && size.height ? viewport(camera, bounds) : null;
  const centerLabel = tr("record-map-center");
  return <div className="record-map-stage" ref={stage} role="group" aria-label={tr("record-map-canvas")} tabIndex={0}
    onClick={event => { if (event.target === event.currentTarget || event.target === layer.current) select(null); }}
    onFocusCapture={event => {
      // A keyboard target may be in the overscan. Include input queued since
      // the last paint before measuring its position.
      const live = current.current;
      if (!live || !event.currentTarget.contains(event.target) || !event.target.matches("button:focus-visible")) return;
      paint();
      const next = focusCamera(live, size, event.currentTarget.getBoundingClientRect(),
        event.target.getBoundingClientRect(), !!event.target.closest(".map-field"));
      if (next !== live) move(next);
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
      <div className="map-layer" ref={layer} style={{
        left: (size.width - bounds.width) / 2, top: (size.height - bounds.height) / 2,
        width: bounds.width, height: bounds.height,
      }}>
        <Curves paths={paths} view={view} tracing={trace.rows.size > 0} />
        <div style={{ position: "absolute", top: 0, left: 0, zoom: overview ? 1 : camera.zoom }}>
          {layout.tables.map(table => intersects(tableBounds(table, overview, camera.zoom), view) &&
            <Table key={table.node.id} table={table} view={view} zoom={camera.zoom} trace={trace} selected={selected}
              overview={overview} visibleTop={camera.y - size.height / (2 * camera.zoom)}
              center={() => center(table)} onSelect={select} onOpen={onOpen} onPage={page} />)}
        </div>
      </div>
      <button type="button" className="map-center" aria-label={centerLabel} title={centerLabel} onClick={() => center()}>
        <LocateFixed />
      </button>
    </>}
  </div>;
}
