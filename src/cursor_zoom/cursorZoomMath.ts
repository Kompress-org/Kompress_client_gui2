// Pure geometry for the cursor magnifier. No DOM, no imports: everything here is unit tested.
//
// The magnified layer is transformed with `transform-origin: 0 0` as `translate(t) scale(s)`,
// so a content point `p` is drawn at screen point `p * s + t`. A translate is valid when the
// scaled layer still covers the whole viewport: `viewport * (1 - s) <= t <= 0` on each axis.

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

/** Every step is exactly 50 % of the original size, so Alt+Z and Alt+Shift+Z move in even increments. */
export const ZOOM_LEVELS = [1.5, 2, 2.5, 3, 3.5, 4] as const;
export const MIN_ZOOM_SCALE = ZOOM_LEVELS[0];
export const MAX_ZOOM_SCALE = ZOOM_LEVELS[ZOOM_LEVELS.length - 1];
export const DEFAULT_ZOOM_SCALE = 2;

const EPSILON = 1e-6;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function finite(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(number) ? number : null;
}

/** Any scale, clamped into the supported range; unusable input falls back to the default. */
export function clampScale(scale: unknown): number {
  const value = finite(scale);
  return value === null ? DEFAULT_ZOOM_SCALE : clamp(value, MIN_ZOOM_SCALE, MAX_ZOOM_SCALE);
}

/** The supported level closest to `scale`. */
export function nearestZoomLevel(scale: unknown): number {
  const value = clampScale(scale);
  return ZOOM_LEVELS.reduce((best, level) => Math.abs(level - value) < Math.abs(best - value) ? level : best, ZOOM_LEVELS[0]);
}

/** The next supported level above (`1`) or below (`-1`) `scale`, stopping at the range ends. */
export function stepZoomLevel(scale: unknown, direction: 1 | -1): number {
  const value = clampScale(scale);
  if (direction > 0) return ZOOM_LEVELS.find((level) => level > value + EPSILON) ?? MAX_ZOOM_SCALE;
  return [...ZOOM_LEVELS].reverse().find((level) => level < value - EPSILON) ?? MIN_ZOOM_SCALE;
}

export type MagnifierState = { active: boolean; scale: number };

/**
 * Alt+Z (`1`) and Alt+Shift+Z (`-1`). Alt+Z starts at the default level, then adds 50 % per press
 * up to the maximum. Alt+Shift+Z removes 50 % per press and exits from the minimum; while
 * magnification is off it changes nothing.
 */
export function progressiveZoom(state: MagnifierState, defaultScale: number, direction: 1 | -1): MagnifierState {
  if (!state.active) return direction > 0 ? { active: true, scale: nearestZoomLevel(defaultScale) } : state;
  if (direction < 0 && clampScale(state.scale) <= MIN_ZOOM_SCALE + EPSILON) return { active: false, scale: state.scale };
  return { active: true, scale: stepZoomLevel(state.scale, direction) };
}

export function zoomPercent(scale: number): number {
  return Math.round(scale * 100);
}

export function viewportCenter(viewport: Size): Point {
  return { x: viewport.width / 2, y: viewport.height / 2 };
}

/** Keeps a screen point inside the viewport; a missing or broken point becomes the centre. */
export function clampPoint(point: Point | null | undefined, viewport: Size): Point {
  const x = finite(point?.x);
  const y = finite(point?.y);
  if (x === null || y === null) return viewportCenter(viewport);
  return { x: clamp(x, 0, viewport.width), y: clamp(y, 0, viewport.height) };
}

function clampAxis(value: number, size: number, scale: number) {
  const limit = size * (1 - scale);
  // `+ 0` turns -0 into 0 so callers can compare translates structurally.
  return clamp(value, Math.min(0, limit), Math.max(0, limit)) + 0;
}

/** The closest translate that leaves no empty space between the scaled layer and the viewport edges. */
export function clampTranslate(translate: Point, viewport: Size, scale: number): Point {
  return {
    x: clampAxis(finite(translate.x) ?? 0, viewport.width, scale),
    y: clampAxis(finite(translate.y) ?? 0, viewport.height, scale),
  };
}

/**
 * Magnifies around `focus`: the content under that screen point stays under it.
 *
 * Applied continuously to the pointer this is the follow mode: the pointer always sits on the
 * same element it would at 100 %, and moving it to an edge reveals that edge of the screen.
 */
export function focalTranslate(focus: Point, viewport: Size, scale: number): Point {
  const point = clampPoint(focus, viewport);
  return clampTranslate({ x: point.x * (1 - scale), y: point.y * (1 - scale) }, viewport, scale);
}

/** The content point drawn at `screen`. */
export function contentPoint(screen: Point, translate: Point, scale: number): Point {
  return { x: (screen.x - translate.x) / scale, y: (screen.y - translate.y) / scale };
}

/** Changes the scale while the content under `focus` stays put (as far as the edges allow). */
export function rescaleTranslate(focus: Point, translate: Point, fromScale: number, toScale: number, viewport: Size): Point {
  const point = clampPoint(focus, viewport);
  const content = contentPoint(point, translate, fromScale);
  return clampTranslate({ x: point.x - content.x * toScale, y: point.y - content.y * toScale }, viewport, toScale);
}

export type EdgePanOptions = {
  /** Width of the edge band, in screen pixels, that starts panning. */
  margin: number;
  /** Pan speed, in screen pixels per second, with the pointer right at the edge. */
  maxSpeed: number;
};

export const DEFAULT_EDGE_PAN: EdgePanOptions = { margin: 56, maxSpeed: 900 };

function edgeAxis(position: number, size: number, options: EdgePanOptions) {
  const margin = Math.min(options.margin, size * 0.15);
  if (margin <= 0) return 0;
  // Eased so the first pixels into the band pan gently.
  const speed = (depth: number) => options.maxSpeed * clamp(depth / margin, 0, 1) ** 2;
  if (position < margin) return speed(margin - position);
  if (position > size - margin) return -speed(position - (size - margin));
  return 0;
}

/**
 * Anchored mode pans only when the pointer is held in a band along a viewport edge.
 * Positive values move the layer right/down, revealing content to the left/top.
 */
export function edgePanVelocity(pointer: Point, viewport: Size, options: EdgePanOptions = DEFAULT_EDGE_PAN): Point {
  return { x: edgeAxis(pointer.x, viewport.width, options), y: edgeAxis(pointer.y, viewport.height, options) };
}

/** One frame of anchored edge panning. */
export function stepEdgePan(translate: Point, pointer: Point, viewport: Size, scale: number, elapsedMs: number, options: EdgePanOptions = DEFAULT_EDGE_PAN): Point {
  const velocity = edgePanVelocity(pointer, viewport, options);
  const seconds = Math.max(0, elapsedMs) / 1000;
  return clampTranslate({ x: translate.x + velocity.x * seconds, y: translate.y + velocity.y * seconds }, viewport, scale);
}

export function samePoint(a: Point, b: Point, tolerance = 0.01): boolean {
  return Math.abs(a.x - b.x) <= tolerance && Math.abs(a.y - b.y) <= tolerance;
}

/** Panzoom writes `scale(s) translate(x, y)`, which applies its translate in unscaled pixels. */
export function toPanzoomOffset(translate: Point, scale: number): Point {
  return { x: translate.x / scale, y: translate.y / scale };
}

export type CursorZoomPreferences = {
  defaultScale: number;
  /** `true`: the view follows the pointer. `false`: it stays anchored where magnification began. */
  followCursor: boolean;
};

export const DEFAULT_CURSOR_ZOOM_PREFERENCES: CursorZoomPreferences = { defaultScale: DEFAULT_ZOOM_SCALE, followCursor: true };

/** Reads stored preferences (a JSON string or an object), keeping each valid field and defaulting the rest. */
export function parseCursorZoomPreferences(raw: unknown): CursorZoomPreferences {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try { value = JSON.parse(raw); } catch { value = null; }
  }
  const record = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return {
    defaultScale: finite(record.defaultScale) === null ? DEFAULT_CURSOR_ZOOM_PREFERENCES.defaultScale : nearestZoomLevel(record.defaultScale),
    followCursor: typeof record.followCursor === "boolean" ? record.followCursor : DEFAULT_CURSOR_ZOOM_PREFERENCES.followCursor,
  };
}

export function serializeCursorZoomPreferences(preferences: CursorZoomPreferences): string {
  return JSON.stringify({ defaultScale: nearestZoomLevel(preferences.defaultScale), followCursor: preferences.followCursor });
}
