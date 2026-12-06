import { create } from "zustand";

export type UiState = {
  sidebarCollapsed: boolean;
  route: string;
  busy: boolean;
  toggleSidebar: () => void;
  setRoute: (r: string) => void;
  setBusy: (b: boolean) => void;
};

const SIDEBAR_KEY = "ui:sidebarCollapsed";
function initialSidebarCollapsed(): boolean {
  try {
    const raw = localStorage.getItem(SIDEBAR_KEY);
    if (raw !== null) return raw === "true";
  } catch {}
  return false;
}

export const useUi = create<UiState>((set) => ({
  sidebarCollapsed: initialSidebarCollapsed(),
  route: "home",
  busy: false,
  toggleSidebar: () =>
    set((s) => {
      const next = !s.sidebarCollapsed;
      try {
        localStorage.setItem(SIDEBAR_KEY, String(next));
      } catch {}
      return { sidebarCollapsed: next };
    }),
  setRoute: (route) => set({ route }),
  setBusy: (busy) => set({ busy }),
}));
