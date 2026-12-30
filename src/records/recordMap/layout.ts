import type { MapCamera, MapGraph, MapNode, MapRow } from "./canvasTypes.ts";

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Box = Point & Size;
export type FieldSlot = { row: MapRow; top: number; height: number };
export type TableBox = Box & { node: MapNode; fields: FieldSlot[] };
type End = { table: TableBox; field: FieldSlot };
export type Connection = { from: End; to: End };
export type Layout = {
  root?: TableBox;
  tables: TableBox[];
  ends: Map<string, End>;
  inputs: Map<string, string[]>;
  connections: Connection[];
};

export const HEADER = 38;
export const FOOTER = 36;
const GUTTER = 98;
const GAP = 64;
export const OVERVIEW = 0.72;

export function paged(node: MapNode) {
  return !!node.hasNext || !!node.offset;
}

// Keep slots independent of the camera and focus. No text measurement or per-field DOM reads.
function measure(node: MapNode, overview: boolean): TableBox {
  let width = node.title.length * 9 + 104;
  let height = HEADER;
  const fields: FieldSlot[] = [];
  for (const row of node.rows) {
    width = Math.max(width, 124 + row.label.length * 8 + (row.open ? 32 : 0));
    const size = overview ? 0 : 34 + (row.formula || row.detail ? 18 : 0) + (row.status ? 18 : 0);
    fields.push({ row, top: overview ? 0 : height, height: overview ? HEADER : size });
    height += size;
  }
  if (!overview && paged(node)) height += FOOTER;
  return { node, fields, width: Math.min(380, Math.max(218, width)), height, x: 0, y: 0 };
}

/** Shortest distance from the open table, with inputs at left and outputs at right.
 * Each table occupies one slot even for cycles and diamonds. */
export function layoutGraph(graph: MapGraph, overview = false): Layout {
  const tables = graph.nodes.map(node => measure(node, overview));
  const root = tables.find(t => t.node.id === graph.rootId) ?? tables[0];
  const ends = new Map<string, End>();
  const inputs = new Map<string, string[]>();
  const connections: Connection[] = [];
  const neighbors = new Map<TableBox, Array<{ table: TableBox; direction: number; offset: number }>>();
  for (const table of tables) {
    neighbors.set(table, []);
    for (const field of table.fields) ends.set(field.row.id, { field, table });
  }
  for (const { from, to } of graph.edges) {
    const source = ends.get(from), target = ends.get(to);
    if (!source || !target) continue;
    const sources = inputs.get(to) ?? [];
    sources.push(from);
    inputs.set(to, sources);
    if (source.table !== target.table) {
      const offset = rowY(source) - rowY(target);
      neighbors.get(source.table)!.push({ table: target.table, direction: 1, offset });
      neighbors.get(target.table)!.push({ table: source.table, direction: -1, offset: -offset });
    }
    connections.push({ from: source, to: target });
  }

  const queue = root ? [root] : [];
  const layers = new Map<TableBox, number>();
  const anchors = new Map<TableBox, { parent: TableBox; offset: number }>();
  if (root) layers.set(root, 0);
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i], layer = layers.get(current)!;
    for (const { table, direction, offset } of neighbors.get(current)!) {
      if (layers.has(table)) continue;
      layers.set(table, layer + (Math.sign(layer) || direction));
      anchors.set(table, { parent: current, offset });
      queue.push(table);
    }
  }

  const columns = new Map<number, TableBox[]>();
  for (const table of tables) {
    const layer = layers.get(table) ?? 1;
    const column = columns.get(layer) ?? [];
    column.push(table);
    columns.set(layer, column);
  }
  const place = (column: TableBox[], x: number) => {
    // Keep a branch close to the fields that introduced it even on tall forms.
    const desired = (table: TableBox) => {
      const anchor = anchors.get(table);
      return anchor ? anchor.parent.y + anchor.offset + (x < 0 ? -42 : 42) : -table.height / 2;
    };
    column.sort((a, b) => desired(a) - desired(b));
    let bottom = -Infinity;
    let drift = 0;
    for (const table of column) {
      table.x = x - table.width / 2;
      table.y = Math.max(bottom, desired(table));
      drift += table.y - desired(table);
      bottom = table.y + table.height + GAP;
    }
    for (const table of column) table.y -= drift / column.length;
  };
  if (root) {
    place([root], 0);
    for (const direction of [-1, 1]) {
      let x = root.width / 2;
      for (let i = direction; columns.has(i); i += direction) {
        const column = columns.get(i)!;
        const width = Math.max(...column.map(table => table.width));
        place(column, direction * (x + GUTTER + width / 2));
        x += width + GUTTER;
      }
    }
  }
  return { root, tables, ends, inputs, connections };
}

export function traceInputs(layout: Layout, selected: string | null, result = selected) {
  const rows = new Set<string>();
  const tables = new Set<TableBox>();
  if (selected !== null && layout.ends.has(selected)) rows.add(selected);
  // Set iteration visits appended inputs once, including self-references and feedback loops.
  for (const id of rows) {
    tables.add(layout.ends.get(id)!.table);
    for (const source of layout.inputs.get(id) ?? []) rows.add(source);
  }
  // When drilling into one contributor, retain one shortest path back to the
  // original result. Traversing its inputs again would light up all siblings.
  if (selected !== null && result !== null && selected !== result && rows.size && layout.ends.has(result)) {
    const next = new Map<string, string>();
    const queue = new Set([result]);
    for (const target of queue) {
      if (target === selected) break;
      for (const input of layout.inputs.get(target) ?? []) {
        if (queue.has(input)) continue;
        queue.add(input);
        next.set(input, target);
      }
    }
    for (let id = next.get(selected); id !== undefined; id = next.get(id)) {
      rows.add(id);
      tables.add(layout.ends.get(id)!.table);
    }
  }
  return { rows, tables };
}

export function centerOn(table: TableBox | undefined, size: Size, field?: FieldSlot): MapCamera {
  if (!table) return { x: 0, y: 0, zoom: 1 };
  const zoom = Math.max(OVERVIEW, Math.min(1, (size.width - 32) / table.width));
  const half = Math.min(table.height / 2, Math.max(0, size.height / zoom / 2 - 16));
  const target = field ? field.top + field.height / 2 : half;
  return {
    x: table.x + table.width / 2,
    y: table.y + Math.min(table.height - half, Math.max(half, target)),
    zoom,
  };
}

export function selectionAnchor(layout: Layout, selected: string | null) {
  const end = selected === null ? undefined : layout.ends.get(selected);
  const table = end?.table ?? layout.root;
  if (!table) return null;
  return {
    id: end?.field.row.id ?? table.node.id,
    x: table.x + table.width / 2,
    y: end ? rowY(end) : table.y + HEADER / 2,
  };
}

/** Reflow can reveal formula lines or collapse a tall table to its title.
 * Hold the inspected row under the same point without retaining an old graph. */
export function reanchor(camera: MapCamera, before: ReturnType<typeof selectionAnchor>, after: ReturnType<typeof selectionAnchor>, view?: Size) {
  if (!before || !after || before.id !== after.id || (before.x === after.x && before.y === after.y)) return camera;
  // A collapsed table may have lost thousands of pixels above the viewport.
  // Don't pin the header far offscreen when it is now the only visible part.
  const offscreen = view && camera.zoom < OVERVIEW && Math.abs(camera.y - before.y) * camera.zoom >= view.height / 2;
  return { zoom: camera.zoom, x: camera.x + (after.x - before.x), y: offscreen ? after.y : camera.y + (after.y - before.y) };
}

/** The camera stores the world point at the viewport center. Anchors are screen offsets from that center. */
export function moveCamera(camera: MapCamera, factor: number, before: Point, after = before): MapCamera {
  const zoom = Math.max(0.36, Math.min(2.8, camera.zoom * factor));
  return {
    zoom,
    x: camera.x + before.x / camera.zoom - after.x / zoom,
    y: camera.y + before.y / camera.zoom - after.y / zoom,
  };
}

export function viewport(camera: MapCamera, size: Size): Box {
  const width = size.width / camera.zoom, height = size.height / camera.zoom;
  return { x: camera.x - width / 2, y: camera.y - height / 2, width, height };
}

/** Narrow panes may have no room left of the selected field. Only move when
 * the newly opened input would otherwise be entirely outside the viewport. */
export function revealSource(layout: Layout, id: string, camera: MapCamera, size: Size): MapCamera {
  const link = layout.connections.find(({ from, to }) => from.table !== to.table && to.field.row.id === id);
  if (!link) return camera;
  const { from, to } = link;
  if (intersects({ ...from.table, y: from.table.y + from.field.top, height: from.field.height }, viewport(camera, size))) return camera;
  const dx = Math.abs(from.table.x - to.table.x);
  const dy = Math.abs(rowY(from) - rowY(to));
  return {
    x: (from.table.x + from.table.width / 2 + to.table.x + to.table.width / 2) / 2,
    y: (rowY(from) + rowY(to)) / 2,
    zoom: Math.max(OVERVIEW, Math.min(camera.zoom, size.width / (dx + 140), size.height / (dy + 120))),
  };
}

export function intersects(a: Box, b: Box) {
  return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
}

export function visibleFields(table: TableBox, view: Box) {
  const start = view.y - table.y - 64, end = start + view.height + 128;
  let lo = 0, hi = table.fields.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1, slot = table.fields[mid];
    if (slot.top + slot.height < start) lo = mid + 1;
    else hi = mid;
  }
  let stop = lo;
  while (stop < table.fields.length && table.fields[stop].top <= end) stop++;
  return table.fields.slice(lo, stop);
}

export type Trace = ReturnType<typeof traceInputs>;
export type Wire = { bounds: Box; path: string; arrow: string; active: boolean };

function rowY({ field, table }: End) {
  return table.y + field.top + field.height / 2;
}

/** One curved stem per destination and source table. A rail joins the members of
 * a contributor page without drawing an arrow through every other record. */
export function mapWires(layout: Layout, trace: Trace, overview: boolean): Wire[] {
  const groups = new Map<TableBox, Map<TableBox | FieldSlot, Connection[]>>();
  for (const link of layout.connections) {
    const { from, to } = link;
    if (from.table === to.table && (overview || !trace.rows.has(to.field.row.id))) continue;
    const destinations = groups.get(from.table) ?? new Map<TableBox | FieldSlot, Connection[]>();
    const key = overview ? to.table : to.field;
    const links = destinations.get(key) ?? [];
    links.push(link);
    destinations.set(key, links);
    groups.set(from.table, destinations);
  }

  const paths: Wire[] = [];
  const activeInput = ({ from, to }: Connection) => trace.rows.has(from.field.row.id) && trace.rows.has(to.field.row.id);
  for (const destinations of groups.values()) {
    let rail = 0;
    for (const group of destinations.values()) {
      const active = group.some(activeInput);
      const links = active && !overview ? group.filter(activeInput) : group;
      const { from, to } = links[0], a = from.table, b = to.table;
      const delta = b.x + b.width / 2 - (a.x + a.width / 2);
      const loop = delta === 0;
      const direction = delta < 0 ? -1 : 1;
      const edgeX = a.x + (direction === 1 ? a.width : 0);
      const endX = b.x + (direction === -1 || loop ? b.width : 0);
      const endY = overview ? b.y + b.height / 2 : rowY(to);
      let low = overview ? a.y + a.height / 2 : rowY(from), high = low, x = edgeX, path = "";
      if (!overview && links.length > 1) {
        // Distinct projected columns of the same child page must not share a
        // rail, e.g. net, tax and gross each have their own subtotal.
        x += (12 + 6 * (rail++ % 6)) * direction;
        for (const link of links) {
          const y = rowY(link.from);
          low = Math.min(low, y);
          high = Math.max(high, y);
          path += `M${edgeX},${y}H${x}`;
        }
        path += `M${x},${low}V${high}`;
      }
      const y = (low + high) / 2;
      const bend = loop ? 46 : (endX - x) / 2;
      const c1 = x + bend, c2 = loop ? endX + bend : endX - bend;
      path += `M${x},${y}C${c1},${y} ${c2},${endY} ${endX},${endY}`;
      // Only the curved stem has a tip. Rail branches are not additional destinations.
      // The final control point also handles same-table loops, which arrive from the right.
      const back = Math.sign(c2 - endX) || -direction;
      const arrow = `M${endX},${endY}l${back * 7},${back * -4}v${back * 8}Z`;
      // Include the tip and the non-scaling stroke at minimum zoom in the culling bounds.
      const left = Math.min(edgeX, endX, c1, c2, endX + back * 7) - 3;
      const top = Math.min(low, endY - 4) - 3;
      const bounds = {
        x: left, y: top, width: Math.max(edgeX, endX, c1, c2, endX + back * 7) + 3 - left,
        height: Math.max(high, endY + 4) + 3 - top,
      };
      paths.push({ bounds, path, arrow, active });
    }
  }
  return paths;
}
