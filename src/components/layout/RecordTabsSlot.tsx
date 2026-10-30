import { useSyncExternalStore } from "react";

let slot: HTMLElement | null = null;
const listeners = new Set<() => void>();

function setSlot(next: HTMLElement | null) {
  if (slot === next) return;
  slot = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// The app header's place for the open record tabs, filled by RecordTabs through a portal.
export function RecordTabsSlot() {
  return <div ref={setSlot} data-slot="record-tabs" className="min-w-0 overflow-x-auto" />;
}

export function useRecordTabsSlot() {
  return useSyncExternalStore(subscribe, () => slot);
}
