import assert from "node:assert/strict";
import test from "node:test";
import type { MapGraph, MapNode } from "./canvasTypes.ts";
import {
  centerOn, intersects, layoutGraph, mapWires, moveCamera, reanchor, revealSource, selectionAnchor,
  traceInputs, viewport, visibleFields,
} from "./layout.ts";

function node(id: string, ...fields: string[]): MapNode {
  return { id, title: id, rows: fields.map(name => ({ id: name, label: name })) };
}

const items = Array.from({ length: 10 }, (_, i) => "item" + i);
const order: MapGraph = {
  rootId: "order",
  nodes: [node("order", "total"), node("tax", "baseA", "baseB"), node("groupA", ...items.slice(0, 6)),
    node("groupB", ...items.slice(6)), node("product", "quantity", "price", "unrelated")],
  edges: [
    { from: "baseA", to: "total" }, { from: "baseB", to: "total" },
    ...items.map((from, i) => ({ from, to: i < 6 ? "baseA" : "baseB" })),
    { from: "quantity", to: "item2" }, { from: "price", to: "item2" },
  ],
};

test("ten child rows feed two subtotals and one result through bundled curves", () => {
  const layout = layoutGraph(order);
  const trace = traceInputs(layout, "total");
  assert.ok(items.every(id => trace.rows.has(id)));
  assert.equal(trace.rows.has("unrelated"), false);
  const wires = mapWires(layout, trace, false);
  assert.equal(wires.length, 4);
  assert.equal(wires.every(wire => wire.active), true);
  assert.equal(wires.filter(wire => wire.path.includes("V")).length, 4);
  const oneGroup = traceInputs(layout, "baseB", "total");
  assert.deepEqual(oneGroup.rows, new Set(["total", "baseB", ...items.slice(6)]));
  const oneRow = traceInputs(layout, "item2", "total");
  assert.deepEqual(oneRow.rows, new Set(["quantity", "price", "item2", "baseA", "total"]));
  assert.equal(mapWires(layout, oneRow, false).filter(wire => wire.active).length, 3);
  assert.deepEqual(traceInputs(layout, "price", "total").rows, new Set(["price", "item2", "baseA", "total"]));
});

test("cycles and absent endpoints terminate without inventing a source", () => {
  const layout = layoutGraph({
    rootId: "a", nodes: [node("a", "x", "y"), node("b", "z")],
    edges: [{ from: "x", to: "y" }, { from: "y", to: "z" }, { from: "z", to: "x" },
      { from: "x", to: "x" }, { from: "missing", to: "x" }],
  });
  assert.deepEqual(traceInputs(layout, "x", "z").rows, new Set(["x", "y", "z"]));
  assert.equal(traceInputs(layout, "missing").tables.size, 0);
  assert.equal(mapWires(layout, traceInputs(layout, null), true).length, 2);
});

test("table dimensions follow fields and paging without overlapping other tables", () => {
  const layout = layoutGraph(order);
  const a = layout.tables.find(t => t.node.id === "groupA")!;
  const b = layout.tables.find(t => t.node.id === "groupB")!;
  assert.ok(a.height > b.height);
  assert.ok(a.x < layout.root!.x);
  for (const table of layout.tables) for (const other of layout.tables) {
    if (table !== other) assert.equal(intersects(table, other), false);
  }
  const paged = layoutGraph({ rootId: "a", nodes: [{ ...node("a", "a".repeat(90)), hasNext: true }], edges: [] });
  assert.ok(paged.root!.height > layout.root!.height);
  assert.ok(paged.root!.width > layout.root!.width);
});

test("zoom and pinch keep the world point under the moving fingers even at scale limits", () => {
  const initial = { x: -47, y: 82, zoom: 1.4 }, before = { x: 120, y: -70 }, after = { x: 80, y: 20 };
  for (const factor of [0.01, 0.8, 1, 200]) {
    const next = moveCamera(initial, factor, before, after);
    for (const axis of ["x", "y"] as const) {
      const expected = initial[axis] + before[axis] / initial.zoom;
      const actual = next[axis] + after[axis] / next.zoom;
      assert.ok(Math.abs(expected - actual) < 1e-8);
    }
  }
});

test("tall tables window fields and keep the selected slot anchored through formulas and overview", () => {
  const root = node("tall", ...Array.from({ length: 148 }, (_, i) => String(i)));
  const graph = { rootId: root.id, nodes: [root], edges: [] };
  const full = layoutGraph(graph), summary = layoutGraph(graph, true);
  const formula = layoutGraph({ ...graph, nodes: [{ ...root, rows: root.rows.map(row => ({ ...row, formula: "A + B" })) }] });
  const selected = "143", size = { width: 390, height: 540 };
  const camera = centerOn(full.root, size, full.ends.get(selected)?.field);
  const visible = visibleFields(full.root!, viewport(camera, size));
  assert.ok(visible.length < 24 && visible.some(f => f.row.id === selected));
  assert.ok(summary.root!.height < 48);
  for (const layout of [formula, summary]) {
    const old = selectionAnchor(full, selected)!, next = selectionAnchor(layout, selected)!;
    const adjusted = reanchor(camera, old, next);
    assert.equal(next.y - adjusted.y, old.y - camera.y);
  }
  const compact = reanchor({ ...camera, zoom: 0.6 }, selectionAnchor(full, null), selectionAnchor(summary, null), size);
  assert.ok(intersects(viewport(compact, size), summary.root!));
});

test("expanding an offscreen input reveals both tables without moving a visible branch", () => {
  const layout = layoutGraph(order);
  const size = { width: 360, height: 640 };
  const start = centerOn(layout.root, size);
  const source = layout.tables.find(t => t.node.id === "tax")!;
  assert.equal(intersects(source, viewport(start, size)), false);
  const moved = revealSource(layout, "total", start, size);
  assert.ok(intersects(source, viewport(moved, size)));
  assert.ok(intersects(layout.root!, viewport(moved, size)));
  assert.equal(revealSource(layout, "total", moved, size), moved);
});

test("different projections of one contributor page have separate rails and traces", () => {
  const layout = layoutGraph({
    rootId: "order",
    nodes: [node("order", "net", "tax"), node("items", "net1", "tax1", "net2", "tax2")],
    edges: [{ from: "net1", to: "net" }, { from: "net2", to: "net" },
      { from: "tax1", to: "tax" }, { from: "tax2", to: "tax" }],
  });
  const trace = traceInputs(layout, "tax");
  assert.deepEqual(trace.rows, new Set(["tax", "tax1", "tax2"]));
  const wires = mapWires(layout, trace, false);
  assert.equal(wires.length, 2);
  assert.notEqual(wires[0].path.match(/H[^M]+/)?.[0], wires[1].path.match(/H[^M]+/)?.[0]);
  assert.equal(wires.filter(wire => wire.active).length, 1);
});
