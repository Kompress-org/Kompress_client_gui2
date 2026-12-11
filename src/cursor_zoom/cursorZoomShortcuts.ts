import { accumulateWheel, wheelPixels } from "@/cursor_zoom/cursorZoomKeys";
import { lastPointer, useCursorZoom } from "@/cursor_zoom/cursorZoomStore";
import { actionIn } from "@/shared/keybindings/keybindings";

const EDITABLE_SELECTOR = "input, textarea, select, [contenteditable]:not([contenteditable='false']), .cm-content";

function isEditable(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(EDITABLE_SELECTOR);
}

/** A press that types a character into a focused field, which a shortcut must not take over. */
function typesIntoField(event: KeyboardEvent): boolean {
  return !event.ctrlKey && !event.altKey && !event.metaKey && [...event.key].length === 1 && isEditable(event.target);
}

function consume(event: Event) {
  event.preventDefault();
  event.stopImmediatePropagation();
}

export type CursorZoomShortcutOptions = {
  /** Runs after `magnify` magnified or zoomed in, with the pointer it focused on. */
  onZoomIn?: (pointer: { x: number; y: number }) => void;
};

/**
 * Global magnifier shortcuts, bound in [keybindings.tauri] (`magnify`) and [keybindings.magnify].
 * Listening on `window` in the capture phase runs before the app keymap and before Radix's Escape
 * handling (document, capture), so `exit` leaves the magnifier without also closing a dialog or
 * popover underneath, and the keys work over inputs, dialogs and the canvas alike.
 */
export function installCursorZoomShortcuts(target: Window, options: CursorZoomShortcutOptions = {}): () => void {
  let wheelTotal = 0;

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    const zoom = useCursorZoom.getState();
    // While off, only `magnify` is listened for; the magnify mode's keys stay with the rest of the app.
    const action = zoom.active ? actionIn(event, "magnify", "tauri") : actionIn(event, "tauri");
    const handled = action === "magnify"
      || (zoom.active && (action === "magnify_in" || action === "magnify_out" || action === "exit"));
    // Chords and function keys work from fields too. A bare character keeps typing there.
    if (!handled || typesIntoField(event)) return;
    consume(event);
    // Held keys do not repeat a magnify or zoom-out press, so one press is always exactly one step.
    if (action === "magnify") {
      if (event.repeat) return;
      const pointer = lastPointer();
      zoom.zoomIn(pointer);
      options.onZoomIn?.(pointer);
    } else if (action === "magnify_in") {
      zoom.stepScale(1);
    } else if (action === "magnify_out") {
      if (!event.repeat) zoom.zoomOut();
    } else {
      zoom.deactivate();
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
