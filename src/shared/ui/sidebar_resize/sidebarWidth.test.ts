import assert from "node:assert/strict";
import test from "node:test";
import {
  SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH, clampSidebarWidth, maxSidebarWidth, parseSidebarWidth, sidebarWidthCss, sidebarWidthForKey,
} from "./sidebarWidth.ts";

test("sidebar width stays within its bounds", () => {
  assert.equal(clampSidebarWidth(18), 18);
  assert.equal(clampSidebarWidth(-5), SIDEBAR_MIN_WIDTH);
  assert.equal(clampSidebarWidth(500), SIDEBAR_MAX_WIDTH);
  assert.equal(clampSidebarWidth(28, 24), 24);
});

test("sidebar never takes more than half the window", () => {
  assert.equal(maxSidebarWidth(1920, 16), SIDEBAR_MAX_WIDTH);
  assert.equal(maxSidebarWidth(800, 16), 25);
  assert.equal(maxSidebarWidth(1600, 32), 25);
  assert.equal(maxSidebarWidth(100, 16), SIDEBAR_MIN_WIDTH);
});

test("sidebar border keys resize towards the arrow", () => {
  assert.equal(sidebarWidthForKey("ArrowRight", 15, 30, "left"), 16);
  assert.equal(sidebarWidthForKey("ArrowLeft", 15, 30, "left"), 14);
  assert.equal(sidebarWidthForKey("ArrowRight", 15, 30, "right"), 14);
  assert.equal(sidebarWidthForKey("ArrowLeft", 15, 30, "right"), 16);
  assert.equal(sidebarWidthForKey("ArrowRight", 25, 25, "left"), 25);
  assert.equal(sidebarWidthForKey("Home", 15, 25, "left"), SIDEBAR_MIN_WIDTH);
  assert.equal(sidebarWidthForKey("End", 15, 25, "left"), 25);
  assert.equal(sidebarWidthForKey("Enter", 15, 25, "left"), undefined);
  assert.equal(sidebarWidthForKey("a", 15, 25, "left"), undefined);
});

test("a saved sidebar width is validated", () => {
  assert.equal(parseSidebarWidth("17.5"), 17.5);
  assert.equal(parseSidebarWidth("2"), SIDEBAR_MIN_WIDTH);
  assert.equal(parseSidebarWidth("900"), SIDEBAR_MAX_WIDTH);
  for (const raw of [null, "", " ", "wide", "NaN", "Infinity"]) assert.equal(parseSidebarWidth(raw), null);
});

test("sidebar width css falls back to the default width", () => {
  assert.equal(sidebarWidthCss(null), "min(clamp(200px, 12.5rem, 320px), 50vw)");
  assert.equal(sidebarWidthCss(18), "min(18rem, 50vw)");
});
