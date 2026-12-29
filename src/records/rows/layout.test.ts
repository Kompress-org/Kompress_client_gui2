import assert from "node:assert/strict";
import test from "node:test";
import { changeBounds, rowsLayout, windowBounds, type RowsLayout } from "./layout.ts";
import { recordPaneSelection } from "../panes/workspace.ts";
import type { BuffersSnapshot } from "../buffers.ts";

const single: RowsLayout = { slot: -1, grid: false, canSplit: true };
const split: RowsLayout = { ...single, direction: "vertical", slot: 0 };

test("Rows stays hidden until opened and pauses in Grid", () => {
  for (const layout of [single, split]) {
    assert.equal(rowsLayout(false, layout), undefined);
    assert.equal(rowsLayout(true, { ...layout, grid: true }), undefined);
    assert.ok(rowsLayout(true, layout));
  }
});

test("Rows docks for a single visible form and labels all four split targets", () => {
  assert.deepEqual(rowsLayout(true, single), { position: "docked", keepSource: true });
  assert.deepEqual(rowsLayout(true, { ...single, slot: 1 }), { position: "docked", keepSource: false });
  assert.equal(rowsLayout(true, { ...single, canSplit: false })?.keepSource, false);
  assert.equal(rowsLayout(true, split)?.position, "left");
  assert.equal(rowsLayout(true, { ...split, slot: 1 })?.position, "right");
  assert.equal(rowsLayout(true, { ...split, direction: "horizontal" })?.position, "top");
  assert.equal(rowsLayout(true, { ...split, direction: "horizontal", slot: 1 })?.position, "bottom");
  assert.equal(rowsLayout(true, { ...split, slot: -1 }), undefined);
});

test("opening beside keeps the Rows source until the user chooses the other pane", () => {
  const snapshot: BuffersSnapshot = {
    buffers: [1, 2].map(key => ({ key, profile: "p", table: "Tovar", kept: [] })),
    tabs: [], active: 2, panes: { direction: "vertical", keys: [1, 2] },
  };
  const pending = rowsLayout(true, split)?.keepSource ? ["1"] : [];
  const source = recordPaneSelection(snapshot, "p", pending);
  assert.equal(source.activeRecordBufferKey, "1");
  assert.deepEqual(source.recordPanes?.keys, ["1", "2"]);
  const clicked = recordPaneSelection(snapshot, "p", [...pending, "2"]);
  assert.equal(clicked.activeRecordBufferKey, "2");
});

test("the floating list starts opposite its target and stays within the records area", () => {
  const host = { width: 1200, height: 800 };
  const left = windowBounds(host, 16, "left");
  assert.ok(left.left >= host.width / 2);
  assert.ok(windowBounds(host, 16, "right").left + left.width <= host.width / 2);
  const top = windowBounds(host, 16, "top");
  assert.ok(top.top >= host.height / 2);
  assert.ok(windowBounds(host, 16, "bottom").top + top.height <= host.height / 2);

  const moved = changeBounds(left, "move", -1500, 1000, host, 16);
  assert.equal(moved.left, 0);
  assert.equal(moved.top + moved.height, host.height);
  const resized = changeBounds(moved, "resize", 120, -40, host, 16);
  assert.deepEqual(windowBounds(host, 16, "right", resized), resized);
  assert.equal(resized.width, left.width + 120);
  assert.equal(resized.height, left.height - 40);
  const smaller = windowBounds({ width: 400, height: 300 }, 16, "right", resized);
  assert.deepEqual(smaller, { left: 0, top: 0, width: 400, height: 300 });
});
