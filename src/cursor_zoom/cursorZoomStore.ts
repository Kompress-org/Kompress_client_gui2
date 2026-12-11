import { create } from "zustand";
import {
  clampScale,
  nearestZoomLevel,
  progressiveZoom,
  parseCursorZoomPreferences,
  serializeCursorZoomPreferences,
  stepZoomLevel,
  type CursorZoomPreferences,
  type Point,
} from "@/cursor_zoom/cursorZoomMath";

const STORAGE_KEY = "app:cursor-zoom";

function loadPreferences(): CursorZoomPreferences {
  try {
    return parseCursorZoomPreferences(localStorage.getItem(STORAGE_KEY));
  } catch {
    return parseCursorZoomPreferences(null);
  }
}

function savePreferences(preferences: CursorZoomPreferences) {
  try {
    localStorage.setItem(STORAGE_KEY, serializeCursorZoomPreferences(preferences));
  } catch {}
}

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
  /** Alt+Z: magnifies at `anchor`, or zooms in another 50 % while magnified. */
  zoomIn: (anchor: Point) => void;
  /** Alt+Shift+Z: zooms out 50 %, exiting from the lowest level. Returns `false` while off. */
  zoomOut: () => boolean;
  setDefaultScale: (scale: number) => void;
  setFollowCursor: (followCursor: boolean) => void;
};

const initialPreferences = loadPreferences();

export const useCursorZoom = create<CursorZoomState>((set, get) => ({
  ...initialPreferences,
  active: false,
  scale: initialPreferences.defaultScale,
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
  setDefaultScale: (scale) => {
    set({ defaultScale: nearestZoomLevel(scale) });
    savePreferences(get());
  },
  setFollowCursor: (followCursor) => {
    set({ followCursor });
    savePreferences(get());
  },
}));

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
