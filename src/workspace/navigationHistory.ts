import { normalizeRecordVersion } from "../records/lib/openExactRecord.ts";
import type { Way } from "./way/way";

export const MAX_NAVIGATION_HISTORY = 50;

type RecordVisit = {
  profile: string;
  table: string;
  recordId?: string;
  version?: string;
  label?: string;
  way?: Way;
};

export type NavigationHistoryEntry = RecordVisit | { route: string; label: string; way?: Way };

export type NavigationHistoryState = {
  entries: readonly NavigationHistoryEntry[];
  index: number;
};

export const INITIAL_NAVIGATION_HISTORY: NavigationHistoryState = Object.freeze({
  entries: Object.freeze([]),
  index: -1,
});

function normalizeEntry(entry: NavigationHistoryEntry): NavigationHistoryEntry | null {
  if ("route" in entry) return entry.route && entry.label ? entry : null;
  const profile = entry.profile.trim();
  const table = entry.table.trim();
  if (!profile || !table) return null;
  const recordId = entry.recordId?.trim() || undefined;
  const version = normalizeRecordVersion(entry.version);
  if (entry.version !== undefined && (!recordId || !version)) return null;
  const label = entry.label?.trim() || undefined;
  return {
    profile,
    table,
    ...(recordId ? { recordId } : {}),
    ...(recordId && version ? { version } : {}),
    ...(label ? { label } : {}),
    ...(entry.way ? { way: entry.way } : {}),
  };
}

export function sameNavigationTarget(
  left: NavigationHistoryEntry | null | undefined,
  right: NavigationHistoryEntry | null | undefined,
): boolean {
  if (!left || !right) return false;
  if ("route" in left || "route" in right) return "route" in left && "route" in right && left.route === right.route;
  return left.profile === right.profile
    && left.table === right.table
    && (left.recordId ?? "") === (right.recordId ?? "")
    && left.version === right.version;
}

export function pushEntry(
  state: NavigationHistoryState,
  rawEntry: NavigationHistoryEntry,
  maxEntries = MAX_NAVIGATION_HISTORY,
): NavigationHistoryState {
  const entry = normalizeEntry(rawEntry);
  if (!entry) return state;
  const current = state.index >= 0 ? state.entries[state.index] : undefined;
  if (current && sameNavigationTarget(current, entry)) {
    if (entry.way !== current.way || (entry.label && entry.label !== current.label)) {
      const updated = [...state.entries];
      updated[state.index] = { ...entry, ...(!entry.label && current.label ? { label: current.label } : {}) };
      return { entries: updated, index: state.index };
    }
    return state;
  }
  const base = state.index >= 0 ? state.entries.slice(0, state.index + 1) : [];
  const next = [...base, entry];
  const limit = Math.max(1, maxEntries);
  const trimmed = next.length > limit ? next.slice(next.length - limit) : next;
  return {
    entries: trimmed,
    index: trimmed.length - 1,
  };
}

export function updateEntryLabel(
  state: NavigationHistoryState,
  target: RecordVisit,
  label: string,
): NavigationHistoryState {
  const trimmed = label.trim();
  if (!trimmed || state.index < 0) return state;
  const current = state.entries[state.index];
  if (!sameNavigationTarget(current, target) || current.label === trimmed) return state;
  const updated = [...state.entries];
  updated[state.index] = { ...current, label: trimmed };
  return { entries: updated, index: state.index };
}

export function canGoBack(state: NavigationHistoryState): boolean {
  return state.index > 0;
}

export function canGoForward(state: NavigationHistoryState): boolean {
  return state.index >= 0 && state.index < state.entries.length - 1;
}

export function goBack(state: NavigationHistoryState): { state: NavigationHistoryState; entry: NavigationHistoryEntry | null } {
  if (!canGoBack(state)) return { state, entry: null };
  const nextIndex = state.index - 1;
  return {
    state: { entries: state.entries, index: nextIndex },
    entry: state.entries[nextIndex] ?? null,
  };
}

export function goForward(state: NavigationHistoryState): { state: NavigationHistoryState; entry: NavigationHistoryEntry | null } {
  if (!canGoForward(state)) return { state, entry: null };
  const nextIndex = state.index + 1;
  return {
    state: { entries: state.entries, index: nextIndex },
    entry: state.entries[nextIndex] ?? null,
  };
}

type Listener = () => void;

export type NavigationHistoryStoreSnapshot = NavigationHistoryState & {
  canBack: boolean;
  canForward: boolean;
  previousEntry: NavigationHistoryEntry | null;
  nextEntry: NavigationHistoryEntry | null;
  push: (entry: NavigationHistoryEntry) => void;
  updateCurrentLabel: (target: RecordVisit, label: string) => void;
  back: () => NavigationHistoryEntry | null;
  forward: () => NavigationHistoryEntry | null;
  withoutRecording: <T>(fn: () => T) => T;
  reset: () => void;
};

let currentState: NavigationHistoryState = INITIAL_NAVIGATION_HISTORY;
let suppressDepth = 0;
const listeners = new Set<Listener>();

function buildSnapshot(state: NavigationHistoryState): NavigationHistoryStoreSnapshot {
  return {
    entries: state.entries,
    index: state.index,
    canBack: canGoBack(state),
    canForward: canGoForward(state),
    previousEntry: canGoBack(state) ? state.entries[state.index - 1] ?? null : null,
    nextEntry: canGoForward(state) ? state.entries[state.index + 1] ?? null : null,
    push,
    updateCurrentLabel,
    back,
    forward,
    withoutRecording,
    reset,
  };
}

let currentSnapshot: NavigationHistoryStoreSnapshot = buildSnapshot(currentState);

function setState(next: NavigationHistoryState) {
  if (next === currentState) return;
  currentState = next;
  currentSnapshot = buildSnapshot(next);
  for (const listener of listeners) listener();
}

function push(entry: NavigationHistoryEntry) {
  if (suppressDepth > 0) return;
  setState(pushEntry(currentState, entry));
}

/** Back from the page that asked for a new entry must now open the saved row. */
export function savedNewEntry(profile: string, table: string, recordId: string) {
  const { entries, index } = currentState;
  const current = entries[index];
  if (!current?.way || !sameNavigationTarget(current, { profile, table })) return;
  const updated = [...entries];
  updated[index] = { profile, table, recordId, way: current.way };
  setState({ entries: updated, index });
}

function updateCurrentLabel(
  target: RecordVisit,
  label: string,
) {
  setState(updateEntryLabel(currentState, target, label));
}

function back(): NavigationHistoryEntry | null {
  const result = goBack(currentState);
  setState(result.state);
  return result.entry;
}

function forward(): NavigationHistoryEntry | null {
  const result = goForward(currentState);
  setState(result.state);
  return result.entry;
}

function withoutRecording<T>(fn: () => T): T {
  suppressDepth += 1;
  try {
    return fn();
  } finally {
    suppressDepth -= 1;
  }
}

function reset() {
  suppressDepth = 0;
  setState(INITIAL_NAVIGATION_HISTORY);
}

export const navigationHistoryStore = {
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  getState(): NavigationHistoryStoreSnapshot {
    return currentSnapshot;
  },
};
