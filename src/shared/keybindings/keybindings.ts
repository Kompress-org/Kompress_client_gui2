import { useEffect } from "react";
import { flushSync } from "react-dom";
import type { KeybindingsSettings } from "@/diagnostics/settings/config";

export type Step = KeybindingsSettings["modes"][string][number]["sequences"][number][number];
type KeyboardInput = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"> & Partial<Pick<KeyboardEvent, "code">>;
type DispatchInput = KeyboardInput & Pick<KeyboardEvent, "defaultPrevented" | "isComposing" | "preventDefault"> & { target: unknown };
export type PendingKeybindings = { pending: Step[]; continuations: Array<{ step: Step; action: string }> };
export type CanvasOutcome = "consumed" | "pending" | "notHandled";
type CanvasLayer = { send: (step: Step) => Promise<CanvasOutcome>; abandon: () => void; first: () => boolean };
type LayerOwner = "keymap" | "canvas";

let configured: KeybindingsSettings = { preset: "default", show_key_hints: true, modes: {}, unavailable: [], issues: [], conflicts: [] };
let pending: Step[] = [];
const registrations: Array<Record<string, () => void>> = [];
const blockers = new Set<() => boolean>();
const unhandledSubscribers = new Set<(event: DispatchInput) => void>();
const subscribers = new Set<(state: PendingKeybindings) => void>();
let canvasLayer: CanvasLayer | undefined;
let pendingOwners: LayerOwner[] = [];
let routingRevision = 0;
let canvasQueue = Promise.resolve();
const EMPTY_PENDING: PendingKeybindings = { pending: [], continuations: [] };
let lastPublishedEmpty = true;
const allKeysCache = new Map<string, string[]>();
const keysForCache = new Map<string, string | undefined>();

export type KeymapMode = "carry_fields" | "confirm" | "general" | "global" | "common" | "nor" | "ins" | "sel" | "tauri" | "command" | "palette" | "picker" | "carry" | "form_search" | "company_completion" | "magnify";
const surfaces: Array<{ modes: KeymapMode[]; text: boolean; root: Element | null }> = [];
const activeModes = (): KeymapMode[] => surfaces.at(-1)?.modes ?? ["general", "global"];

export function pushModes(modes: KeymapMode[], options?: { text?: boolean }): () => void {
  const surface = { modes: [...modes], text: options?.text ?? false,
    root: typeof document === "undefined" ? null : document.activeElement?.closest('[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]') ?? null };
  surfaces.push(surface);
  keysForCache.clear();
  clearRouting();
  notifyGuideSurface();
  return () => {
    const index = surfaces.indexOf(surface);
    if (index < 0) return;
    surfaces.splice(index, 1);
    keysForCache.clear();
    clearRouting();
    notifyGuideSurface();
  };
}

export function useKeymapModes(modes: KeymapMode[], active: boolean, options?: { text?: boolean }) {
  const signature = modes.join(",");
  const text = options?.text ?? false;
  useEffect(() => {
    if (active) return pushModes(signature.split(",") as KeymapMode[], { text });
  }, [signature, active, text]);
}

function candidates(prefix: Step[] = pending) {
  const handlers = Object.assign({}, ...registrations) as Record<string, () => void>;
  const matches: Array<{ action: string; sequence: Step[]; handler: () => void }> = [];
  for (const mode of activeModes()) {
    const modeMatches = (configured.modes[mode] ?? []).flatMap(({ action, sequences }) => typeof handlers[action] === "function"
      ? sequences.filter((sequence) => sequence.length > 0 && startsWith(sequence, prefix)).map((sequence) => ({ action, sequence, handler: handlers[action] }))
      : []);
    if (modeMatches.length === 0) continue;
    if (matches.length === 0) {
      matches.push(...modeMatches);
      if (modeMatches.some((match) => match.sequence.length === prefix.length)) return matches;
      continue;
    }
    // A higher-priority mode already matched this prefix, so lower modes only add non-conflicting continuations.
    for (const match of modeMatches) {
      if (match.sequence.length <= prefix.length) continue;
      if (matches.some((existing) => startsWith(existing.sequence, match.sequence) || startsWith(match.sequence, existing.sequence))) continue;
      matches.push(match);
    }
  }
  return matches;
}

function equal(a: Step, b: Step): boolean {
  return a.key === b.key && a.ctrl === b.ctrl && a.alt === b.alt && a.shift === b.shift && a.meta === b.meta;
}

function startsWith(sequence: Step[], prefix: Step[]): boolean {
  return sequence.length >= prefix.length && prefix.every((step, index) => equal(step, sequence[index]));
}

function snapshot(): PendingKeybindings {
  return {
    pending: pending.map((step) => ({ ...step })),
    continuations: pending.length === 0 ? [] : candidates()
      .filter(({ sequence }) => sequence.length > pending.length && startsWith(sequence, pending))
      .map(({ sequence, action }) => ({ step: { ...sequence[pending.length] }, action })),
  };
}

function publish() {
  if (pending.length === 0) {
    if (lastPublishedEmpty) return;
    lastPublishedEmpty = true;
    for (const subscriber of subscribers) subscriber(EMPTY_PENDING);
    return;
  }
  lastPublishedEmpty = false;
  const current = snapshot();
  for (const subscriber of subscribers) subscriber(current);
}

function clearPending() {
  if (pending.length === 0) return;
  pending = [];
  publish();
}

function clearRouting() {
  routingRevision += 1;
  if (pendingOwners.includes("canvas")) canvasLayer?.abandon();
  pendingOwners = [];
  pending = [];
  publish();
}

export function registerCanvasLayer(layer: CanvasLayer): () => void {
  if (canvasLayer) clearRouting();
  canvasLayer = { ...layer };
  const registration = canvasLayer;
  pendingOwners = pending.length ? ["keymap"] : [];
  return () => {
    if (canvasLayer !== registration) return;
    clearRouting();
    canvasLayer = undefined;
  };
}

export function configureKeybindings(keybindings: KeybindingsSettings | undefined) {
  configured = keybindings ?? { preset: "default", show_key_hints: true, modes: {}, unavailable: [], issues: [], conflicts: [] };
  allKeysCache.clear();
  keysForCache.clear();
  clearRouting();
  notifyGuideSurface();
}

export function registerActions(handlers: Record<string, () => void>): () => void {
  const registration = { ...handlers };
  registrations.push(registration);
  publish();
  notifyGuideSurface();
  return () => {
    const index = registrations.indexOf(registration);
    if (index < 0) return;
    registrations.splice(index, 1);
    if (pending.length && !candidates().length) {
      clearRouting();
      notifyGuideSurface();
      return;
    }
    publish();
    notifyGuideSurface();
  };
}

export type GuideSurface = { modes: string[]; typing: boolean; dialog: boolean; list: boolean; actions: string[] };

const guideSubscribers = new Set<() => void>();
let guideState: GuideSurface = { modes: [], typing: false, dialog: false, list: false, actions: [] };

/** Tells the guide a blocker's condition may have changed; surfaces announce themselves. */
export function notifyGuideSurface(): void {
  if (canvasLayer && [...blockers].some((isBlocked) => isBlocked())) clearRouting();
  for (const subscriber of guideSubscribers) subscriber();
}

/** What dispatchKey would do with the next key. Stable until something changes, for useSyncExternalStore. */
export function guideSurface(): GuideSurface {
  const surface = surfaces.at(-1);
  const active = typeof document === "undefined" ? null : document.activeElement;
  const holder = active?.closest('[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]') ?? null;
  const foreign = holder !== null && holder !== (surface?.root ?? null);
  const role = foreign ? holder.getAttribute("role") : null;
  const handlers = Object.assign({}, ...registrations) as Record<string, unknown>;
  const actions = Object.keys(handlers).filter((action) => typeof handlers[action] === "function").sort();
  const next: GuideSurface = {
    modes: surface?.modes ?? [],
    typing: (surface?.text ?? false) || Boolean(active?.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[data-record-search]')),
    dialog: role === "dialog" || role === "alertdialog" || [...blockers].some((isBlocked) => isBlocked()),
    list: role === "menu" || role === "listbox",
    actions,
  };
  if (JSON.stringify(next) !== JSON.stringify(guideState)) guideState = next;
  return guideState;
}

export function subscribeGuideSurface(subscriber: () => void): () => void {
  guideSubscribers.add(subscriber);
  document.addEventListener("focusin", subscriber);
  document.addEventListener("focusout", subscriber);
  return () => {
    guideSubscribers.delete(subscriber);
    document.removeEventListener("focusin", subscriber);
    document.removeEventListener("focusout", subscriber);
  };
}

export function registerKeymapBlocker(isBlocked: () => boolean): () => void {
  blockers.add(isBlocked);
  if (canvasLayer && isBlocked()) clearRouting();
  return () => { blockers.delete(isBlocked); };
}

export function subscribeUnhandledPlainKeys(subscriber: (event: DispatchInput) => void): () => void {
  unhandledSubscribers.add(subscriber);
  return () => { unhandledSubscribers.delete(subscriber); };
}

function eventStep(event: KeyboardInput): Step | undefined {
  // WebKitGTK reports Shift+Tab as an unidentified key; only its code says it is Tab.
  let key = event.key === "Unidentified" && event.code === "Tab" ? "Tab" : event.key;
  // macOS Option+<letter> types a symbol (Option+Z is "Ω"), so only the physical key names the letter.
  // A key that already reports a letter keeps it, so QWERTZ Alt+Y (code KeyZ) stays Alt+Y. Ctrl+Alt
  // is left alone because Windows reports AltGr that way while typing symbols.
  const physical = event.altKey && !event.ctrlKey && !/^[a-zA-Z]$/.test(key) ? /^Key([A-Z])$/.exec(event.code ?? "") : null;
  if (physical) key = physical[1].toLowerCase();
  if (!key) return;
  if (["Shift", "Control", "Alt", "Meta", "AltGraph"].includes(key)) return;
  const names: Record<string, string> = { Escape: "esc", ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", " ": "space" };
  const modified = event.ctrlKey || event.altKey || event.metaKey;
  const character = [...key].length === 1 && key !== " ";
  return {
    key: character ? (modified ? key.toLowerCase() : key) : (names[key] ?? key.toLowerCase()),
    ctrl: event.ctrlKey, alt: event.altKey, meta: event.metaKey,
    shift: character && !modified ? false : event.shiftKey,
  };
}

const LIST_KEYS = {
  move_next: "ArrowDown", command_autocomplete: "ArrowDown",
  move_previous: "ArrowUp", command_autocomplete_previous: "ArrowUp",
  select: "Enter", exit: "Escape",
};
type ListAction = keyof typeof LIST_KEYS;

export function listAction(event: KeyboardInput, mode: KeymapMode = "picker"): ListAction | undefined {
  const step = eventStep(event);
  if (!step) return;
  return configured.modes[mode]?.find(({ action, sequences }) => action in LIST_KEYS
    && sequences.some((sequence) => sequence.length === 1 && equal(sequence[0], step)))?.action as ListAction | undefined;
}

/** The action this press means in the first of these modes that binds it, for handlers on a focused widget. */
export function actionIn(event: KeyboardInput, ...modes: KeymapMode[]): string | undefined {
  const step = eventStep(event);
  if (!step) return;
  for (const mode of modes) {
    const binding = configured.modes[mode]?.find(({ sequences }) => sequences.some((sequence) => sequence.length === 1 && equal(sequence[0], step)));
    if (binding) return binding.action;
  }
}

/** Translate once to the native key understood by the list widget. */
export function listKey(event: KeyboardInput, mode: KeymapMode = "picker"): string | undefined {
  const action = listAction(event, mode);
  const key = action && LIST_KEYS[action];
  return key === event.key ? undefined : key;
}

/** Whether the active keymap would act on this press, so a widget with its own key handling can step aside. */
export function claimsKey(event: KeyboardInput): boolean {
  const step = eventStep(event);
  if (!step) return false;
  return (pending.length > 0 && step.key === "esc") || candidates([...pending, step]).length > 0;
}

/** For a top-bar pick: focus goes back to the page, so the next letter is a key command, not a type-ahead that switches the pick. */
export function returnFocusToKeymap(event: Event): void {
  event.preventDefault();
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

function closest(target: unknown, selector: string): unknown {
  return target !== null && typeof target === "object" && "closest" in target
    && typeof target.closest === "function" ? target.closest(selector) : null;
}

function inside(target: unknown, selector: string): boolean {
  return Boolean(closest(target, selector));
}

const dialogSelector = '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]';
const textSelector = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[data-record-search]';

function reportUnhandled(step: Step, event: DispatchInput) {
  if ([...step.key].length === 1 && !step.ctrl && !step.alt && !step.meta) {
    for (const subscriber of unhandledSubscribers) subscriber(event);
  }
}

async function routeCanvasKey(layer: CanvasLayer, step: Step, event: DispatchInput) {
  if (layer !== canvasLayer) return;
  const focused = typeof document === "undefined" ? null : document.activeElement;
  if (surfaces.at(-1)?.text || inside(focused, textSelector) || inside(focused, dialogSelector)
    || [...blockers].some((isBlocked) => isBlocked())) {
    clearRouting();
    return;
  }

  const revision = routingRevision;
  const owners = pendingOwners;
  const waiting: LayerOwner[] = [];
  const order: LayerOwner[] = layer.first() ? ["canvas", "keymap"] : ["keymap", "canvas"];
  const interrupted = () => {
    if (revision === routingRevision && layer === canvasLayer) return false;
    if (waiting.includes("canvas") && !owners.includes("canvas")) layer.abandon();
    return true;
  };
  const route = async (owner: LayerOwner, remaining: LayerOwner[]) => {
    if (interrupted()) return true;
    if (owner === "keymap") {
      const sequence = [...pending, step];
      const matches = candidates(sequence);
      const exact = matches.find((candidate) => candidate.sequence.length === sequence.length);
      if (exact) {
        if (waiting.includes("canvas") || remaining.includes("canvas")) layer.abandon();
        pendingOwners = [];
        clearPending();
        flushSync(exact.handler);
        return true;
      }
      if (matches.length) {
        pending = sequence;
        waiting.push(owner);
        publish();
      } else {
        clearPending();
      }
    } else {
      const outcome = await layer.send(step);
      if (outcome === "pending") waiting.push(owner);
      if (interrupted()) return true;
      if (outcome === "consumed") {
        pendingOwners = [];
        clearPending();
        return true;
      }
    }
    return false;
  };

  for (const [index, owner] of owners.entries()) {
    if (await route(owner, owners.slice(index + 1))) return;
  }
  if (waiting.length === 0) {
    for (const owner of order) {
      if (!owners.includes(owner) && await route(owner, [])) return;
    }
  }
  if (interrupted()) return;
  pendingOwners = waiting;
  if (waiting.length === 0) reportUnhandled(step, event);
}

export function dispatchKey(event: DispatchInput): void {
  if ([...blockers].some((isBlocked) => isBlocked())) {
    if (canvasLayer) clearRouting();
    else clearPending();
    return;
  }
  if (event.defaultPrevented || event.isComposing) return;
  const dialog = closest(event.target, dialogSelector);
  if (dialog && dialog !== surfaces.at(-1)?.root) {
    if (canvasLayer) clearRouting();
    else clearPending();
    return;
  }
  const step = eventStep(event);
  if (!step) return;
  const textSurface = surfaces.at(-1)?.text || inside(event.target, textSelector);
  const layer = canvasLayer;
  if (layer && (dialog || textSurface)) clearRouting();
  if (layer && !dialog && !textSurface) {
    event.preventDefault();
    canvasQueue = canvasQueue.then(() => routeCanvasKey(layer, step, event)).catch(() => {
      if (canvasLayer === layer) {
        if (!pendingOwners.includes("canvas")) layer.abandon();
        clearRouting();
      }
    });
    return;
  }
  if (pending.length > 0 && step.key === "esc") {
    event.preventDefault();
    clearPending();
    return;
  }
  if (textSurface
    && !step.ctrl && !step.alt && !step.meta && step.key !== "esc" && !/^f([1-9]|1[0-2])$/.test(step.key)) {
    clearPending();
    return;
  }
  if (pending.length === 0 && !step.ctrl && !step.alt && !step.meta && !step.shift
    && (step.key === "space" || step.key === "enter") && inside(event.target, 'button,a[href],[role="tab"]')) return;
  const sequence = [...pending, step];
  const matches = candidates(sequence);
  const exact = matches.find((candidate) => candidate.sequence.length === sequence.length);
  if (exact) {
    event.preventDefault();
    clearPending();
    exact.handler();
  } else if (matches.length > 0) {
    event.preventDefault();
    pending = sequence;
    publish();
  } else if (pending.length > 0) {
    event.preventDefault();
    clearPending();
  } else {
    reportUnhandled(step, event);
  }
}

export function formatStep(step: Step): string {
  const names: Record<string, string> = { space: "Space", esc: "Esc", pageup: "PgUp", pagedown: "PgDn", up: "Up", down: "Down", left: "Left", right: "Right" };
  const key = names[step.key] ?? (step.key.length === 1 ? step.key : step.key[0].toUpperCase() + step.key.slice(1));
  return [step.ctrl && "Ctrl", step.alt && "Alt", step.shift && "Shift", step.meta && "Meta", (step.ctrl || step.alt || step.meta) && key.length === 1 ? key.toUpperCase() : key].filter(Boolean).join("+");
}

/** The first key configured for `action` in exactly this mode, for labels of mode-scoped shortcuts. */
export function keysForIn(mode: KeymapMode, action: string): string | undefined {
  return allKeysForIn(mode, action)[0];
}

/** Every key configured for `action` in exactly this mode, formatted for display. */
export function allKeysForIn(mode: KeymapMode, action: string): string[] {
  const key = `${mode}\0${action}`;
  const cached = allKeysCache.get(key);
  if (cached) return cached;
  const binding = configured.modes[mode]?.find((binding) => binding.action === action);
  const formatted = binding?.sequences.filter((sequence) => sequence.length > 0).map((sequence) => sequence.map(formatStep).join(" ")) ?? [];
  allKeysCache.set(key, formatted);
  return formatted;
}

export function keysFor(action: string): string | undefined {
  if (keysForCache.has(action)) return keysForCache.get(action);
  let found: string | undefined;
  for (const mode of [...activeModes(), ...Object.keys(configured.modes)]) {
    const binding = configured.modes[mode]?.find((binding) => binding.action === action);
    if (binding) {
      found = binding.sequences[0]?.map(formatStep).join(" ");
      break;
    }
  }
  keysForCache.set(action, found);
  return found;
}

export function subscribePending(subscriber: (state: PendingKeybindings) => void): () => void {
  subscribers.add(subscriber);
  subscriber(pending.length === 0 ? EMPTY_PENDING : snapshot());
  return () => { subscribers.delete(subscriber); };
}

export function showKeyHints(): boolean {
  return configured.show_key_hints;
}

export function installKeymapListener(target: Pick<Window, "addEventListener" | "removeEventListener">): () => void {
  const listener = (event: KeyboardEvent) => dispatchKey(event);
  const focus = (event: FocusEvent) => {
    if (canvasLayer && (inside(event.target, dialogSelector) || inside(event.target, textSelector))) clearRouting();
  };
  target.addEventListener("keydown", listener);
  target.addEventListener("focusin", focus);
  return () => {
    target.removeEventListener("keydown", listener);
    target.removeEventListener("focusin", focus);
  };
}
