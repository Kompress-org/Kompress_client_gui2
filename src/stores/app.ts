import { accountingRecordScope, type AccountingRecordContext } from "@/lib/accountingWorkspace";
import type { CarryMappings } from "@/lib/forms/carryMappings";
import type { FormFilter } from "@/lib/forms/state";
import { create } from "zustand";
import type { Connection } from "@/features/connection_management/api";
import { exactRecordTarget, takeExactRecordTarget, type ExactRecordTarget, type RecordId } from "@/lib/forms/openExactRecord";
import { parseRecentRecords, reconcileRecentRecords, rememberRecentRecord } from "@/lib/forms/recentRecords";

type ConnectionState = {
  endpoint: string;
  status: "connecting" | "ready" | "error" | "choose";
  active: Connection | null;
  sessionError: string;
  error: string;
  identityChange: { connectionId: string; expected: string; actual: string; endpoint: string } | null;
  busy: boolean;
  setEndpoint: (v: string) => void;
  setStatus: (s: ConnectionState["status"], error?: string) => void;
  setBusy: (b: boolean) => void;
  setActive: (connection: Connection | null) => void;
  setSessionError: (message: string) => void;
  setIdentityChange: (change: ConnectionState["identityChange"]) => void;
};

export const useConnection = create<ConnectionState>((set) => ({
  endpoint: "",
  active: null,
  sessionError: "",
  status: "connecting",
  error: "",
  identityChange: null,
  busy: false,
  setEndpoint: (endpoint) => set({ endpoint }),
  setStatus: (status, error = "") => set({ status, error }),
  setBusy: (busy) => set({ busy }),
  setActive: (active) => set({ active, endpoint: active?.endpoint ?? "" }),
  setSessionError: (sessionError) => set({ sessionError }),
  setIdentityChange: (identityChange) => set({ identityChange }),
}));

export type Permission = { object: string; action: string };

type AuthState = {
  authenticated: boolean;
  requiresSecuritySetup: boolean;
  setRequiresSecuritySetup: (required: boolean) => void;
  enrollmentCodes: string[];
  setEnrollmentCodes: (codes: string[]) => void;
  serverId: string;
  userId: string;
  username: string;
  role: string;
  timezone: string;
  phoneCountry: string;
  permissions: Permission[];
  busy: boolean;
  statusMessage: string;
  setAuthenticated: (v: boolean) => void;
  setUser: (u: string, r: string, timezone?: string, phoneCountry?: string, serverId?: string, userId?: string) => void;
  setPermissions: (p: Permission[]) => void;
  setBusy: (b: boolean) => void;
  setStatus: (s: string) => void;
  clear: () => void;
};

export const useAuth = create<AuthState>((set) => ({
  authenticated: false,
  requiresSecuritySetup: false,
  setRequiresSecuritySetup: (requiresSecuritySetup) => set({ requiresSecuritySetup }),
  enrollmentCodes: [],
  setEnrollmentCodes: (enrollmentCodes) => set({ enrollmentCodes }),
  serverId: "",
  userId: "",
  username: "",
  role: "",
  timezone: "",
  phoneCountry: "",
  permissions: [],
  busy: false,
  statusMessage: "",
  setAuthenticated: (authenticated) => set({ authenticated }),
  setUser: (username, role, timezone = "", phoneCountry = "", serverId = "", userId = "") => set({ username, role, timezone, phoneCountry, serverId, userId }),
  setPermissions: (permissions) => set({ permissions }),
  setBusy: (busy) => set({ busy }),
  setStatus: (statusMessage) => set({ statusMessage }),
  clear: () => set({ authenticated: false, requiresSecuritySetup: false, enrollmentCodes: [], serverId: "", userId: "", username: "", role: "", timezone: "", phoneCountry: "", permissions: [] }),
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
  recordBuffers: RecordBuffer[];
  activeRecordBufferKey: string;
  recordBufferServerId: string;
  recordBufferUsername: string;
  setProfiles: (p: string[]) => void;
  setSelectedProfile: (p: string) => void;
  setTables: (t: any[]) => void;
  setSelectedTable: (t: string, profile: string) => void;
  openExactRecord: (profile: string, table: string, id: unknown, version?: unknown) => boolean;
  openRecordBuffer: (profile: string, table: string, newRecord?: boolean, initialCarry?: InitialCarry, accountingContext?: AccountingRecordContext) => boolean;
  activateRecordBuffer: (key: string) => void;
  updateRecordBuffer: (key: string, update: Partial<Pick<RecordBuffer, "id" | "version" | "dirty" | "newRecord" | "saving" | "saveError" | "accountingContext" | "request">>) => void;
  closeRecordBuffer: (key: string) => void;
  clearRecordBuffers: () => void;
  resumeRecordBuffers: (serverId: string, username: string) => void;
  consumeExactRecord: (profile: string, table: string) => RecordId | null;
  rememberRecord: (profile: string, table: string, id: RecordId, version?: unknown) => void;
  reconcileRecentRecords: (availableProfiles: ReadonlySet<string>, availableTablesByProfile: ReadonlyMap<string, ReadonlySet<string>>) => void;
  clearRememberedRecord: (profile: string, table: string) => void;
};

export type InitialCarry = { mappings: CarryMappings; sources: Record<string, string>; filter: FormFilter | null };

/** What an open buffer is asked to show next: a record, or a new entry. */
export type RecordBufferRequest = { sequence: number }
  & ({ kind: "record"; target: ExactRecordTarget } | { kind: "new"; initialCarry?: InitialCarry });

export type RecordBuffer = {
  accountingContext?: AccountingRecordContext;
  request?: RecordBufferRequest;
  key: string;
  draftId: string;
  profile: string;
  table: string;
  id?: RecordId;
  version?: number;
  dirty: boolean;
  newRecord: boolean;
  saving: boolean;
  saveError: string;
};

let nextRecordBufferKey = 1;

function recordBufferKey(): string {
  return `record-buffer-${nextRecordBufferKey++}`;
}

let nextRecordBufferRequest = 1;

/** A table has one buffer, as in the TUI: the active one, else the newest. */
function tableBuffer(state: WorkspaceState, profile: string, table: string): RecordBuffer | undefined {
  const matching = state.recordBuffers.filter((buffer) => buffer.profile === profile && buffer.table === table);
  return matching.find((buffer) => buffer.key === state.activeRecordBufferKey) ?? matching[matching.length - 1];
}

function withRequest(buffers: RecordBuffer[], key: string, request: RecordBufferRequest): RecordBuffer[] {
  return buffers.map((buffer) => buffer.key === key ? { ...buffer, request } : buffer);
}

function sameRecordBuffer(buffer: RecordBuffer, target: ExactRecordTarget): boolean {
  return buffer.profile === target.profile && buffer.table === target.table
    && buffer.id === target.id && buffer.version === target.version;
}

function persistRecordBufferSelection(buffer: RecordBuffer) {
  wsPersist(WS_TABLE_KEY, buffer.table);
  wsPersist(WS_TABLE_PROFILE_KEY, buffer.profile);
}

const WS_PROFILE_KEY = "workspace:selectedProfile";
const WS_TABLE_KEY = "workspace:selectedTable";
const WS_TABLE_PROFILE_KEY = "workspace:selectedProfileForTable";
const WS_RECORD_KEY = "workspace:lastRecord";
const WS_RECENT_RECORDS_KEY = "workspace:recentRecords";
let workspaceOwner = "signed-out";
const scopedWorkspaceKey = (key: string) => `${key}:${workspaceOwner}`;
function wsStored(key: string): string {
  try {
    return localStorage.getItem(scopedWorkspaceKey(key)) ?? "";
  } catch {
    return "";
  }
}
function wsPersist(key: string, value: string) {
  try {
    if (value) localStorage.setItem(scopedWorkspaceKey(key), value);
    else localStorage.removeItem(scopedWorkspaceKey(key));
  } catch {}
}
function wsStoredRecord(): ExactRecordTarget | null {
  try {
    const raw = localStorage.getItem(scopedWorkspaceKey(WS_RECORD_KEY));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ExactRecordTarget>;
    return exactRecordTarget(String(parsed.profile ?? ""), String(parsed.table ?? ""), parsed.id, parsed.version);
  } catch {
    return null;
  }
}
function wsPersistRecord(target: ExactRecordTarget | null) {
  try {
    if (target) localStorage.setItem(scopedWorkspaceKey(WS_RECORD_KEY), JSON.stringify(target));
    else localStorage.removeItem(scopedWorkspaceKey(WS_RECORD_KEY));
  } catch {}
}
function wsStoredRecentRecords(): ExactRecordTarget[] {
  try {
    const raw = localStorage.getItem(scopedWorkspaceKey(WS_RECENT_RECORDS_KEY));
    return raw === null ? [] : parseRecentRecords(raw);
  } catch {
    return [];
  }
}
function wsPersistRecentRecords(targets: ExactRecordTarget[]) {
  try {
    const serialized = JSON.stringify(targets);
    if (localStorage.getItem(scopedWorkspaceKey(WS_RECENT_RECORDS_KEY)) !== serialized) localStorage.setItem(scopedWorkspaceKey(WS_RECENT_RECORDS_KEY), serialized);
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
  recordBuffers: [],
  activeRecordBufferKey: "",
  recordBufferServerId: "",
  recordBufferUsername: "",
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
    set((state) => {
      const existing = state.recordBuffers.find((buffer) => sameRecordBuffer(buffer, pendingExactRecord));
      if (existing) {
        return {
          selectedTable,
          selectedProfileForTable,
          pendingExactRecord,
          lastRecord: pendingExactRecord,
          activeRecordBufferKey: existing.key,
        };
      }
      const reused = tableBuffer(state, selectedProfileForTable, selectedTable);
      if (reused) {
        return {
          selectedTable,
          selectedProfileForTable,
          pendingExactRecord,
          lastRecord: pendingExactRecord,
          recordBuffers: withRequest(state.recordBuffers, reused.key, { sequence: nextRecordBufferRequest++, kind: "record", target: pendingExactRecord }),
          activeRecordBufferKey: reused.key,
        };
      }
      const key = recordBufferKey();
      const buffer: RecordBuffer = {
        key,
        draftId: key,
        profile: selectedProfileForTable,
        table: selectedTable,
        id: pendingExactRecord.id,
        version: pendingExactRecord.version,
        dirty: false,
        newRecord: false,
        saving: false,
        saveError: "",
      };
      return {
        selectedTable,
        selectedProfileForTable,
        pendingExactRecord,
        lastRecord: pendingExactRecord,
        recordBuffers: [...state.recordBuffers, buffer],
        activeRecordBufferKey: buffer.key,
      };
    });
    return true;
  },
  openRecordBuffer: (selectedProfileForTable, selectedTable, newRecord = false, initialCarry, accountingContext) => {
    if (!selectedProfileForTable || !selectedTable) return false;
    wsPersist(WS_TABLE_KEY, selectedTable);
    wsPersist(WS_TABLE_PROFILE_KEY, selectedProfileForTable);
    set((state) => {
      const request: RecordBufferRequest | undefined = newRecord
        ? { sequence: nextRecordBufferRequest++, kind: "new", ...(initialCarry ? { initialCarry } : {}) }
        : undefined;
      if (request) {
        const reused = tableBuffer(state, selectedProfileForTable, selectedTable);
        if (reused) {
          return {
            selectedTable,
            selectedProfileForTable,
            pendingExactRecord: null,
            recordBuffers: withRequest(state.recordBuffers, reused.key, request),
            activeRecordBufferKey: reused.key,
          };
        }
      }
      const matching = !newRecord
        ? state.recordBuffers.filter((buffer) => buffer.profile === selectedProfileForTable
          && buffer.table === selectedTable
          && accountingRecordScope(buffer.accountingContext) === accountingRecordScope(accountingContext))
        : [];
      const existing = matching.find((buffer) => buffer.key === state.activeRecordBufferKey)
        ?? matching[matching.length - 1];
      if (existing) return { selectedTable, selectedProfileForTable, activeRecordBufferKey: existing.key };
      const key = recordBufferKey();
      const buffer: RecordBuffer = {
        key,
        draftId: key,
        profile: selectedProfileForTable,
        table: selectedTable,
        dirty: false,
        newRecord,
        ...(request ? { request } : {}),
        ...(accountingContext ? { accountingContext } : {}),
        saving: false,
        saveError: "",
      };
      return {
        selectedTable,
        selectedProfileForTable,
        pendingExactRecord: null,
        recordBuffers: [...state.recordBuffers, buffer],
        activeRecordBufferKey: buffer.key,
      };
    });
    return true;
  },
  activateRecordBuffer: (key) => set((state) => {
    const buffer = state.recordBuffers.find((candidate) => candidate.key === key);
    if (!buffer) return {};
    persistRecordBufferSelection(buffer);
    return {
      activeRecordBufferKey: key,
      selectedTable: buffer.table,
      selectedProfileForTable: buffer.profile,
      pendingExactRecord: null,
    };
  }),
  updateRecordBuffer: (key, update) => set((state) => ({
    recordBuffers: state.recordBuffers.map((buffer) => buffer.key === key ? { ...buffer, ...update } : buffer),
  })),
  closeRecordBuffer: (key) => set((state) => {
    const closingIndex = state.recordBuffers.findIndex((buffer) => buffer.key === key);
    if (closingIndex < 0) return {};
    const recordBuffers = state.recordBuffers.filter((buffer) => buffer.key !== key);
    if (state.activeRecordBufferKey !== key) return { recordBuffers };
    const next = recordBuffers[Math.max(0, closingIndex - 1)] ?? recordBuffers[0];
    if (!next) return { recordBuffers, activeRecordBufferKey: "" };
    persistRecordBufferSelection(next);
    return {
      recordBuffers,
      activeRecordBufferKey: next.key,
      selectedTable: next.table,
      selectedProfileForTable: next.profile,
      pendingExactRecord: null,
    };
  }),
  clearRecordBuffers: () => set({ recordBuffers: [], activeRecordBufferKey: "", recordBufferServerId: "", recordBufferUsername: "" }),
  resumeRecordBuffers: (recordBufferServerId, recordBufferUsername) => set((state) => {
    const sameOwner = state.recordBufferServerId === recordBufferServerId
      && state.recordBufferUsername === recordBufferUsername;
    if (sameOwner) return { recordBufferServerId, recordBufferUsername };
    workspaceOwner = JSON.stringify([recordBufferServerId, recordBufferUsername]);
    return { recordBuffers: [], activeRecordBufferKey: "", recordBufferServerId, recordBufferUsername,
      profiles: [], tables: [], selectedProfile: wsStored(WS_PROFILE_KEY), selectedTable: wsStored(WS_TABLE_KEY),
      selectedProfileForTable: wsStored(WS_TABLE_PROFILE_KEY), pendingExactRecord: null,
      lastRecord: wsStoredRecord(), recentRecords: wsStoredRecentRecords() };
  }),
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
