import { confirmDiscardUnsavedChanges, hasUnsavedWorkspaceChanges } from "@/shared/utils/unsaved";

/** Calls the Android shell exposes to the page (see `MainActivity.kt`). */
type AndroidShell = {
  setSystemBars(red: number, green: number, blue: number, dark: boolean): void;
  leaveApp?(): void;
};

declare global {
  interface Window {
    KompressAndroid?: AndroidShell;
    /** Asked by the Android shell on every Back press; `true` means the page handled it. */
    __kompressAndroidBack?: (canGoBack: boolean) => boolean;
  }
}

// A visual viewport this much shorter than the layout viewport is covered by an on-screen keyboard,
// not merely by collapsing browser chrome.
const KEYBOARD_MIN_HEIGHT = 120;
// Room kept between a revealed field and the keyboard or the edge of its scroll container.
const REVEAL_MARGIN = 12;
// The keyboard animates in after focus; revealing earlier would measure the old viewport.
const REVEAL_AFTER_FOCUS_MS = 320;
const REVEAL_AFTER_RESIZE_MS = 80;

const NON_TEXT_INPUTS = new Set(["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"]);
const ACTION_ROW_SCOPE = "form, [data-slot='dialog-content'], [data-slot='sheet-content'], [role='dialog']";
const ACTION_ROW = "[data-slot='dialog-footer'], [data-slot='sheet-footer'], [type='submit'], form button:not([type])";
const OPEN_LAYER = "[role='dialog'][data-state='open'], [role='alertdialog'][data-state='open'], [role='menu'][data-state='open'], [role='listbox'][data-state='open']";

/** Whether focusing this element opens an on-screen keyboard. */
export function isTextEntry(element: EventTarget | null): element is HTMLElement {
  if (element instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(element.type) && !element.readOnly && !element.disabled;
  if (element instanceof HTMLTextAreaElement) return !element.readOnly && !element.disabled;
  if (element instanceof HTMLSelectElement) return !element.disabled;
  return element instanceof HTMLElement && element.isContentEditable;
}

/** The part of the layout viewport that is not covered by the keyboard, in client coordinates. */
function visibleBounds() {
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  return { top, bottom: top + (viewport?.height ?? window.innerHeight) };
}

function isScrollContainer(element: HTMLElement) {
  const { overflowY } = getComputedStyle(element);
  return (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") && element.scrollHeight > element.clientHeight + 1;
}

/** The submit button or dialog footer that follows a field, so it can come into view with it. */
function actionRowAfter(field: HTMLElement): HTMLElement | null {
  const scope = field.closest<HTMLElement>(ACTION_ROW_SCOPE);
  if (!scope) return null;
  for (const row of scope.querySelectorAll<HTMLElement>(ACTION_ROW)) {
    if (!row.contains(field) && field.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING) return row;
  }
  return null;
}

/**
 * Scrolls the field's scroll containers until the field sits above the keyboard. The action row
 * after it is brought along when both fit, so a form can be submitted without closing the keyboard.
 */
export function revealField(field: HTMLElement) {
  const view = visibleBounds();
  const rect = field.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return;
  let top = rect.top;
  let bottom = rect.bottom;
  const actions = actionRowAfter(field)?.getBoundingClientRect();
  if (actions && actions.height > 0 && actions.bottom > bottom && actions.bottom - top <= view.bottom - view.top - 2 * REVEAL_MARGIN) {
    bottom = actions.bottom;
  }
  const behavior: ScrollBehavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  for (let node = field.parentElement; node && node !== document.body; node = node.parentElement) {
    if (!isScrollContainer(node)) continue;
    const box = node.getBoundingClientRect();
    const visibleTop = Math.max(box.top, view.top) + REVEAL_MARGIN;
    const visibleBottom = Math.min(box.bottom, view.bottom) - REVEAL_MARGIN;
    // A container that is itself under the keyboard is moved by an outer one instead.
    if (visibleBottom <= visibleTop) continue;
    let delta = 0;
    if (bottom > visibleBottom) delta = Math.min(bottom - visibleBottom, top - visibleTop);
    else if (top < visibleTop) delta = top - visibleTop;
    const next = Math.max(0, Math.min(node.scrollHeight - node.clientHeight, node.scrollTop + delta));
    const applied = next - node.scrollTop;
    if (Math.abs(applied) < 1) continue;
    node.scrollTo({ top: next, behavior });
    top -= applied;
    bottom -= applied;
  }
}

type Orientation = "portrait" | "landscape";

function currentOrientation(): Orientation {
  const type = window.screen.orientation?.type;
  if (type) return type.startsWith("landscape") ? "landscape" : "portrait";
  return window.innerWidth > window.innerHeight ? "landscape" : "portrait";
}

/**
 * Marks `html[data-keyboard="open"]` while an on-screen keyboard is up. Where the keyboard overlays
 * the page (iOS, or browsers ignoring `interactive-widget`), the keyboard-free viewport is published
 * too. Where it resizes the page instead (Android WebView, Chrome), `100dvh` already describes the
 * visible area, so only the marker is set: the page counts as resized by a keyboard while a text field
 * has focus and the layout viewport is clearly shorter than the tallest one seen in this orientation.
 */
function trackKeyboard(coarse: MediaQueryList) {
  const viewport = window.visualViewport;
  const root = document.documentElement;
  // The keyboard leaves the width alone, so a different width (rotation, split screen) starts over.
  const fullHeights = new Map<Orientation, { width: number; height: number }>();
  let published = "";
  return () => {
    const width = Math.round(window.innerWidth);
    const height = Math.round(window.innerHeight);
    const orientation = currentOrientation();
    const known = fullHeights.get(orientation);
    const fullHeight = known && known.width === width ? Math.max(known.height, height) : height;
    fullHeights.set(orientation, { width, height: fullHeight });

    let state = "";
    let overlay: { height: number; offset: number; inset: number } | null = null;
    if (coarse.matches && viewport) {
      const zoomed = (viewport.scale ?? 1) > 1.01;
      const inset = zoomed ? 0 : Math.max(0, Math.round(height - viewport.height - viewport.offsetTop));
      if (inset >= KEYBOARD_MIN_HEIGHT) {
        overlay = { height: Math.round(viewport.height), offset: Math.round(viewport.offsetTop), inset };
        state = `overlay:${overlay.height}:${overlay.offset}:${overlay.inset}`;
      }
    }
    if (!overlay && coarse.matches && isTextEntry(document.activeElement) && fullHeight - height >= KEYBOARD_MIN_HEIGHT) {
      state = "resized";
    }
    if (state === published) return;
    published = state;
    if (overlay) {
      root.style.setProperty("--visual-viewport-height", `${overlay.height}px`);
      root.style.setProperty("--visual-viewport-top", `${overlay.offset}px`);
      root.style.setProperty("--keyboard-inset", `${overlay.inset}px`);
    } else {
      root.style.removeProperty("--visual-viewport-height");
      root.style.removeProperty("--visual-viewport-top");
      root.style.removeProperty("--keyboard-inset");
    }
    if (state) root.dataset.keyboard = "open";
    else delete root.dataset.keyboard;
  };
}

// Page-level Back steps (leave edit mode, close a panel), newest first.
const androidBackHandlers: Array<() => boolean> = [];

/**
 * Lets a page undo its own state on Android Back before the app navigates away. The handler returns
 * `true` when it handled the press. Handlers registered later are asked first; the returned function
 * unregisters this one.
 */
export function registerAndroidBackHandler(handler: () => boolean): () => void {
  const entry = () => handler();
  androidBackHandlers.push(entry);
  return () => {
    const index = androidBackHandlers.indexOf(entry);
    if (index >= 0) androidBackHandlers.splice(index, 1);
  };
}

/** Lets the Android Back button close the topmost dialog, search panel, menu, or page state before leaving. */
function handleAndroidBack(canGoBack: boolean): boolean {
  if (document.querySelector(OPEN_LAYER)) {
    const target = document.activeElement instanceof HTMLElement ? document.activeElement : document.body;
    target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
    return true;
  }
  const searchBackdrop = document.querySelector<HTMLButtonElement>(".record-search-backdrop");
  if (searchBackdrop) {
    searchBackdrop.click();
    return true;
  }
  for (const handler of [...androidBackHandlers].reverse()) {
    if (handler()) return true;
  }
  if (canGoBack) {
    void confirmDiscardUnsavedChanges().then((leave) => { if (leave) window.history.back(); });
    return true;
  }
  if (hasUnsavedWorkspaceChanges()) {
    void confirmDiscardUnsavedChanges().then((leave) => { if (leave) window.KompressAndroid?.leaveApp?.(); });
    return true;
  }
  return false;
}

/** Keeps the Android status and navigation bars in the page's background color. */
function syncAndroidSystemBars(shell: AndroidShell) {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  let sent = "";
  const sync = () => {
    if (!context) return;
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = "#000";
    context.fillStyle = getComputedStyle(document.body).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
    const dark = document.documentElement.classList.contains("dark");
    const next = `${red},${green},${blue},${dark}`;
    if (next === sent) return;
    sent = next;
    try { shell.setSystemBars(red, green, blue, dark); } catch {}
  };
  const observer = new MutationObserver(sync);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
  sync();
  return () => observer.disconnect();
}

/** Installs the phone-specific viewport behavior; returns its cleanup. */
export function installMobileViewport(): () => void {
  const coarse = window.matchMedia("(pointer: coarse)");
  const viewport = window.visualViewport;
  const syncKeyboard = trackKeyboard(coarse);
  let revealTimer = 0;
  let keyboardFrame = 0;

  const scheduleReveal = (delay: number) => {
    window.clearTimeout(revealTimer);
    revealTimer = window.setTimeout(() => {
      const active = document.activeElement;
      if (coarse.matches && isTextEntry(active)) revealField(active);
    }, delay);
  };
  // Focus moving between two fields passes through `body`; checking a frame later avoids a flicker.
  const syncKeyboardSoon = () => {
    window.cancelAnimationFrame(keyboardFrame);
    keyboardFrame = window.requestAnimationFrame(syncKeyboard);
  };
  const onFocusIn = (event: FocusEvent) => {
    syncKeyboardSoon();
    if (coarse.matches && isTextEntry(event.target)) scheduleReveal(REVEAL_AFTER_FOCUS_MS);
  };
  // The keyboard can also reopen for a field that kept focus, which fires no focus event.
  const onResize = () => {
    syncKeyboard();
    if (coarse.matches && isTextEntry(document.activeElement)) scheduleReveal(REVEAL_AFTER_RESIZE_MS);
  };

  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", syncKeyboardSoon);
  window.addEventListener("resize", onResize);
  viewport?.addEventListener("resize", onResize);
  viewport?.addEventListener("scroll", syncKeyboard);
  syncKeyboard();

  const shell = window.KompressAndroid;
  const stopSystemBars = shell ? syncAndroidSystemBars(shell) : undefined;
  window.__kompressAndroidBack = handleAndroidBack;

  return () => {
    window.clearTimeout(revealTimer);
    window.cancelAnimationFrame(keyboardFrame);
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", syncKeyboardSoon);
    window.removeEventListener("resize", onResize);
    viewport?.removeEventListener("resize", onResize);
    viewport?.removeEventListener("scroll", syncKeyboard);
    stopSystemBars?.();
    if (window.__kompressAndroidBack === handleAndroidBack) delete window.__kompressAndroidBack;
  };
}
