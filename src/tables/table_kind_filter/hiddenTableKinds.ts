import { create } from "zustand";
import { ManagedTableKind, parseManagedTableKind } from "@/shared/utils/protocolEnums";

/** Tables shared by every profile. They have a kind of their own too, and both toggles have to be on. */
export const GLOBAL_TABLES = "global";
export type TableFilter = ManagedTableKind | typeof GLOBAL_TABLES;

/** In the order of the toggles and their shortcuts. */
export const TABLE_FILTERS: readonly TableFilter[] = [
  ManagedTableKind.Dynamic, GLOBAL_TABLES, ManagedTableKind.SystemEditable, ManagedTableKind.SystemLocked,
];
export const HIDDEN_TABLE_KINDS_KEY = "ui:hiddenTableKinds";
const DEFAULT_HIDDEN: readonly TableFilter[] = [ManagedTableKind.SystemLocked];

export function parseHiddenTableKinds(raw: string | null): readonly TableFilter[] {
  try {
    const saved: unknown = JSON.parse(raw ?? "null");
    if (!Array.isArray(saved)) return DEFAULT_HIDDEN;
    const hidden = TABLE_FILTERS.filter((filter) => saved.includes(filter));
    // Only an empty list means that nothing is hidden.
    return saved.length > 0 && hidden.length === 0 ? DEFAULT_HIDDEN : hidden;
  } catch {
    return DEFAULT_HIDDEN;
  }
}

export function tableKindOf(table: { table_kind?: unknown; tableKind?: unknown }): ManagedTableKind {
  return parseManagedTableKind(table.table_kind ?? table.tableKind);
}

/** An active or explicitly named table can bypass a hidden kind. Global applies to every search result. */
export function isTableKindVisible(
  kind: ManagedTableKind | undefined, global: boolean, hidden: readonly TableFilter[], inUse = false,
): boolean {
  if (global && hidden.includes(GLOBAL_TABLES)) return false;
  return inUse || kind === undefined || !hidden.includes(kind);
}

type ListedTable = { name: string; profile: string; table: { table_kind?: unknown; tableKind?: unknown; global?: boolean } };

/** The tables the filter shows, and the pinned ones, which stay whatever it hides. */
export function listTables<E extends ListedTable>(
  tables: readonly E[], hidden: readonly TableFilter[], inUse: { name: string; profile: string }, pinned: readonly string[] = [],
): { listed: E[]; pinned: E[] } {
  return {
    listed: tables.filter(({ name, profile, table }) =>
      isTableKindVisible(tableKindOf(table), !!table.global, hidden, name === inUse.name && profile === inUse.profile)),
    pinned: pinned.flatMap((name) => tables.filter((table) => table.name === name)),
  };
}

/** The first preferred table there is, else the first visible one: a hidden table is never chosen by itself. */
export function chooseTable<T extends { name: string; tableKind: ManagedTableKind; global: boolean }>(
  tables: readonly T[], preferred: readonly string[], hidden: readonly TableFilter[],
): T | undefined {
  for (const name of preferred) {
    const table = tables.find((candidate) => candidate.name === name);
    if (table) return table;
  }
  return tables.find((table) => isTableKindVisible(table.tableKind, table.global, hidden));
}

type TableKindFilterState = {
  hidden: readonly TableFilter[];
  toggle: (filter: TableFilter) => void;
  showAll: () => void;
};

function readHidden(): readonly TableFilter[] {
  try {
    return parseHiddenTableKinds(localStorage.getItem(HIDDEN_TABLE_KINDS_KEY));
  } catch {
    return DEFAULT_HIDDEN;
  }
}

/** One choice for every place that lists tables. */
export const useTableKindFilter = create<TableKindFilterState>((set, get) => {
  const save = (hidden: readonly TableFilter[]) => {
    set({ hidden });
    try { localStorage.setItem(HIDDEN_TABLE_KINDS_KEY, JSON.stringify(hidden)); } catch {}
  };
  return {
    hidden: readHidden(),
    toggle: (filter) => {
      const { hidden } = get();
      save(hidden.includes(filter) ? hidden.filter((item) => item !== filter) : [...hidden, filter]);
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

export function tableFilterShortcut(filter: TableFilter): string {
  return `Alt+${TABLE_FILTERS.indexOf(filter) + 1}`;
}

type ShortcutEvent = Pick<KeyboardEvent, "key" | "code" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "repeat" | "preventDefault">;

/**
 * Alt+1 to Alt+4 for the input of a picker, where Tab moves through the list and cannot reach the toggles.
 * A toggle keeps its key in a picker that offers only some of them.
 */
export function toggleTableKindByKey(event: ShortcutEvent, filters: readonly TableFilter[] = TABLE_FILTERS): boolean {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  // The physical key: Option types a symbol on macOS, and Slovak and Czech number rows type letters.
  const digit = /^Digit([1-4])$/.exec(event.code)?.[1] ?? /^[1-4]$/.exec(event.key)?.[0];
  const filter = digit && TABLE_FILTERS[Number(digit) - 1];
  if (!filter || !filters.includes(filter)) return false;
  event.preventDefault();
  if (!event.repeat) useTableKindFilter.getState().toggle(filter);
  return true;
}
