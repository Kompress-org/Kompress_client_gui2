import { create } from "zustand";
import {
  clampScale,
  DEFAULT_CURSOR_ZOOM_PREFERENCES,
  progressiveZoom,
  parseCursorZoomPreferences,
  stepZoomLevel,
  type CursorZoomPreferences,
  type Point,
} from "@/cursor_zoom/cursorZoomMath";

type CursorZoomState = CursorZoomPreferences & {
  active: boolean;
  scale: number;
  /** Screen point where magnification began. */
  anchor: Point | null;
  activate: (anchor: Point) => void;
  deactivate: () => void;
  toggle: (anchor: Point) => void;
  setScale: (scale: number) => void;
  stepScale: (direction: 1 | -1) => void;
  /** Alt+Z: magnifies at `anchor`, or zooms in another 25 % while magnified. */
  zoomIn: (anchor: Point) => void;
  /** Alt+Shift+Z: zooms out 25 %, exiting from the lowest level. Returns `false` while off. */
  zoomOut: () => boolean;
  /** Applies preferences read from or saved to config.toml (`gui.magnifier_*`). */
  hydratePreferences: (preferences: Partial<CursorZoomPreferences>) => void;
  setFollowCursor: (followCursor: boolean) => void;
};

/** Preferences live in config.toml; App and the settings page hydrate them after loading or saving. */
export const useCursorZoom = create<CursorZoomState>((set, get) => ({
  ...DEFAULT_CURSOR_ZOOM_PREFERENCES,
  active: false,
  scale: DEFAULT_CURSOR_ZOOM_PREFERENCES.defaultScale,
  anchor: null,
  activate: (anchor) => set({ active: true, anchor, scale: get().defaultScale }),
  deactivate: () => set({ active: false }),
  toggle: (anchor) => (get().active ? get().deactivate() : get().activate(anchor)),
  setScale: (scale) => set({ scale: clampScale(scale) }),
  stepScale: (direction) => set({ scale: stepZoomLevel(get().scale, direction) }),
  zoomIn: (anchor) => {
    const { active, scale, defaultScale } = get();
    const next = progressiveZoom({ active, scale }, defaultScale, 1);
    set(active ? next : { ...next, anchor });
  },
  zoomOut: () => {
    const { active, scale, defaultScale } = get();
    if (!active) return false;
    set(progressiveZoom({ active, scale }, defaultScale, -1));
    return true;
  },
  hydratePreferences: (preferences) => set(parseCursorZoomPreferences({ ...pick(get()), ...preferences })),
  setFollowCursor: (followCursor) => set({ followCursor }),
}));

function pick({ defaultScale, followCursor }: CursorZoomPreferences): CursorZoomPreferences {
  return { defaultScale, followCursor };
}

let pointer: Point | null = null;

/** The controller records every pointer move so shortcuts can magnify where the user is looking. */
export function rememberPointer(point: Point) {
  pointer = point;
}

/** The last pointer position, or the viewport centre before the pointer has moved. */
export function lastPointer(): Point {
  return pointer ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

export function toggleCursorZoom(anchor: Point = lastPointer()) {
  useCursorZoom.getState().toggle(anchor);
}
