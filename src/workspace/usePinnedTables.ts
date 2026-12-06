import { useCallback, useSyncExternalStore } from "react";
import { isTablePinned, pinnedTablesStore } from "@/workspace/pinnedTables";

export function usePinnedTables(owner: string, profile: string) {
  const pinned = useSyncExternalStore(
    pinnedTablesStore.subscribe,
    () => pinnedTablesStore.getSnapshot(owner, profile),
  );
  const toggle = useCallback((table: string) => pinnedTablesStore.toggle(owner, profile, table), [owner, profile]);
  const reconcile = useCallback(
    (availableTables: ReadonlySet<string>) => pinnedTablesStore.reconcile(owner, profile, availableTables),
    [owner, profile],
  );
  const isPinned = useCallback((table: string) => isTablePinned(pinned, table), [pinned]);

  return { pinned, isPinned, toggle, reconcile };
}
