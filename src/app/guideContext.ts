import type { Availability } from "@/shared/api/transport";

export type GuideNavItem = {
  path: string;
  label: string;
  section?: string;
  availability: Availability;
};

const navSubscribers = new Set<() => void>();
let navItems: GuideNavItem[] = [];
let navSerialized = "[]";

/** Publishes the sidebar's live navigation entries (visible and hidden) for the UI guide. */
export function setGuideNavigation(items: GuideNavItem[]): void {
  const serialized = JSON.stringify(items);
  if (serialized === navSerialized) return;
  navSerialized = serialized;
  navItems = items;
  for (const subscriber of navSubscribers) subscriber();
}

/** Stable snapshot of current sidebar navigation for `useSyncExternalStore`. */
export function guideNavigation(): GuideNavItem[] {
  return navItems;
}

export function subscribeGuideNavigation(subscriber: () => void): () => void {
  navSubscribers.add(subscriber);
  return () => {
    navSubscribers.delete(subscriber);
  };
}
