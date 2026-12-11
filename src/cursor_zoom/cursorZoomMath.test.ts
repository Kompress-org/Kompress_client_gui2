import assert from "node:assert/strict";
import test from "node:test";
import {
  clampPoint,
  clampScale,
  clampTranslate,
  contentPoint,
  DEFAULT_CURSOR_ZOOM_PREFERENCES,
  edgePanVelocity,
  focalTranslate,
  nearestZoomLevel,
  parseCursorZoomPreferences,
  rescaleTranslate,
  serializeCursorZoomPreferences,
  stepEdgePan,
  stepZoomLevel,
  toPanzoomOffset,
  zoomPercent,
  type Point,
} from "./cursorZoomMath.ts";

const viewport = { width: 1000, height: 800 };

function screenOf(content: Point, translate: Point, scale: number): Point {
  return { x: content.x * scale + translate.x, y: content.y * scale + translate.y };
}

function covers(translate: Point, scale: number) {
  // The scaled layer must start at or before the left/top edge and end at or after the right/bottom edge.
  assert.ok(translate.x <= 1e-9 && translate.y <= 1e-9, `translate ${JSON.stringify(translate)} exposes the top/left`);
  assert.ok(translate.x + viewport.width * scale >= viewport.width - 1e-9, "exposes the right edge");
  assert.ok(translate.y + viewport.height * scale >= viewport.height - 1e-9, "exposes the bottom edge");
}

test("magnifying keeps the content under the focal point in place", () => {
  for (const scale of [1.5, 2, 3, 4]) {
    const focus = { x: 321, y: 456 };
    const translate = focalTranslate(focus, viewport, scale);
    assert.deepEqual(contentPoint(focus, translate, scale), focus);
    covers(translate, scale);
  }
});

test("focal points at and beyond the edges never expose dead space", () => {
  const scale = 3;
  assert.deepEqual(focalTranslate({ x: 0, y: 0 }, viewport, scale), { x: 0, y: 0 });
  assert.deepEqual(focalTranslate({ x: 1000, y: 800 }, viewport, scale), { x: -2000, y: -1600 });
  const outside = focalTranslate({ x: -50, y: 5000 }, viewport, scale);
  assert.deepEqual(outside, { x: 0, y: -1600 });
  covers(outside, scale);
});

test("translates are clamped to the covering range", () => {
  assert.deepEqual(clampTranslate({ x: 40, y: -9999 }, viewport, 2), { x: 0, y: -800 });
  assert.deepEqual(clampTranslate({ x: -300, y: -200 }, viewport, 2), { x: -300, y: -200 });
  assert.deepEqual(clampTranslate({ x: Number.NaN, y: 10 }, viewport, 2), { x: 0, y: 0 });
});

test("follow mode maps the pointer across the whole viewport", () => {
  const scale = 2.5;
  // Every pointer position shows exactly the element it points at unmagnified, so edges are reachable.
  for (const pointer of [{ x: 0, y: 0 }, { x: 500, y: 400 }, { x: 1000, y: 800 }, { x: 10, y: 790 }]) {
    const translate = focalTranslate(pointer, viewport, scale);
    assert.deepEqual(contentPoint(pointer, translate, scale), pointer);
    covers(translate, scale);
  }
  // Moving the pointer right pans the layer left.
  assert.ok(focalTranslate({ x: 600, y: 400 }, viewport, scale).x < focalTranslate({ x: 500, y: 400 }, viewport, scale).x);
});

test("rescaling keeps the pointed-at content under the pointer", () => {
  const focus = { x: 400, y: 300 };
  const before = focalTranslate({ x: 700, y: 500 }, viewport, 2);
  const target = contentPoint(focus, before, 2);
  const after = rescaleTranslate(focus, before, 2, 3, viewport);
  const drawn = screenOf(target, after, 3);
  assert.ok(Math.abs(drawn.x - focus.x) < 1e-9 && Math.abs(drawn.y - focus.y) < 1e-9);
  covers(after, 3);
  covers(rescaleTranslate({ x: 990, y: 790 }, { x: 0, y: 0 }, 2, 1.5, viewport), 1.5);
});

test("anchored mode stays still away from the edges and pans gently at them", () => {
  const scale = 2;
  const anchored = focalTranslate({ x: 500, y: 400 }, viewport, scale);
  assert.deepEqual(edgePanVelocity({ x: 500, y: 400 }, viewport), { x: 0, y: 0 });
  assert.deepEqual(stepEdgePan(anchored, { x: 500, y: 400 }, viewport, scale, 16), anchored);

  const near = edgePanVelocity({ x: 50, y: 400 }, viewport);
  const atEdge = edgePanVelocity({ x: 0, y: 400 }, viewport);
  assert.ok(near.x > 0 && atEdge.x > near.x, "deeper into the band pans faster");
  assert.ok(edgePanVelocity({ x: 1000, y: 800 }, viewport).x < 0);
  assert.ok(edgePanVelocity({ x: 1000, y: 800 }, viewport).y < 0);

  const panned = stepEdgePan(anchored, { x: 0, y: 400 }, viewport, scale, 100);
  assert.ok(panned.x > anchored.x);
  assert.equal(panned.y, anchored.y);
  // Holding at an edge stops at the edge instead of drifting past it.
  let translate = anchored;
  for (let frame = 0; frame < 500; frame += 1) translate = stepEdgePan(translate, { x: 0, y: 0 }, viewport, scale, 16);
  assert.deepEqual(translate, { x: 0, y: 0 });
});

test("zoom levels step, snap and clamp", () => {
  assert.equal(stepZoomLevel(2, 1), 2.5);
  assert.equal(stepZoomLevel(2, -1), 1.5);
  assert.equal(stepZoomLevel(3, 1), 4);
  assert.equal(stepZoomLevel(4, 1), 4);
  assert.equal(stepZoomLevel(1.5, -1), 1.5);
  assert.equal(stepZoomLevel(2.2, 1), 2.5);
  assert.equal(stepZoomLevel(2.2, -1), 2);
  assert.equal(clampScale(10), 4);
  assert.equal(clampScale(1), 1.5);
  assert.equal(clampScale("nope"), 2);
  assert.equal(nearestZoomLevel(3.4), 3);
  assert.equal(nearestZoomLevel(3.6), 4);
  assert.equal(zoomPercent(2.5), 250);
});

test("points fall back to the viewport centre", () => {
  assert.deepEqual(clampPoint(null, viewport), { x: 500, y: 400 });
  assert.deepEqual(clampPoint({ x: Number.NaN, y: 1 }, viewport), { x: 500, y: 400 });
  assert.deepEqual(clampPoint({ x: -5, y: 900 }, viewport), { x: 0, y: 800 });
});

test("preferences parse with defaults and round-trip", () => {
  assert.deepEqual(parseCursorZoomPreferences(null), DEFAULT_CURSOR_ZOOM_PREFERENCES);
  assert.deepEqual(parseCursorZoomPreferences("{not json"), DEFAULT_CURSOR_ZOOM_PREFERENCES);
  assert.deepEqual(parseCursorZoomPreferences('{"defaultScale":3,"followCursor":false}'), { defaultScale: 3, followCursor: false });
  assert.deepEqual(parseCursorZoomPreferences({ defaultScale: 2.6, followCursor: "yes" }), { defaultScale: 2.5, followCursor: true });
  assert.deepEqual(parseCursorZoomPreferences({ defaultScale: 99 }), { defaultScale: 4, followCursor: true });
  const preferences = { defaultScale: 1.5, followCursor: false };
  assert.deepEqual(parseCursorZoomPreferences(serializeCursorZoomPreferences(preferences)), preferences);
});

test("Panzoom offsets are in unscaled pixels", () => {
  assert.deepEqual(toPanzoomOffset({ x: -400, y: -200 }, 2), { x: -200, y: -100 });
});
