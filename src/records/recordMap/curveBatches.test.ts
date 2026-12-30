import assert from "node:assert/strict";
import test from "node:test";
import { batchCurves, visibleCurves } from "./curveBatches.ts";
import { layoutGraph, mapWires, traceInputs, type Wire } from "./layout.ts";

function wire(x: number, y: number, width: number, active = false): Wire {
  const end = x + width;
  return {
    bounds: { x, y: y - 4, width, height: 8 }, active,
    path: `M${x},${y}C${x + 4},${y} ${end - 4},${y} ${end},${y}`,
    arrow: `M${end},${y}l-7,4v-8Z`,
  };
}

test("nearby curves batch in groups of 32 with every tip and highlights last", () => {
  const wires = Array.from({ length: 65 }, (_, i) => wire(12, 10 + i, 80));
  const traced = wire(12, 25, 80, true);
  const batches = batchCurves([traced, ...wires]);
  assert.deepEqual(batches.map(batch => batch.count), [32, 32, 1, 1]);
  assert.deepEqual(batches.map(batch => batch.active), [false, false, false, true]);
  const ordered = [...wires, traced];
  assert.equal(batches.map(batch => batch.strokes).join(""), ordered.map(w => w.path).join(""));
  assert.equal(batches.map(batch => batch.arrows).join(""), ordered.map(w => w.arrow).join(""));
});

test("spatial batches cull distant curves and retain crossings with both endpoints offscreen", () => {
  const crossing = wire(-1200, 60, 2400);
  const traced = wire(-1200, 70, 2400, true);
  const batches = batchCurves([wire(-1200, 60, 50), traced, crossing, wire(1100, 61, 100)]);
  const visible = visibleCurves(batches, { x: -10, y: 58, width: 20, height: 20 });
  assert.deepEqual(visible.map(batch => batch.strokes), [crossing.path, traced.path]);
  assert.equal(visibleCurves(batches, { x: 50, y: -500, width: 50, height: 50 }).length, 0);
});

test("rightward and leftward stems and same-table loops each have one filled arrow", () => {
  const layout = layoutGraph({
    rootId: "a",
    nodes: [
      { id: "a", title: "A", rows: ["sum", "x", "y"].map(id => ({ id, label: id })) },
      { id: "b", title: "B", rows: [{ id: "item", label: "Item" }] },
    ],
    edges: [{ from: "x", to: "item" }, { from: "y", to: "item" },
      { from: "item", to: "sum" }, { from: "x", to: "sum" }],
  });
  const wires = mapWires(layout, traceInputs(layout, "sum"), false);
  assert.equal(wires.length, 3);
  const rail = wires.find(w => w.path.includes("V"))!;
  assert.ok(rail.arrow.includes("l-7,4v-8Z"));
  assert.equal(wires.filter(w => w.arrow.includes("l7,-4v8Z")).length, 2);
  for (const { arrow, path } of wires) {
    assert.equal(arrow.split("Z").length, 2);
    assert.ok(arrow.startsWith("M" + path.slice(path.lastIndexOf(" ") + 1) + "l"));
  }
});

test("coincident endpoints keep direction on reverse connections and self loops", () => {
  const layout = layoutGraph({
    rootId: "a",
    nodes: ["a", "b"].map(id => ({ id, title: id, rows: [{ id, label: id }] })),
    edges: [{ from: "a", to: "b" }, { from: "b", to: "a" }, { from: "a", to: "a" }],
  });
  const [a, b] = layout.tables;
  b.x = a.x + a.width;
  b.y = a.y;
  const wires = mapWires(layout, traceInputs(layout, "a"), false);
  const sharedX = b.x, sharedY = b.y + b.fields[0].top + b.fields[0].height / 2;
  const point = `${sharedX},${sharedY}`;
  const collapsed = wires.filter(w => w.path === `M${point}C${point} ${point} ${point}`);
  assert.equal(collapsed.length, 2);
  assert.ok(collapsed.some(w => w.arrow.endsWith("l-7,4v-8Z")));
  assert.ok(collapsed.some(w => w.arrow.endsWith("l7,-4v8Z")));
  const self = wires.find(w => !collapsed.includes(w))!;
  assert.ok(self.arrow.endsWith("l7,-4v8Z"));
  const visible = visibleCurves(batchCurves(collapsed), { x: sharedX + 6, y: sharedY - 4, width: 1, height: 8 });
  assert.ok(visible.some(batch => batch.arrows.includes("l7,-4v8Z")));
});
