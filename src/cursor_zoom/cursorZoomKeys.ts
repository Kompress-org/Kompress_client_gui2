// Key matching for the magnifier shortcuts. Pure, so it is unit tested alongside the zoom math.

/** Shown in help, the command palette, the HUD and settings. */
export const CURSOR_ZOOM_TOGGLE_LABEL = "Alt+Z";
export const CURSOR_ZOOM_OUT_LABEL = "Alt+Shift+Z";
export const CURSOR_ZOOM_EXIT_LABEL = "Esc";
export const CURSOR_ZOOM_STEP_LABEL = "+ / −";
export const CURSOR_ZOOM_WHEEL_LABEL = "Alt/Ctrl + Wheel";
export const CURSOR_ZOOM_FREEZE_LABEL = "Shift";

type KeyLike = Pick<KeyboardEvent, "code" | "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey">;

/**
 * Alt+Z across layouts: matches when the key produces `z`/`Z` (covering QWERTY and SK/CS/HU QWERTZ),
 * and falls back to physical `KeyZ` when Option/Alt produces a non-ASCII symbol (e.g. `Ω` on macOS)
 * without falsely triggering on QWERTZ `Alt+Y` (`code: "KeyZ", key: "y"`).
 */
function isAltZ(event: KeyLike, shift: boolean): boolean {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey !== shift) return false;
  const lowerKey = event.key.toLowerCase();
  if (lowerKey === "z") return true;
  return event.code === "KeyZ" && !/^[a-z]$/.test(lowerKey);
}

/** Alt+Z: magnifies, or zooms in another 50 % while magnified. */
export function isCursorZoomToggle(event: KeyLike): boolean {
  return isAltZ(event, false);
}

/** Alt+Shift+Z (macOS Option+Shift+Z): zooms out 50 %, exiting from the lowest level. */
export function isCursorZoomOut(event: KeyLike): boolean {
  return isAltZ(event, true);
}

export function isCursorZoomExit(event: KeyLike): boolean {
  return event.key === "Escape" && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
}

/** `+`/`=` zooms in and `-` zooms out; modifier chords are left to the rest of the app. */
export function cursorZoomStepDirection(event: KeyLike): 1 | -1 | 0 {
  if (event.altKey || event.ctrlKey || event.metaKey) return 0;
  if (event.key === "+" || event.key === "=") return 1;
  if (event.key === "-" || event.key === "−") return -1;
  return 0;
}

const WHEEL_LINE_PX = 16;
const WHEEL_PAGE_PX = 400;
/** Accumulated wheel distance per zoom step, so trackpads do not race through the levels. */
export const WHEEL_STEP_PX = 60;

/** Wheel distance in pixels, whatever unit the device reported. */
export function wheelPixels(deltaY: number, deltaMode: number): number {
  if (deltaMode === 1) return deltaY * WHEEL_LINE_PX;
  if (deltaMode === 2) return deltaY * WHEEL_PAGE_PX;
  return deltaY;
}

/**
 * Adds a wheel event to the running total and returns the zoom step it completes, if any.
 * Wheel up (negative delta) zooms in.
 */
export function accumulateWheel(total: number, pixels: number): { total: number; direction: 1 | -1 | 0 } {
  // Changing direction starts over, so reversing reacts immediately.
  const next = Math.sign(total) !== 0 && Math.sign(total) !== Math.sign(pixels) ? pixels : total + pixels;
  if (Math.abs(next) < WHEEL_STEP_PX) return { total: next, direction: 0 };
  return { total: 0, direction: next < 0 ? 1 : -1 };
}
