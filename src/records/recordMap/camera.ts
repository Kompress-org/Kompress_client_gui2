import type { MapCamera, MapGraph } from "./canvasTypes.ts";
import {
  HEADER, OVERVIEW, centerOn, intersects, layoutGraph, reanchor, selectionAnchor, viewport,
  type Box, type Layout, type Point, type Size, type TableBox,
} from "./layout.ts";

// Retain at most the two layouts of the current graph. Most sessions never need the second.
export function graphLayouts(graph: MapGraph) {
  let fields: Layout | undefined, titles: Layout | undefined;
  return (overview: boolean) => overview ? (titles ??= layoutGraph(graph, true)) : (fields ??= layoutGraph(graph));
}

export const inOverview = (camera: MapCamera) => camera.overview ?? camera.zoom < OVERVIEW;
export const nextOverview = (overview: boolean, zoom: number) => overview ? zoom < 0.76 : zoom <= 0.68;

export function tableBounds(table: TableBox, overview: boolean, zoom: number): Box {
  if (!overview) return table;
  const height = 30 / zoom;
  return { x: table.x, y: table.y + (table.height - height) / 2, width: table.width, height };
}

/** Reflow follows the selected field from the live camera. Only an untouched
 * saved view may fall back to centering if the full graph no longer covers it. */
export function cameraForGraph(layout: Layout, size: Size, selected: string | null, live: MapCamera | null,
  before: ReturnType<typeof selectionAnchor>, restore: MapCamera | null, partial = false) {
  const end = selected !== null ? layout.ends.get(selected) : undefined;
  const table = end?.table ?? layout.root;
  if (!live) return centerOn(table, size, end?.field);
  if (restore === live) {
    const view = viewport(live, size), overview = inOverview(live);
    if (!layout.tables.some(t => intersects(tableBounds(t, overview, live.zoom), view))) {
      if (partial) return null;
      if (overview && table) return { ...live, x: table.x + table.width / 2, y: table.y + table.height / 2 };
      return centerOn(table, size, end?.field);
    }
  }
  return reanchor(live, before, selectionAnchor(layout, selected));
}

export function layerSize(size: Size, pixelRatio: number) {
  // 25% on each side, capped at two extra megapixels of backing storage.
  // Bound transient upscaling too, especially on high-density displays.
  const pixels = size.width * size.height * Math.max(1, pixelRatio) ** 2;
  const factor = Math.min(1.5, Math.sqrt(1 + 2_000_000 / Math.max(1, pixels)));
  return { width: size.width * factor, height: size.height * factor, maxScale: factor };
}

/** The CSS origin and both cameras share the viewport center. */
export function layerTransform(base: MapCamera, live: MapCamera) {
  return { x: (base.x - live.x) * live.zoom, y: (base.y - live.y) * live.zoom, scale: live.zoom / base.zoom };
}

export function needsRender(base: MapCamera, live: MapCamera, size: Size, layer: ReturnType<typeof layerSize>) {
  const { x, y, scale } = layerTransform(base, live);
  return scale < 2 / 3 || scale > layer.maxScale ||
    size.width + Math.abs(x) * 2 > layer.width * scale ||
    size.height + Math.abs(y) * 2 > layer.height * scale ||
    (live.zoom >= 1.25) !== (base.zoom >= 1.25);
}

/** Change layout around the point under the wheel or pinch midpoint. In a gap,
 * keep the nearest visible edge where it was instead of jumping to the root. */
export function cameraAtLevel(base: MapCamera, camera: MapCamera, pointer: Point, size: Size, layouts: ReturnType<typeof graphLayouts>): MapCamera {
  const previous = inOverview(base), overview = nextOverview(previous, camera.zoom);
  if (overview === previous) return camera;
  const from = layouts(previous), to = layouts(overview);
  const point = { x: camera.x + pointer.x / camera.zoom, y: camera.y + pointer.y / camera.zoom };
  const view = viewport(camera, size);
  let nearest: TableBox | undefined, distance = Infinity;
  for (const table of from.tables) {
    const box = tableBounds(table, previous, base.zoom);
    if (!intersects(box, view)) continue;
    const dx = Math.max(0, table.x - point.x, point.x - table.x - table.width);
    const dy = Math.max(0, box.y - point.y, point.y - box.y - box.height);
    if (dx * dx + dy * dy < distance) {
      nearest = table;
      distance = dx * dx + dy * dy;
      if (!distance) break;
    }
  }
  const next = to.tables.find(t => t.node.id === nearest?.node.id);
  if (!nearest || !next) return { ...camera, overview };
  // Title buttons stay 30 CSS pixels tall even at the smallest zoom. Preserve
  // the relative position within the hovered table as its rows appear/disappear.
  const oldHeight = overview ? nearest.height : 30 / base.zoom;
  const newHeight = overview ? 30 / camera.zoom : next.height;
  const oldCenter = nearest.y + nearest.height / 2;
  const offset = Math.max(-0.5, Math.min(0.5, (point.y - oldCenter) / oldHeight));
  return {
    zoom: camera.zoom, overview, x: camera.x + (next.x - nearest.x),
    y: camera.y + (next.y + next.height / 2 - oldCenter) + offset * (newHeight - oldHeight),
  };
}

/** Bounds come from the painted layer in client pixels, which can include a
 * magnifier outside the map. Pan only as far as the focused control requires. */
export function focusCamera(camera: MapCamera, size: Size, stage: Box, target: Box, field: boolean) {
  if (!stage.width || !stage.height || !size.width || !size.height) return camera;
  const sx = stage.width / size.width * camera.zoom, sy = stage.height / size.height * camera.zoom;
  const top = stage.y + (field ? HEADER * sy : 0);
  const dx = Math.min(target.x - stage.x, 0) + Math.max(target.x + target.width - stage.x - stage.width, 0);
  const dy = Math.min(target.y - top, 0) + Math.max(target.y + target.height - stage.y - stage.height, 0);
  return dx || dy ? { ...camera, x: camera.x + dx / sx, y: camera.y + dy / sy } : camera;
}
