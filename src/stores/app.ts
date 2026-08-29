import { create } from "zustand";
import { exactRecordTarget, takeExactRecordTarget, type ExactRecordTarget, type RecordId } from "@/lib/forms/openExactRecord";
import { parseRecentRecords, reconcileRecentRecords, rememberRecentRecord } from "@/lib/forms/recentRecords";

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
  statusMessage: "",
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
  pendingExactRecord: ExactRecordTarget | null;
  lastRecord: ExactRecordTarget | null;
  recentRecords: ExactRecordTarget[];
  setProfiles: (p: string[]) => void;
  setSelectedProfile: (p: string) => void;
  setTables: (t: any[]) => void;
  setSelectedTable: (t: string, profile: string) => void;
  openExactRecord: (profile: string, table: string, id: unknown, version?: unknown) => boolean;
  consumeExactRecord: (profile: string, table: string) => RecordId | null;
  rememberRecord: (profile: string, table: string, id: RecordId, version?: unknown) => void;
  reconcileRecentRecords: (availableProfiles: ReadonlySet<string>, availableTablesByProfile: ReadonlyMap<string, ReadonlySet<string>>) => void;
  clearRememberedRecord: (profile: string, table: string) => void;
};

const WS_PROFILE_KEY = "workspace:selectedProfile";
const WS_TABLE_KEY = "workspace:selectedTable";
const WS_TABLE_PROFILE_KEY = "workspace:selectedProfileForTable";
const WS_RECORD_KEY = "workspace:lastRecord";
const WS_RECENT_RECORDS_KEY = "workspace:recentRecords";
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
function wsStoredRecord(): ExactRecordTarget | null {
  try {
    const raw = localStorage.getItem(WS_RECORD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ExactRecordTarget>;
    return exactRecordTarget(String(parsed.profile ?? ""), String(parsed.table ?? ""), parsed.id, parsed.version);
  } catch {
    return null;
  }
}
function wsPersistRecord(target: ExactRecordTarget | null) {
  try {
    if (target) localStorage.setItem(WS_RECORD_KEY, JSON.stringify(target));
    else localStorage.removeItem(WS_RECORD_KEY);
  } catch {}
}
function wsStoredRecentRecords(): ExactRecordTarget[] {
  try {
    const raw = localStorage.getItem(WS_RECENT_RECORDS_KEY);
    if (raw !== null) return parseRecentRecords(raw);
    const legacy = wsStoredRecord();
    return legacy ? [legacy] : [];
  } catch {
    return [];
  }
}
function wsPersistRecentRecords(targets: ExactRecordTarget[]) {
  try {
    const serialized = JSON.stringify(targets);
    if (localStorage.getItem(WS_RECENT_RECORDS_KEY) !== serialized) localStorage.setItem(WS_RECENT_RECORDS_KEY, serialized);
  } catch {}
}

export const useWorkspace = create<WorkspaceState>((set) => ({
  profiles: [],
  selectedProfile: wsStored(WS_PROFILE_KEY),
  tables: [],
  selectedTable: wsStored(WS_TABLE_KEY),
  selectedProfileForTable: wsStored(WS_TABLE_PROFILE_KEY),
  pendingExactRecord: wsStoredRecord(),
  lastRecord: wsStoredRecord(),
  recentRecords: wsStoredRecentRecords(),
  setProfiles: (profiles) => set({ profiles }),
  setSelectedProfile: (selectedProfile) => {
    wsPersist(WS_PROFILE_KEY, selectedProfile);
    set({ selectedProfile });
  },
  setTables: (tables) => set({ tables }),
  setSelectedTable: (selectedTable, selectedProfileForTable) => {
    wsPersist(WS_TABLE_KEY, selectedTable);
    wsPersist(WS_TABLE_PROFILE_KEY, selectedProfileForTable);
    wsPersistRecord(null);
    set({ selectedTable, selectedProfileForTable, pendingExactRecord: null, lastRecord: null });
  },
  openExactRecord: (selectedProfileForTable, selectedTable, id, version) => {
    const pendingExactRecord = exactRecordTarget(selectedProfileForTable, selectedTable, id, version);
    if (!pendingExactRecord) return false;
    wsPersist(WS_TABLE_KEY, selectedTable);
    wsPersist(WS_TABLE_PROFILE_KEY, selectedProfileForTable);
    wsPersistRecord(pendingExactRecord);
    set({ selectedTable, selectedProfileForTable, pendingExactRecord, lastRecord: pendingExactRecord });
    return true;
  },
  consumeExactRecord: (profile, table) => {
    let id: RecordId | null = null;
    set((state) => {
      const result = takeExactRecordTarget(state.pendingExactRecord, profile, table);
      id = result.id;
      return { pendingExactRecord: result.pending };
    });
    return id;
  },
  rememberRecord: (profile, table, id, version) => {
    const target = exactRecordTarget(profile, table, id, version);
    if (target) {
      wsPersistRecord(target);
      set((state) => {
        const recentRecords = rememberRecentRecord(state.recentRecords, target);
        wsPersistRecentRecords(recentRecords);
        return { lastRecord: target, recentRecords };
      });
    }
  },
  reconcileRecentRecords: (availableProfiles, availableTablesByProfile) => {
    set((state) => {
      const recentRecords = reconcileRecentRecords(state.recentRecords, availableProfiles, availableTablesByProfile);
      wsPersistRecentRecords(recentRecords);
      return { recentRecords };
    });
  },
  clearRememberedRecord: (profile, table) => {
    const remembered = wsStoredRecord();
    if (remembered?.profile === profile && remembered.table === table) wsPersistRecord(null);
    set((state) => state.lastRecord?.profile === profile && state.lastRecord.table === table ? { lastRecord: null } : {});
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
