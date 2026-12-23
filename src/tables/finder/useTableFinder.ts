import { useMemo, useState } from "react";
import { hasTranslation, useTranslation } from "@/i18n";
import { useWorkspace } from "@/workspace/store";
import {
  matchTable, tableGroup, tableRows, type FinderEntry, type FinderTable, type TableGroup, type TableRow,
} from "@/tables/finder/tableGroups";

type OpenGroups = Record<string, boolean>;

function readOpenGroups(storageKey: string): OpenGroups {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

export function useFinderTables<E extends FinderEntry>(entries: E[]): FinderTable<E>[] {
  const { t } = useTranslation();
  return useMemo(() => entries.map((entry) => {
    const group = tableGroup(entry.table, t);
    // Only a module's own tables have a readable name, a user's table may be called the same.
    const message = `system-table-${entry.name.replaceAll("_", "-")}`;
    return { entry, group, label: group.kind === "module" && hasTranslation(message) ? t(message) : entry.name };
  }), [entries, t]);
}

/** The grouped table list of one place in the app, which remembers the groups opened there. */
export function useTableFinder<E extends FinderEntry>(
  place: "sidebar" | "selector" | "page", entries: E[], query: string, pinned?: readonly string[],
) {
  const { t } = useTranslation();
  const selectedTable = useWorkspace((state) => state.selectedTable);
  const selectedProfile = useWorkspace((state) => state.selectedProfileForTable);
  const storageKey = `ui:tableGroups:${place}`;
  const [openGroups, setOpenGroups] = useState(() => readOpenGroups(storageKey));
  const tables = useFinderTables(entries);
  const searching = !!query.trim();

  const { rows, found } = useMemo(() => {
    const pinnedGroup: TableGroup = { kind: "pinned", key: "pinned", label: t("nav-pinned-tables") };
    // A pinned table is listed twice, and a search has to find it once.
    const pinnedTables = searching ? [] : (pinned ?? []).flatMap((name) => tables.filter((table) => table.entry.name === name))
      .map((table) => ({ ...table, group: pinnedGroup }));
    return {
      rows: tableRows([...pinnedTables, ...tables], query, (group, entries) => openGroups[group.key]
        ?? (group.kind === "pinned" || group.kind === "other"
          || entries.some((entry) => entry.name === selectedTable && entry.profile === selectedProfile))),
      found: tables.filter((table) => matchTable(table, query)).length,
    };
  }, [tables, query, searching, pinned, openGroups, selectedTable, selectedProfile, t]);

  function toggle(row: Extract<TableRow<E>, { kind: "group" }>) {
    const next = { ...openGroups, [row.key]: !row.open };
    setOpenGroups(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch {}
  }

  return { tables, rows, found, searching, toggle };
}
