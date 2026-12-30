import assert from "node:assert/strict";
import test from "node:test";
import {
  cameraAtLevel, cameraForGraph, focusCamera, graphLayouts, inOverview, layerSize,
  layerTransform, needsRender, nextOverview, tableBounds,
} from "./camera.ts";
import type { MapCamera, MapGraph } from "./canvasTypes.ts";
import { moveCamera, selectionAnchor, viewport } from "./layout.ts";

function close(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} should equal ${expected}`);
}

const size = { width: 800, height: 400 };
const root = {
  id: "order", title: "Order",
  rows: [{ id: "base", label: "Base" }, { id: "total", label: "Total" }],
};
const order: MapGraph = {
  rootId: root.id,
  nodes: [root, {
    id: "items", title: "Items",
    rows: Array.from({ length: 120 }, (_, i) => ({ id: "item" + i, label: "Item" })),
  }],
  edges: [{ from: "item76", to: "total" }],
};

test("a centered layer transform matches a fresh projection for random camera pairs", () => {
  let seed = 193;
  const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 2 ** 32;
  const point = () => ({ x: random() * 20000 - 10000, y: random() * 20000 - 10000 });
  const camera = () => ({ ...point(), zoom: 0.36 + random() * 2.44 });
  for (let i = 0; i < 250; i++) {
    const base = camera(), next = camera(), world = point();
    const layer = layerSize(size, 1 + random() * 3);
    const before = viewport(base, layer), after = viewport(next, size);
    const delta = layerTransform(base, next);
    const x = (world.x - before.x) * base.zoom - layer.width / 2;
    const y = (world.y - before.y) * base.zoom - layer.height / 2;
    close(size.width / 2 + delta.x + delta.scale * x, (world.x - after.x) * next.zoom);
    close(size.height / 2 + delta.y + delta.scale * y, (world.y - after.y) * next.zoom);
  }
});

test("overscan caps extra device pixels and rebases at coverage, scale and detail boundaries", () => {
  const base = { x: 0, y: 0, zoom: 1 };
  const layer = layerSize(size, 1);
  assert.deepEqual(layer, { width: 1200, height: 600, maxScale: 1.5 });
  const render = (next: Partial<MapCamera>) => needsRender(base, { ...base, ...next }, size, layer);
  assert.equal(render({ x: 200, y: -100 }), false);
  assert.equal(render({ x: -200.01 }), true);
  assert.equal(render({ y: 100.01 }), true);
  assert.equal(render({ zoom: 0.8, x: 100 }), false);
  assert.equal(render({ zoom: 0.8, x: 100.01 }), true);
  assert.equal(render({ zoom: 0.66 }), true);
  assert.equal(render({ zoom: 1.249 }), false);
  assert.equal(render({ zoom: 1.25 }), true);
  const large = { width: 3840, height: 2160 }, dense = layerSize(large, 3);
  assert.ok((dense.width * dense.height - large.width * large.height) * 9 <= 2_000_000.01);
  assert.ok(dense.maxScale > 1 && dense.maxScale < 1.1);
  assert.equal(needsRender(base, { ...base, zoom: 1.1 }, large, dense), true);
});

test("overview hysteresis retains its layout in both directions and caches each graph separately", () => {
  const layouts = graphLayouts(order), fields = layouts(false), titles = layouts(true);
  assert.notEqual(fields, titles);
  let overview = false;
  for (const [zoom, expected] of [[0.69, false], [0.68, true], [0.73, true], [0.76, false], [0.71, false]] as const) {
    overview = nextOverview(overview, zoom);
    assert.equal(overview, expected);
    assert.equal(inOverview({ x: 0, y: 0, zoom, overview }), expected);
    assert.equal(layouts(overview), expected ? titles : fields);
  }
  assert.notEqual(graphLayouts(order)(false), fields);
});

test("rapid overview reversals keep the same point on the hovered non-root table", () => {
  const layouts = graphLayouts(order);
  const fields = layouts(false).tables[1], title = layouts(true).tables[1];
  const p = { x: 148, y: -47 };
  const base = { x: fields.x + 37 - p.x, y: fields.y + 0.74 * fields.height - p.y, zoom: 1 };
  const out = cameraAtLevel(base, moveCamera(base, 0.64, p), p, size, layouts);
  assert.equal(inOverview(out), true);
  const box = tableBounds(title, true, out.zoom);
  close(out.x + p.x / out.zoom, box.x + 37);
  close(out.y + p.y / out.zoom, box.y + box.height * 0.74);
  const back = cameraAtLevel(out, moveCamera(out, 1 / out.zoom, p), p, size, layouts);
  assert.equal(inOverview(back), false);
  close(back.x, base.x);
  close(back.y, base.y);
});

test("pinching a title near its edge uses the visible button even at minimum zoom", () => {
  const layouts = graphLayouts(order);
  const tile = tableBounds(layouts(true).tables[1], true, 0.36);
  const fields = layouts(false).tables[1];
  const start = { x: -70, y: 45 }, end = { x: 54, y: 37 };
  const base = { zoom: 0.36, x: tile.x + 50 - start.x / 0.36, y: tile.y + 0.92 * tile.height - start.y / 0.36 };
  const next = cameraAtLevel(base, moveCamera(base, 2.5, start, end), end, size, layouts);
  close(next.x + end.x / next.zoom, fields.x + 50);
  close(next.y + end.y / next.zoom, fields.y + 0.92 * fields.height);
});

test("an early root waits for a saved branch and never resets intervening navigation", () => {
  const partial = graphLayouts({ rootId: root.id, nodes: [root], edges: [] })(false);
  const full = graphLayouts(order)(false), item = full.tables[1];
  const narrow = { width: 310, height: 320 };
  const saved = { x: item.x + item.width / 2, y: item.y + 100, zoom: 1 };
  assert.equal(cameraForGraph(partial, narrow, null, saved, null, saved, true), null);
  assert.equal(cameraForGraph(full, narrow, null, saved, null, saved), saved);
  const moved = moveCamera(saved, 1, { x: 0, y: 0 }, { x: 72, y: 0 });
  assert.equal(cameraForGraph(partial, narrow, null, moved, null, saved), moved);
  assert.equal(cameraForGraph(partial, narrow, null, saved, null, saved)?.x, 0);
});

test("formula reflow preserves the selected row relative to the live drag", () => {
  const before = graphLayouts(order)(false);
  const after = graphLayouts({
    ...order, nodes: [{ ...root, rows: [{ ...root.rows[0], formula: "A + B" }, root.rows[1]] }, order.nodes[1]],
  })(false);
  const old = selectionAnchor(before, "total")!, next = selectionAnchor(after, "total")!;
  assert.notEqual(old.y, next.y);
  const live = moveCamera({ x: 0, y: 0, zoom: 1 }, 1.15, { x: 53, y: -62 }, { x: 140, y: 77 });
  const adjusted = cameraForGraph(after, size, "total", live, old, null)!;
  close(adjusted.zoom, live.zoom);
  close(next.x - adjusted.x, old.x - live.x);
  close(next.y - adjusted.y, old.y - live.y);
});

test("keyboard focus pans from the live zoom and respects both header and outer magnification", () => {
  const live = { x: 155, y: -37, zoom: 1.5 };
  const stage = { x: 22, y: 11, width: 1600, height: 800 };
  const field = { x: -8, y: 50, width: 120, height: 80 };
  const next = focusCamera(live, size, stage, field, true);
  assert.deepEqual(next, { x: 145, y: -62, zoom: 1.5 });
  assert.equal(focusCamera(live, size, stage, { ...field, x: 30 }, false), live);
  assert.equal(focusCamera(live, size, stage, { ...field, x: 30, y: 140 }, true), live);
});
