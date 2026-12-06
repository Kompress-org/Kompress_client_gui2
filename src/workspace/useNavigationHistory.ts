import { useSyncExternalStore } from "react";
import { navigationHistoryStore, type NavigationHistoryStoreSnapshot } from "@/workspace/navigationHistory";

function useNavigationHistoryHook(): NavigationHistoryStoreSnapshot;
function useNavigationHistoryHook<T>(selector: (state: NavigationHistoryStoreSnapshot) => T): T;
function useNavigationHistoryHook<T>(selector?: (state: NavigationHistoryStoreSnapshot) => T) {
  const snapshot = useSyncExternalStore(
    navigationHistoryStore.subscribe,
    navigationHistoryStore.getState,
  );
  return selector ? selector(snapshot) : snapshot;
}

export const useNavigationHistory = Object.assign(useNavigationHistoryHook, {
  getState: navigationHistoryStore.getState,
  subscribe: navigationHistoryStore.subscribe,
});
