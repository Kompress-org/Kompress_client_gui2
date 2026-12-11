// Wheel input for the magnifier. Its keyboard shortcuts come from the app keymap
// ([keybindings.tauri] and [keybindings.magnify]); this covers only what is not a keybinding.

/** Holding Shift freezes follow panning. A held modifier, not a keybinding. */
export const CURSOR_ZOOM_FREEZE_LABEL = "Shift";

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
