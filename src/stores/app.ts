import { create } from "zustand";

type ConnectionState = {
  endpoint: string;
  status: "connecting" | "ready" | "error";
  error: string;
  busy: boolean;
  setEndpoint: (v: string) => void;
  setStatus: (s: ConnectionState["status"], error?: string) => void;
  setBusy: (b: boolean) => void;
};

export const useConnection = create<ConnectionState>((set) => ({
  endpoint: "http://[::1]:50051",
  status: "connecting",
  error: "",
  busy: false,
  setEndpoint: (endpoint) => set({ endpoint }),
  setStatus: (status, error = "") => set({ status, error }),
  setBusy: (busy) => set({ busy }),
}));

export type Permission = { object: string; action: string };

type AuthState = {
  authenticated: boolean;
  username: string;
  role: string;
  timezone: string;
  phoneCountry: string;
  permissions: Permission[];
  busy: boolean;
  statusMessage: string;
  setAuthenticated: (v: boolean) => void;
  setUser: (u: string, r: string, timezone?: string, phoneCountry?: string) => void;
  setPermissions: (p: Permission[]) => void;
  setBusy: (b: boolean) => void;
  setStatus: (s: string) => void;
  clear: () => void;
};

export const useAuth = create<AuthState>((set) => ({
  authenticated: false,
  username: "",
  role: "",
  timezone: "",
  phoneCountry: "",
  permissions: [],
  busy: false,
  statusMessage: "Sign in to continue",
  setAuthenticated: (authenticated) => set({ authenticated }),
  setUser: (username, role, timezone = "", phoneCountry = "") => set({ username, role, timezone, phoneCountry }),
  setPermissions: (permissions) => set({ permissions }),
  setBusy: (busy) => set({ busy }),
  setStatus: (statusMessage) => set({ statusMessage }),
  clear: () => set({ authenticated: false, username: "", role: "", timezone: "", phoneCountry: "", permissions: [] }),
}));

type WorkspaceState = {
  profiles: string[];
  selectedProfile: string;
  tables: any[];
  selectedTable: string;
  selectedProfileForTable: string;
  setProfiles: (p: string[]) => void;
  setSelectedProfile: (p: string) => void;
  setTables: (t: any[]) => void;
  setSelectedTable: (t: string, profile: string) => void;
};

const WS_PROFILE_KEY = "workspace:selectedProfile";
const WS_TABLE_KEY = "workspace:selectedTable";
const WS_TABLE_PROFILE_KEY = "workspace:selectedProfileForTable";
function wsStored(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
function wsPersist(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {}
}

export const useWorkspace = create<WorkspaceState>((set) => ({
  profiles: [],
  selectedProfile: wsStored(WS_PROFILE_KEY),
  tables: [],
  selectedTable: wsStored(WS_TABLE_KEY),
  selectedProfileForTable: wsStored(WS_TABLE_PROFILE_KEY),
  setProfiles: (profiles) => set({ profiles }),
  setSelectedProfile: (selectedProfile) => {
    wsPersist(WS_PROFILE_KEY, selectedProfile);
    set({ selectedProfile });
  },
  setTables: (tables) => set({ tables }),
  setSelectedTable: (selectedTable, selectedProfileForTable) => {
    wsPersist(WS_TABLE_KEY, selectedTable);
    wsPersist(WS_TABLE_PROFILE_KEY, selectedProfileForTable);
    set({ selectedTable, selectedProfileForTable });
  },
}));

type UiState = {
  sidebarCollapsed: boolean;
  route: string;
  busy: boolean;
  statusMessage: string;
  toggleSidebar: () => void;
  setRoute: (r: string) => void;
  setBusy: (b: boolean) => void;
  setStatus: (s: string) => void;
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
  statusMessage: "",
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
  setStatus: (statusMessage) => set({ statusMessage }),
}));
