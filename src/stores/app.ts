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

type AuthState = {
  authenticated: boolean;
  username: string;
  role: string;
  busy: boolean;
  statusMessage: string;
  setAuthenticated: (v: boolean) => void;
  setUser: (u: string, r: string) => void;
  setBusy: (b: boolean) => void;
  setStatus: (s: string) => void;
};

export const useAuth = create<AuthState>((set) => ({
  authenticated: false,
  username: "",
  role: "",
  busy: false,
  statusMessage: "Sign in to continue",
  setAuthenticated: (authenticated) => set({ authenticated }),
  setUser: (username, role) => set({ username, role }),
  setBusy: (busy) => set({ busy }),
  setStatus: (statusMessage) => set({ statusMessage }),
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

export const useWorkspace = create<WorkspaceState>((set) => ({
  profiles: [],
  selectedProfile: "",
  tables: [],
  selectedTable: "",
  selectedProfileForTable: "",
  setProfiles: (profiles) => set({ profiles }),
  setSelectedProfile: (selectedProfile) => set({ selectedProfile }),
  setTables: (tables) => set({ tables }),
  setSelectedTable: (selectedTable, selectedProfileForTable) => set({ selectedTable, selectedProfileForTable }),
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

export const useUi = create<UiState>((set) => ({
  sidebarCollapsed: false,
  route: "home",
  busy: false,
  statusMessage: "",
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setRoute: (route) => set({ route }),
  setBusy: (busy) => set({ busy }),
  setStatus: (statusMessage) => set({ statusMessage }),
}));
