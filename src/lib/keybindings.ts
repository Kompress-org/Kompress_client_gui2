import type { KeybindingsSettings } from "@/lib/settings/config";

export type Step = KeybindingsSettings["bindings"][number]["sequences"][number][number];
type KeyboardInput = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;
type DispatchInput = KeyboardInput & Pick<KeyboardEvent, "defaultPrevented" | "isComposing" | "preventDefault"> & { target: unknown };
export type PendingKeybindings = { pending: Step[]; continuations: Array<{ step: Step; action: string }> };

let configured: KeybindingsSettings = { preset: "default", show_key_hints: true, bindings: [], prompt: [], conflicts: [] };
let pending: Step[] = [];
const registrations: Array<Record<string, () => void>> = [];
const blockers = new Set<() => boolean>();
const unhandledSubscribers = new Set<(event: DispatchInput) => void>();
const subscribers = new Set<(state: PendingKeybindings) => void>();

function candidates() {
  const handlers = Object.assign({}, ...registrations) as Record<string, () => void>;
  return configured.bindings.flatMap(({ action, sequences }) => typeof handlers[action] === "function"
    ? sequences.filter((sequence) => sequence.length > 0).map((sequence) => ({ action, sequence, handler: handlers[action] }))
    : []);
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
  for (const subscriber of subscribers) subscriber(snapshot());
}

function clearPending() {
  if (pending.length === 0) return;
  pending = [];
  publish();
}

export function configureKeybindings(keybindings: KeybindingsSettings | undefined) {
  configured = keybindings ?? { preset: "default", show_key_hints: true, bindings: [], prompt: [], conflicts: [] };
  pending = [];
  publish();
}

export function registerActions(handlers: Record<string, () => void>): () => void {
  const registration = { ...handlers };
  registrations.push(registration);
  publish();
  return () => {
    const index = registrations.indexOf(registration);
    if (index < 0) return;
    registrations.splice(index, 1);
    if (!candidates().some(({ sequence }) => startsWith(sequence, pending))) pending = [];
    publish();
  };
}

export function registerKeymapBlocker(isBlocked: () => boolean): () => void {
  blockers.add(isBlocked);
  return () => { blockers.delete(isBlocked); };
}

export function subscribeUnhandledPlainKeys(subscriber: (event: DispatchInput) => void): () => void {
  unhandledSubscribers.add(subscriber);
  return () => { unhandledSubscribers.delete(subscriber); };
}

function eventStep(event: KeyboardInput): Step | undefined {
  if (!event.key) return;
  if (["Shift", "Control", "Alt", "Meta", "AltGraph"].includes(event.key)) return;
  const names: Record<string, string> = { Escape: "esc", ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", " ": "space" };
  const modified = event.ctrlKey || event.altKey || event.metaKey;
  const character = event.key.length === 1 && event.key !== " ";
  return {
    key: character ? (modified ? event.key.toLowerCase() : event.key) : (names[event.key] ?? event.key.toLowerCase()),
    ctrl: event.ctrlKey, alt: event.altKey, meta: event.metaKey,
    shift: character && !modified ? false : event.shiftKey,
  };
}

const PROMPT_LIST_KEYS: Record<string, string> = {
  move_next: "ArrowDown", completion_next: "ArrowDown",
  move_previous: "ArrowUp", completion_previous: "ArrowUp",
  select: "Enter", exit: "Escape",
};

/** The key a list understands for this press, when the preset's prompt keys give it another meaning. */
export function promptListKey(event: KeyboardInput): string | undefined {
  const step = eventStep(event);
  if (!step) return;
  const binding = configured.prompt.find(({ sequences }) => sequences.some((sequence) => sequence.length === 1 && equal(sequence[0], step)));
  const key = binding && PROMPT_LIST_KEYS[binding.action];
  return key === event.key ? undefined : key;
}

function inside(target: unknown, selector: string): boolean {
  return target !== null && typeof target === "object" && "closest" in target
    && typeof target.closest === "function" && Boolean(target.closest(selector));
}

export function dispatchKey(event: DispatchInput): void {
  if ([...blockers].some((isBlocked) => isBlocked())) {
    clearPending();
    return;
  }
  if (event.defaultPrevented || event.isComposing) return;
  if (inside(event.target, '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]')) {
    clearPending();
    return;
  }
  const step = eventStep(event);
  if (!step) return;
  if (inside(event.target, 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[data-record-search],.ag-root-wrapper')
    && !step.ctrl && !step.alt && !step.meta && step.key !== "esc" && !/^f([1-9]|1[0-2])$/.test(step.key)) {
    clearPending();
    return;
  }
  if (pending.length === 0 && !step.ctrl && !step.alt && !step.meta && !step.shift
    && (step.key === "space" || step.key === "enter") && inside(event.target, 'button,a[href],[role="tab"]')) return;
  if (pending.length > 0 && step.key === "esc") {
    event.preventDefault();
    clearPending();
    return;
  }
  const sequence = [...pending, step];
  const matches = candidates().filter((candidate) => startsWith(candidate.sequence, sequence));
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
  } else if (step.key.length === 1 && !step.ctrl && !step.alt && !step.meta) {
    for (const subscriber of unhandledSubscribers) subscriber(event);
  }
}

export function formatStep(step: Step): string {
  const names: Record<string, string> = { space: "Space", esc: "Esc", pageup: "PgUp", pagedown: "PgDn", up: "Up", down: "Down", left: "Left", right: "Right" };
  const key = names[step.key] ?? (step.key.length === 1 ? step.key : step.key[0].toUpperCase() + step.key.slice(1));
  return [step.ctrl && "Ctrl", step.alt && "Alt", step.shift && "Shift", step.meta && "Meta", (step.ctrl || step.alt || step.meta) && key.length === 1 ? key.toUpperCase() : key].filter(Boolean).join("+");
}

export function keysFor(action: string): string | undefined {
  return configured.bindings.find((binding) => binding.action === action)?.sequences[0]?.map(formatStep).join(" ");
}

export function subscribePending(subscriber: (state: PendingKeybindings) => void): () => void {
  subscribers.add(subscriber);
  subscriber(snapshot());
  return () => { subscribers.delete(subscriber); };
}

export function showKeyHints(): boolean {
  return configured.show_key_hints;
}

export function installKeymapListener(target: Pick<Window, "addEventListener" | "removeEventListener">): () => void {
  const listener = (event: KeyboardEvent) => dispatchKey(event);
  target.addEventListener("keydown", listener);
  return () => target.removeEventListener("keydown", listener);
}
