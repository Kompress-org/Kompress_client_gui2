import {
  accumulateWheel,
  cursorZoomStepDirection,
  isCursorZoomExit,
  isCursorZoomOut,
  isCursorZoomToggle,
  wheelPixels,
} from "@/cursor_zoom/cursorZoomKeys";
import { lastPointer, useCursorZoom } from "@/cursor_zoom/cursorZoomStore";

const EDITABLE_SELECTOR = "input, textarea, select, [contenteditable]:not([contenteditable='false']), .cm-content";

function isEditable(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(EDITABLE_SELECTOR);
}

function consume(event: Event) {
  event.preventDefault();
  event.stopImmediatePropagation();
}

export type CursorZoomShortcutOptions = {
  /** Runs after Alt+Z magnified or zoomed in, with the pointer it focused on. */
  onZoomIn?: (pointer: { x: number; y: number }) => void;
};

/**
 * Global magnifier shortcuts. Listening on `window` in the capture phase runs before the app
 * keymap and before Radix's Escape handling (document, capture), so Escape leaves the magnifier
 * without also closing a dialog or popover underneath.
 */
export function installCursorZoomShortcuts(target: Window, options: CursorZoomShortcutOptions = {}): () => void {
  let wheelTotal = 0;

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    // Alt+Z works from inputs and grid cells too: it never types anything. Held keys do not
    // repeat, so one press is always exactly one 50 % step.
    if (isCursorZoomToggle(event)) {
      consume(event);
      if (event.repeat) return;
      const pointer = lastPointer();
      useCursorZoom.getState().zoomIn(pointer);
      options.onZoomIn?.(pointer);
      return;
    }
    const zoom = useCursorZoom.getState();
    // Alt+Shift+Z is left alone while magnification is off.
    if (!zoom.active) return;
    if (isCursorZoomOut(event)) {
      consume(event);
      if (!event.repeat) zoom.zoomOut();
      return;
    }
    if (isCursorZoomExit(event)) {
      consume(event);
      zoom.deactivate();
      return;
    }
    const direction = cursorZoomStepDirection(event);
    if (direction !== 0 && !isEditable(event.target)) {
      consume(event);
      zoom.stepScale(direction);
    }
  };

  const onWheel = (event: WheelEvent) => {
    const zoom = useCursorZoom.getState();
    if (!zoom.active || !(event.altKey || event.ctrlKey)) return;
    // Also stops the webview's own Ctrl+wheel page zoom while magnified.
    consume(event);
    const result = accumulateWheel(wheelTotal, wheelPixels(event.deltaY, event.deltaMode));
    wheelTotal = result.total;
    if (result.direction !== 0) zoom.stepScale(result.direction);
  };

  target.addEventListener("keydown", onKeyDown, { capture: true });
  target.addEventListener("wheel", onWheel, { capture: true, passive: false });
  return () => {
    target.removeEventListener("keydown", onKeyDown, { capture: true });
    target.removeEventListener("wheel", onWheel, { capture: true });
  };
}
