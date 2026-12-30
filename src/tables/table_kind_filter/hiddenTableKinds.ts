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
    return Array.isArray(saved) ? TABLE_KINDS.filter((kind) => saved.includes(kind)) : DEFAULT_HIDDEN;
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
