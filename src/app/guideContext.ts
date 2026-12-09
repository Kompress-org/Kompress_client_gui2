import { isValidElement, useEffect, useId, type ReactNode } from "react";
import type { Availability } from "@/shared/api/transport";
import { Hint } from "@/shared/ui/hint";

export type GuideNavItem = {
  path: string;
  label: string;
  section?: string;
  availability: Availability;
};

export type GuideScreenSection = {
  id: string;
  label: string;
  active?: boolean;
  availability?: Availability;
};

export type GuideScreen = {
  title?: string;
  sections: GuideScreenSection[];
  actions: string[];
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

const screenSubscribers = new Set<() => void>();
const headerTitles = new Map<string, string>();
const switcherSections = new Map<string, GuideScreenSection[]>();
const pageScreens = new Map<string, GuideScreen>();
let screenState: GuideScreen = { sections: [], actions: [] };
let screenSerialized = JSON.stringify(screenState);

function recomputeScreen(): void {
  let title: string | undefined;
  for (const screen of pageScreens.values()) {
    if (screen.title) title = screen.title;
  }
  if (!title) {
    for (const header of headerTitles.values()) {
      if (header) title = header;
    }
  }
  const byId = new Map<string, GuideScreenSection>();
  for (const list of switcherSections.values()) {
    for (const section of list) {
      if (section.id && section.label) byId.set(section.id, section);
    }
  }
  for (const screen of pageScreens.values()) {
    for (const section of screen.sections) {
      if (!section.id || !section.label) continue;
      const existing = byId.get(section.id);
      byId.set(section.id, existing ? { ...existing, ...section } : section);
    }
  }
  const actions: string[] = [];
  for (const screen of pageScreens.values()) {
    for (const action of screen.actions) {
      if (action && !actions.includes(action)) actions.push(action);
    }
  }
  const next: GuideScreen = {
    ...(title ? { title } : {}),
    sections: [...byId.values()],
    actions,
  };
  const serialized = JSON.stringify(next);
  if (serialized === screenSerialized) return;
  screenSerialized = serialized;
  screenState = next;
  for (const subscriber of screenSubscribers) subscriber();
}

/** Stable snapshot of the currently mounted screen's structure for `useSyncExternalStore`. */
export function guideScreen(): GuideScreen {
  return screenState;
}

export function subscribeGuideScreen(subscriber: () => void): () => void {
  screenSubscribers.add(subscriber);
  return () => {
    screenSubscribers.delete(subscriber);
  };
}

/** Extracts plain visible text from a React label node, skipping icons and Hint circles. */
export function extractGuideText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node).trim();
  if (Array.isArray(node)) {
    return node.map(extractGuideText).filter(Boolean).join(" ").trim();
  }
  if (isValidElement(node)) {
    if (node.type === "svg" || node.type === Hint) return "";
    return extractGuideText((node.props as { children?: ReactNode } | null)?.children);
  }
  return "";
}

/** Registers a mounted `PageHeader` title automatically for the UI guide. */
export function useGuideHeader(title: ReactNode): void {
  const id = useId();
  const text = extractGuideText(title);
  useEffect(() => {
    if (text) headerTitles.set(id, text);
    else headerTitles.delete(id);
    recomputeScreen();
    return () => {
      headerTitles.delete(id);
      recomputeScreen();
    };
  }, [id, text]);
}

/** Registers mounted `SectionSwitcher` tabs automatically for the UI guide. */
export function useGuideSections(sections: GuideScreenSection[]): void {
  const id = useId();
  const key = JSON.stringify(sections);
  useEffect(() => {
    switcherSections.set(id, sections);
    recomputeScreen();
    return () => {
      switcherSections.delete(id);
      recomputeScreen();
    };
  }, [id, key]);
}

/** Opt-in hook for pages with custom headers, hidden section availability, or primary actions. */
export function useGuideScreen(screen: {
  title?: string;
  sections?: GuideScreenSection[];
  actions?: string[];
}): void {
  const id = useId();
  const normalized: GuideScreen = {
    ...(screen.title ? { title: screen.title } : {}),
    sections: screen.sections ?? [],
    actions: screen.actions ?? [],
  };
  const key = JSON.stringify(normalized);
  useEffect(() => {
    pageScreens.set(id, normalized);
    recomputeScreen();
    return () => {
      pageScreens.delete(id);
      recomputeScreen();
    };
  }, [id, key]);
}
