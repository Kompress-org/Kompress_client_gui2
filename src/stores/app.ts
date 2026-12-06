import type { AccountingRecordContext } from "@/modules/accounting/lib/accountingWorkspace";
import { buffersApi, type BuffersSnapshot, type KeptEdits, type RecordBufferView, type RecordTab } from "@/records/buffers";
import { sameRow, type RowKey } from "@/records/lib/rowKey";
import { showErrorDialog } from "@/shared/utils/errorDialog";
import type { CarryFields, EffectiveCarryRules } from "@/tables/lib/carryMappings";
import type { FormFilter } from "@/records/lib/state";
import { create } from "zustand";
import type { Connection } from "@/connection_management/api";
import { exactRecordTarget, takeExactRecordTarget, type ExactRecordTarget, type RecordId } from "@/records/lib/openExactRecord";
import { parseRecentRecords, reconcileRecentRecords, rememberRecentRecord } from "@/records/lib/recentRecords";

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

type CarryRulesUpdate = {
  serverId: string;
  userId: string;
  profile: string;
  table: string;
  carry: EffectiveCarryRules;
};

export const useCarryRulesUpdate = create<{ latest: CarryRulesUpdate | null }>(() => ({ latest: null }));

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
  recordTabs: RecordTab[];
  buffersPending: number;
  activeRecordBufferKey: string;
  recordBufferServerId: string;
  recordBufferUsername: string;
  recordDataRevision: number;
  bumpRecordDataRevision: () => void;
  schemaRevision: number;
  bumpSchemaRevision: () => void;
  setProfiles: (p: string[]) => void;
  setSelectedProfile: (p: string) => void;
  setTables: (t: any[]) => void;
  setSelectedTable: (t: string, profile: string) => void;
  openExactRecord: (profile: string, table: string, id: unknown, version?: unknown, accountingContext?: AccountingRecordContext) => boolean;
  openRecordBuffer: (profile: string, table: string, newRecord?: boolean, initialCarry?: InitialCarry, accountingContext?: AccountingRecordContext) => boolean;
  activateRecordBuffer: (key: string) => void;
  switchRecordBuffer: (forward: boolean) => void;
  keepRecordRow: (key: string, edits: KeptEdits) => void;
  releaseRecordRow: (key: string, row: RowKey) => void;
  forgetShownRow: (key: string) => void;
  openKeptRow: (key: string, row: RowKey) => void;
  dropKeptRows: () => void;
  updateRecordBuffer: (key: string, update: Partial<Pick<RecordBuffer, "id" | "version" | "dirty" | "newRecord" | "saving" | "saveError" | "accountingContext" | "request">>) => void;
  closeRecordBuffer: (key: string) => void;
  clearRecordBuffers: () => void;
  resumeRecordBuffers: (serverId: string, username: string) => void;
  consumeExactRecord: (profile: string, table: string) => RecordId | null;
  rememberRecord: (profile: string, table: string, id: RecordId, version?: unknown) => void;
  reconcileRecentRecords: (availableProfiles: ReadonlySet<string>, availableTablesByProfile: ReadonlyMap<string, ReadonlySet<string>>) => void;
  clearRememberedRecord: (profile: string, table: string) => void;
};

export type InitialCarry = { mappings: CarryFields; sources: Record<string, string>; filter: FormFilter | null };

/** What an open buffer is asked to show next: a record, or a new entry. */
export type RecordBufferRequest = { sequence: number }
  & ({ kind: "record"; target: ExactRecordTarget } | { kind: "new"; initialCarry?: InitialCarry });

export type RecordBuffer = {
  accountingContext?: AccountingRecordContext;
  request?: RecordBufferRequest;
  key: string;
  profile: string;
  table: string;
  id?: RecordId;
  version?: number;
  dirty: boolean;
  newRecord: boolean;
  saving: boolean;
  saveError: string;
  /** Other rows of the table whose unsaved edits were kept; Tauri owns the list. */
  kept: KeptEdits[];
};

let nextRecordBufferRequest = 1;

function recordBuffer(view: RecordBufferView): RecordBuffer {
  const key = String(view.key);
  return { key, profile: view.profile, table: view.table,
    dirty: false, newRecord: false, saving: false, saveError: "", kept: view.kept };
}

/** Asks a buffer to show one of its kept rows. */
function keptRowRequest(buffer: RecordBuffer, row: RowKey): RecordBufferRequest | undefined {
  if (row.kind === "new") return { sequence: nextRecordBufferRequest++, kind: "new" };
  const target = exactRecordTarget(buffer.profile, buffer.table, row.id);
  return target ? { sequence: nextRecordBufferRequest++, kind: "record", target } : undefined;
}

type BufferPatch = (buffer: RecordBuffer, created: boolean) => Partial<RecordBuffer>;

/** Tauri owns which buffers exist, their order and the active one; React keeps each one's editor status. */
function adoptSnapshot(state: WorkspaceState, snapshot: BuffersSnapshot, patch?: BufferPatch): Partial<WorkspaceState> {
  const known = new Map(state.recordBuffers.map((buffer) => [buffer.key, buffer]));
  const activeKey = snapshot.active === null ? "" : String(snapshot.active);
  const recordBuffers = snapshot.buffers.map((view) => {
    const existing = known.get(String(view.key));
    const buffer = existing ? { ...existing, kept: view.kept } : recordBuffer(view);
    return patch && buffer.key === activeKey ? { ...buffer, ...patch(buffer, !existing) } : buffer;
  });
  const active = recordBuffers.find((buffer) => buffer.key === activeKey);
  const recordTabs = snapshot.tabs;
  if (!active) return { recordBuffers, recordTabs, activeRecordBufferKey: "" };
  persistRecordBufferSelection(active);
  return { recordBuffers, recordTabs, activeRecordBufferKey: activeKey, selectedTable: active.table, selectedProfileForTable: active.profile };
}

// One change at a time, so each snapshot lands on the state the next change sees.
let buffersQueue: Promise<void> = Promise.resolve();

function changeBuffers(call: () => Promise<BuffersSnapshot>, patch?: BufferPatch): void {
  buffersQueue = buffersQueue.then(call).then((snapshot) => {
    useWorkspace.setState((state) => adoptSnapshot(state, snapshot, patch));
  }).catch((error) => showErrorDialog(String(error))).finally(() => {
    useWorkspace.setState((state) => ({ buffersPending: state.buffersPending - 1 }));
  });
  useWorkspace.setState((state) => ({ buffersPending: state.buffersPending + 1 }));
}

/** Resolves once every buffer change asked for so far is shown. */
export function recordBuffersSettled(): Promise<void> {
  return buffersQueue;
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

export const useWorkspace = create<WorkspaceState>((set, get) => ({
  profiles: [],
  selectedProfile: wsStored(WS_PROFILE_KEY),
  tables: [],
  selectedTable: wsStored(WS_TABLE_KEY),
  selectedProfileForTable: wsStored(WS_TABLE_PROFILE_KEY),
  pendingExactRecord: wsStoredRecord(),
  lastRecord: wsStoredRecord(),
  recentRecords: wsStoredRecentRecords(),
  recordBuffers: [],
  recordTabs: [],
  buffersPending: 0,
  activeRecordBufferKey: "",
  recordBufferServerId: "",
  recordBufferUsername: "",
  recordDataRevision: 0,
  bumpRecordDataRevision: () => set((state) => ({ recordDataRevision: state.recordDataRevision + 1 })),
  schemaRevision: 0,
  bumpSchemaRevision: () => set((state) => ({ schemaRevision: state.schemaRevision + 1 })),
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
  openExactRecord: (selectedProfileForTable, selectedTable, id, version, accountingContext) => {
    const pendingExactRecord = exactRecordTarget(selectedProfileForTable, selectedTable, id, version);
    if (!pendingExactRecord) return false;
    wsPersist(WS_TABLE_KEY, selectedTable);
    wsPersist(WS_TABLE_PROFILE_KEY, selectedProfileForTable);
    wsPersistRecord(pendingExactRecord);
    set({ selectedTable, selectedProfileForTable, pendingExactRecord, lastRecord: pendingExactRecord });
    const shown = get().recordBuffers.find((buffer) => sameRecordBuffer(buffer, pendingExactRecord));
    const context = accountingContext ? { accountingContext } : {};
    if (shown) {
      changeBuffers(() => buffersApi.activate(Number(shown.key)), () => context);
      return true;
    }
    changeBuffers(() => buffersApi.openTable(selectedProfileForTable, selectedTable), (_, created) => created
      ? { id: pendingExactRecord.id, version: pendingExactRecord.version, ...context }
      : { request: { sequence: nextRecordBufferRequest++, kind: "record", target: pendingExactRecord }, ...context });
    return true;
  },
  openRecordBuffer: (selectedProfileForTable, selectedTable, newRecord = false, initialCarry, accountingContext) => {
    if (!selectedProfileForTable || !selectedTable) return false;
    wsPersist(WS_TABLE_KEY, selectedTable);
    wsPersist(WS_TABLE_PROFILE_KEY, selectedProfileForTable);
    set({ selectedTable, selectedProfileForTable, pendingExactRecord: null });
    changeBuffers(() => buffersApi.openTable(selectedProfileForTable, selectedTable), (_, created) => ({
      ...(newRecord ? {
        ...(created ? { newRecord: true } : {}),
        request: { sequence: nextRecordBufferRequest++, kind: "new" as const, ...(initialCarry ? { initialCarry } : {}) },
      } : {}),
      ...(accountingContext ? { accountingContext } : {}),
    }));
    return true;
  },
  activateRecordBuffer: (key) => {
    const buffer = get().recordBuffers.find((candidate) => candidate.key === key);
    if (!buffer) return;
    persistRecordBufferSelection(buffer);
    set({ activeRecordBufferKey: key, selectedTable: buffer.table, selectedProfileForTable: buffer.profile, pendingExactRecord: null });
    changeBuffers(() => buffersApi.activate(Number(key)));
  },
  switchRecordBuffer: (forward) => {
    const profile = get().selectedProfile;
    let open: RowKey | null = null;
    changeBuffers(async () => {
      const result = await buffersApi.switch(forward, [profile, "global"]);
      open = result.open;
      return result.snapshot;
    }, (buffer) => {
      const request = open ? keptRowRequest(buffer, open) : undefined;
      return request ? { request } : {};
    });
  },
  keepRecordRow: (key, edits) => {
    const buffer = get().recordBuffers.find((candidate) => candidate.key === key);
    if (!buffer) return;
    changeBuffers(() => buffersApi.keepRow(buffer.profile, buffer.table, edits));
  },
  releaseRecordRow: (key, row) => {
    const buffer = get().recordBuffers.find((candidate) => candidate.key === key);
    if (!buffer || !buffer.kept.some((kept) => sameRow(kept.row, row))) return;
    set((state) => ({ recordBuffers: state.recordBuffers.map((candidate) => candidate.key === key
      ? { ...candidate, kept: candidate.kept.filter((kept) => !sameRow(kept.row, row)) } : candidate),
      recordTabs: state.recordTabs.filter((tab) => tab.kind !== "kept" || String(tab.key) !== key || !sameRow(tab.row, row)) }));
    changeBuffers(() => buffersApi.releaseRow(buffer.profile, buffer.table, row));
  },
  forgetShownRow: (key) => {
    const buffer = get().recordBuffers.find((candidate) => candidate.key === key);
    if (!buffer) return;
    changeBuffers(() => buffersApi.forgetShown(buffer.profile, buffer.table));
  },
  dropKeptRows: () => {
    set((state) => ({ recordBuffers: state.recordBuffers.map((buffer) => ({ ...buffer, kept: [] })),
      recordTabs: state.recordTabs.filter((tab) => tab.kind === "buffer") }));
    changeBuffers(buffersApi.dropKept);
  },
  openKeptRow: (key, row) => {
    const buffer = get().recordBuffers.find((candidate) => candidate.key === key);
    if (!buffer) return;
    persistRecordBufferSelection(buffer);
    set({ activeRecordBufferKey: key, selectedTable: buffer.table, selectedProfileForTable: buffer.profile, pendingExactRecord: null });
    changeBuffers(() => buffersApi.activate(Number(key), row), (active) => {
      const request = keptRowRequest(active, row);
      return request ? { request } : {};
    });
  },
  updateRecordBuffer: (key, update) => set((state) => ({
    recordBuffers: state.recordBuffers.map((buffer) => buffer.key === key ? { ...buffer, ...update } : buffer),
  })),
  closeRecordBuffer: (key) => {
    const profile = get().selectedProfile;
    set({ pendingExactRecord: null });
    changeBuffers(() => buffersApi.close(Number(key), [profile, "global"]));
  },
  clearRecordBuffers: () => {
    set({ recordBuffers: [], recordTabs: [], activeRecordBufferKey: "", recordBufferServerId: "", recordBufferUsername: "" });
    changeBuffers(buffersApi.clear);
  },
  resumeRecordBuffers: (recordBufferServerId, recordBufferUsername) => set((state) => {
    const sameOwner = state.recordBufferServerId === recordBufferServerId
      && state.recordBufferUsername === recordBufferUsername;
    if (sameOwner) return { recordBufferServerId, recordBufferUsername };
    changeBuffers(buffersApi.clear);
    workspaceOwner = JSON.stringify([recordBufferServerId, recordBufferUsername]);
    return { recordBuffers: [], recordTabs: [], activeRecordBufferKey: "", recordBufferServerId, recordBufferUsername,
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
