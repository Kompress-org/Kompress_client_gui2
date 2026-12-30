import { create } from "zustand";
import { ManagedTableKind, parseManagedTableKind } from "@/shared/utils/protocolEnums";

export const TABLE_KINDS: readonly ManagedTableKind[] = [
  ManagedTableKind.Dynamic, ManagedTableKind.SystemEditable, ManagedTableKind.SystemLocked,
];
export const HIDDEN_TABLE_KINDS_KEY = "ui:hiddenTableKinds";
const DEFAULT_HIDDEN: readonly ManagedTableKind[] = [ManagedTableKind.SystemLocked];

export function parseHiddenTableKinds(raw: string | null): readonly ManagedTableKind[] {
  try {
    const saved: unknown = JSON.parse(raw ?? "null");
    if (!Array.isArray(saved)) return DEFAULT_HIDDEN;
    const hidden = TABLE_KINDS.filter((kind) => saved.includes(kind));
    // Only an empty list means that nothing is hidden.
    return saved.length > 0 && hidden.length === 0 ? DEFAULT_HIDDEN : hidden;
  } catch {
    return DEFAULT_HIDDEN;
  }
}

export function tableKindOf(table: { table_kind?: unknown; tableKind?: unknown }): ManagedTableKind {
  return parseManagedTableKind(table.table_kind ?? table.tableKind);
}

/** The table in use stays listed whatever its kind, and so does one whose kind is not known. */
export function isTableKindVisible(kind: ManagedTableKind | undefined, hidden: readonly ManagedTableKind[], inUse = false): boolean {
  return inUse || kind === undefined || !hidden.includes(kind);
}

type ListedTable = { name: string; profile: string; table: { table_kind?: unknown; tableKind?: unknown } };

/** The tables of the visible kinds, and the pinned ones, which stay whatever their kind. */
export function listTables<E extends ListedTable>(
  tables: readonly E[], hidden: readonly ManagedTableKind[], inUse: { name: string; profile: string }, pinned: readonly string[] = [],
): { listed: E[]; pinned: E[] } {
  return {
    listed: tables.filter(({ name, profile, table }) =>
      isTableKindVisible(tableKindOf(table), hidden, name === inUse.name && profile === inUse.profile)),
    pinned: pinned.flatMap((name) => tables.filter((table) => table.name === name)),
  };
}

/** The first preferred table there is, else the first one of a visible kind: a hidden table is never chosen by itself. */
export function chooseTable<T extends { name: string; tableKind: ManagedTableKind }>(
  tables: readonly T[], preferred: readonly string[], hidden: readonly ManagedTableKind[],
): T | undefined {
  for (const name of preferred) {
    const table = tables.find((candidate) => candidate.name === name);
    if (table) return table;
  }
  return tables.find((table) => isTableKindVisible(table.tableKind, hidden));
}

type TableKindFilterState = {
  hidden: readonly ManagedTableKind[];
  toggle: (kind: ManagedTableKind) => void;
  showAll: () => void;
};

function readHidden(): readonly ManagedTableKind[] {
  try {
    return parseHiddenTableKinds(localStorage.getItem(HIDDEN_TABLE_KINDS_KEY));
  } catch {
    return DEFAULT_HIDDEN;
  }
}

/** One choice for every place that lists tables. */
export const useTableKindFilter = create<TableKindFilterState>((set, get) => {
  const save = (hidden: readonly ManagedTableKind[]) => {
    set({ hidden });
    try { localStorage.setItem(HIDDEN_TABLE_KINDS_KEY, JSON.stringify(hidden)); } catch {}
  };
  return {
    hidden: readHidden(),
    toggle: (kind) => {
      const { hidden } = get();
      save(hidden.includes(kind) ? hidden.filter((item) => item !== kind) : [...hidden, kind]);
    },
    showAll: () => save([]),
  };
});

/** Keeps this window in step with a choice made in another one. */
export function followTableKindStorage(target: Pick<Window, "addEventListener">): void {
  target.addEventListener("storage", ({ key }) => {
    // Clearing the whole storage reports no key.
    if (key === null || key === HIDDEN_TABLE_KINDS_KEY) useTableKindFilter.setState({ hidden: readHidden() });
  });
}
if (typeof window !== "undefined") followTableKindStorage(window);

export function tableKindShortcut(kind: ManagedTableKind): string {
  return `Alt+${TABLE_KINDS.indexOf(kind) + 1}`;
}

type ShortcutEvent = Pick<KeyboardEvent, "key" | "code" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "repeat" | "preventDefault">;

/** Alt+1, 2 and 3 for the input of a picker, where Tab moves through the list and cannot reach the toggles. */
export function toggleTableKindByKey(event: ShortcutEvent, kinds: readonly ManagedTableKind[] = TABLE_KINDS): boolean {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  // The physical key: Option types a symbol on macOS, and Slovak and Czech number rows type letters.
  const digit = /^Digit([1-3])$/.exec(event.code)?.[1] ?? /^[1-3]$/.exec(event.key)?.[0];
  const kind = digit && TABLE_KINDS[Number(digit) - 1];
  if (!kind || !kinds.includes(kind)) return false;
  event.preventDefault();
  if (!event.repeat) useTableKindFilter.getState().toggle(kind);
  return true;
}
