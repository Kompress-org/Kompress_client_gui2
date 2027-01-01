import { create } from "zustand";
import type { AccountingRecordContext } from "@/modules/accounting/lib/accountingWorkspace";
import { buffersApi, type BuffersSnapshot, type KeptEdits, type RecordBufferView, type RecordCloseReason, type RecordTab } from "@/records/buffers";
import { sameRow, unfinishedEntry, type RowKey } from "@/records/lib/rowKey";
import { patchRecordBuffer, type RecordBufferUpdate } from "@/records/lib/recordBufferUpdate";
import { useRecordLayout } from "@/records/lib/recordLayoutStore";
import { recordTabLayout } from "@/records/panes/recordTabs";
import {
  protectedRecordBuffers, recordBeside, recordPaneSelection, selectRecordPane, showsRecord, splitRecordSeed,
  type RecordPaneDirection, type RecordPanes, type RecordPaneTarget,
} from "@/records/panes/workspace";
import { translateError } from "@/i18n";
import { showErrorDialog } from "@/shared/utils/errorDialog";
import type { CarryFields, EffectiveCarryRules } from "@/tables/lib/carryMappings";
import type { FormFilter } from "@/records/lib/state";
import type { RecordOrigin } from "@/records/recordOrigin/origin";
import { exactRecordTarget, takeExactRecordTarget, type ExactRecordTarget, type RecordId } from "@/records/lib/openExactRecord";
import { parseRecentRecords, reconcileRecentRecords, rememberRecentRecord } from "@/records/lib/recentRecords";
import { navigationHistoryStore } from "@/workspace/navigationHistory";
import { activeProfileApi, inActiveProfile, profilesInScope } from "./profile_switch/activeProfile";
import { wayOf, type RecordWay, type Way } from "./way/way";

export type CarryRulesUpdate = {
  serverId: string;
  userId: string;
  profile: string;
  table: string;
  carry: EffectiveCarryRules;
};

export const useCarryRulesUpdate = create<{ latest: CarryRulesUpdate | null }>(() => ({ latest: null }));

export type WorkspaceState = {
  profiles: string[];
  selectedProfile: string;
  tables: any[];
  selectedTable: string;
  selectedProfileForTable: string;
  pendingExactRecord: ExactRecordTarget | null;
  lastRecord: ExactRecordTarget | null;
  recentRecords: ExactRecordTarget[];
  recordBuffers: RecordBuffer[];
  recordPlaces: RecordTab[];
  recordPanes: RecordPanes | null;
  buffersPending: number;
  activeRecordBufferKey: string;
  recordBufferServerId: string;
  recordBufferUsername: string;
  recordDataRevision: number;
  bumpRecordDataRevision: () => void;
  /** The search index caught up with saved rows. Only views that read from it follow this. */
  searchIndexRevision: number;
  bumpSearchIndexRevision: () => void;
  schemaRevision: number;
  bumpSchemaRevision: () => void;
  setProfiles: (p: string[]) => void;
  /** Only for a profile the person chose, or none after theirs was deleted. Shows it once Tauri has made it the active one. */
  setSelectedProfile: (p: string) => Promise<void>;
  setTables: (t: any[]) => void;
  /** A table outside the selected and the shared profile is not selected, and opening one returns false. */
  setSelectedTable: (t: string, profile: string) => void;
  openExactRecord: (profile: string, table: string, id: unknown, accountingContext?: AccountingRecordContext, way?: Way) => boolean;
  openRecordBuffer: (profile: string, table: string, newRecord?: boolean, initialCarry?: InitialCarry, accountingContext?: AccountingRecordContext, way?: Way) => boolean;
  activateRecordBuffer: (key: string) => void;
  splitRecordPane: (direction: RecordPaneDirection) => void;
  focusRecordPane: (forward: boolean) => void;
  closeRecordPane: () => void;
  /** Back to one pane: the first stays, the second keeps its tab and edits. */
  unsplitRecordPanes: () => void;
  openRecordBeside: (target: RecordPaneTarget, keepSource?: string) => void;
  switchRecordBuffer: (forward: boolean) => void;
  keepRecordRow: (key: string, edits: KeptEdits) => void;
  releaseRecordRow: (key: string, row: RowKey) => void;
  forgetShownRow: (key: string) => void;
  openKeptRow: (key: string, row: RowKey) => void;
  dropKeptRows: () => void;
  updateRecordBuffer: (key: string, update: RecordBufferUpdate) => void;
  closeRecordTab: (keys: string[], reason: RecordCloseReason) => void;
  releaseUnusedViews: () => void;
  clearRecordBuffers: () => void;
  /** Wait for it before showing the app: until then Tauri refuses this person's profile. */
  resumeRecordBuffers: (serverId: string, username: string) => Promise<void>;
  consumeExactRecord: (profile: string, table: string) => RecordId | null;
  rememberRecord: (profile: string, table: string, id: RecordId, label?: string) => void;
  reconcileRecentRecords: (availableProfiles: ReadonlySet<string>, availableTablesByProfile: ReadonlyMap<string, ReadonlySet<string>>) => void;
  clearRememberedRecord: (profile: string, table: string) => void;
};

export type InitialCarry = {
  mappings: CarryFields; sources: Record<string, string>; filter: FormFilter | null;
  /** Values another page knows, by column. What the new row can not take stays empty. */
  known?: Record<string, string>;
  origin?: RecordOrigin;
};

/** What an open buffer is asked to show next: a record, or a new entry. */
export type RecordBufferRequest = { sequence: number }
  & ({ kind: "record"; target: ExactRecordTarget } | { kind: "new"; initialCarry?: InitialCarry });

export type RecordBuffer = {
  way?: RecordWay;
  accountingContext?: AccountingRecordContext;
  initialFieldKey?: string;
  request?: RecordBufferRequest;
  origin?: RecordOrigin;
  key: string;
  profile: string;
  ownerProfile?: string;
  table: string;
  id?: RecordId;
  label?: string;
  dirty: boolean;
  editingId?: RecordId;
  /** The grid can edit a different record from the one last opened in the form. */
  gridEditId?: RecordId;
  gridSelectedId?: RecordId;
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

type BufferPatch = (buffer: RecordBuffer, created: boolean, source?: RecordBuffer) => Partial<RecordBuffer>;
type BufferCall = (source?: RecordBuffer) => Promise<BuffersSnapshot> | null;
type PendingChange = { focus: string } | { drafts: string | null };
const pendingChanges = new Set<PendingChange>();
let ownerGeneration = 0;
let profileGeneration = 0;
let settledActiveKey = "";

/** Tauri owns which buffers exist, their order and the active one; React keeps each one's editor status. */
function adoptSnapshot(state: WorkspaceState, snapshot: BuffersSnapshot, sameProfile: boolean, patch?: BufferPatch): Partial<WorkspaceState> {
  const known = new Map(state.recordBuffers.map((buffer) => [buffer.key, buffer]));
  const source = known.get(settledActiveKey);
  settledActiveKey = snapshot.active === null ? "" : String(snapshot.active);
  const pending = [...pendingChanges];
  const recordBuffers = snapshot.buffers.map((view) => {
    const existing = known.get(String(view.key));
    const buffer = !existing ? recordBuffer(view)
      : pending.some((change) => "drafts" in change && (change.drafts === null || change.drafts === existing.key)) ? existing
      : existing.kept.length === 0 && view.kept.length === 0 ? existing
      : { ...existing, kept: view.kept };
    return patch && buffer.key === settledActiveKey ? { ...buffer, ...patch(buffer, !existing, source) } : buffer;
  });
  const recordPlaces = snapshot.tabs;
  if (!sameProfile) return { recordBuffers, recordPlaces };
  const clicks = pending.flatMap((change) => "focus" in change ? [change.focus] : []);
  const selection = recordPaneSelection(snapshot, state.selectedProfile, clicks);
  const active = recordBuffers.find((buffer) => buffer.key === selection.activeRecordBufferKey);
  if (!active) return { recordBuffers, recordPlaces, ...selection };
  persistRecordBufferSelection(active);
  return { recordBuffers, recordPlaces, ...selection, selectedTable: active.table, selectedProfileForTable: active.profile };
}

// One change at a time, so each snapshot lands on the state the next change sees.
let buffersQueue: Promise<void> = Promise.resolve();

function changeBuffers(call: BufferCall, patch?: BufferPatch, pending?: PendingChange): void {
  const owner = ownerGeneration;
  const profile = profileGeneration;
  if (pending) pendingChanges.add(pending);
  buffersQueue = buffersQueue.then(async () => {
    if (owner !== ownerGeneration) return;
    const source = useWorkspace.getState().recordBuffers.find((buffer) => buffer.key === settledActiveKey);
    const snapshot = await call(source);
    if (!snapshot || owner !== ownerGeneration) return;
    if (pending) pendingChanges.delete(pending);
    useWorkspace.setState((state) => adoptSnapshot(state, snapshot, profile === profileGeneration, patch));
  }).catch((error) => {
    if (owner === ownerGeneration) showErrorDialog(translateError(error));
  }).finally(() => {
    if (pending) pendingChanges.delete(pending);
    useWorkspace.setState((state) => ({ buffersPending: state.buffersPending - 1 }));
  });
  useWorkspace.setState((state) => ({ buffersPending: state.buffersPending + 1 }));
}

function changePane(call: BufferCall, patch?: BufferPatch, pending?: PendingChange) {
  const profile = profileGeneration;
  changeBuffers((source) => profile === profileGeneration ? call(source) : null, patch, pending);
}

/** Resolves once every buffer change asked for so far is shown. */
export function recordBuffersSettled(): Promise<void> {
  return buffersQueue;
}

let profileQueue: Promise<void> = Promise.resolve();

/** One change at a time, so the profile shown last is the one Tauri has active. */
function activateProfile(chosen: () => string): Promise<void> {
  const owner = ownerGeneration;
  const change = profileQueue.then(async () => {
    // What was asked for in the old profile must reach Tauri before it is left.
    await buffersQueue;
    if (owner !== ownerGeneration) return;
    const profile = chosen();
    await activeProfileApi.select(profile);
    if (owner === ownerGeneration) showProfile(profile);
  });
  profileQueue = change.catch(() => {});
  return change;
}

function showProfile(selectedProfile: string) {
  wsPersist(WS_PROFILE_KEY, selectedProfile);
  const state = useWorkspace.getState();
  if (selectedProfile === state.selectedProfile) return;
  profileGeneration++;
  for (const change of pendingChanges) if ("focus" in change) pendingChanges.delete(change);
  const active = state.recordBuffers.find((buffer) => buffer.key === state.activeRecordBufferKey);
  const activeRecordBufferKey = active && inActiveProfile(active.profile, selectedProfile) ? active.key : "";
  useWorkspace.setState({ selectedProfile, activeRecordBufferKey, recordPanes: null, pendingExactRecord: null });
  // A table of the profile left behind must not stay the target of the table tools.
  const owner = state.selectedProfileForTable || state.selectedTable && state.selectedProfile;
  if (owner && !inActiveProfile(owner, selectedProfile)) state.setSelectedTable("", "");
  if (state.recordPanes || state.buffersPending) changeBuffers(() => buffersApi.pane({ kind: "reset" }));
}

function resetBuffers() {
  ownerGeneration++;
  pendingChanges.clear();
  settledActiveKey = "";
  changeBuffers(buffersApi.clear);
}

function selectBuffer(state: WorkspaceState, buffer: RecordBuffer) {
  persistRecordBufferSelection(buffer);
  return {
    recordPanes: selectRecordPane(state.recordPanes, state.activeRecordBufferKey, buffer.key),
    activeRecordBufferKey: buffer.key, selectedTable: buffer.table, selectedProfileForTable: buffer.profile, pendingExactRecord: null,
  };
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
export function workspaceOwnerKey(serverId: string, userId: string): string {
  return serverId && userId ? JSON.stringify([serverId, userId]) : "signed-out";
}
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
    return exactRecordTarget(String(parsed.profile ?? ""), String(parsed.table ?? ""), parsed.id, parsed.label);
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
  selectedProfile: "",
  tables: [],
  selectedTable: wsStored(WS_TABLE_KEY),
  selectedProfileForTable: wsStored(WS_TABLE_PROFILE_KEY),
  pendingExactRecord: wsStoredRecord(),
  lastRecord: wsStoredRecord(),
  recentRecords: wsStoredRecentRecords(),
  recordBuffers: [],
  recordPlaces: [],
  recordPanes: null,
  buffersPending: 0,
  activeRecordBufferKey: "",
  recordBufferServerId: "",
  recordBufferUsername: "",
  recordDataRevision: 0,
  bumpRecordDataRevision: () => set((state) => ({ recordDataRevision: state.recordDataRevision + 1 })),
  searchIndexRevision: 0,
  bumpSearchIndexRevision: () => set((state) => ({ searchIndexRevision: state.searchIndexRevision + 1 })),
  schemaRevision: 0,
  bumpSchemaRevision: () => set((state) => ({ schemaRevision: state.schemaRevision + 1 })),
  setProfiles: (profiles) => set({ profiles }),
  setSelectedProfile: (profile) => activateProfile(() => profile),
  setTables: (tables) => set({ tables }),
  setSelectedTable: (selectedTable, selectedProfileForTable) => {
    if (selectedTable && !inActiveProfile(selectedProfileForTable, get().selectedProfile)) return;
    wsPersist(WS_TABLE_KEY, selectedTable);
    wsPersist(WS_TABLE_PROFILE_KEY, selectedProfileForTable);
    wsPersistRecord(null);
    set({ selectedTable, selectedProfileForTable, pendingExactRecord: null, lastRecord: null });
  },
  openExactRecord: (selectedProfileForTable, selectedTable, id, accountingContext, way) => {
    const pendingExactRecord = exactRecordTarget(selectedProfileForTable, selectedTable, id);
    if (!pendingExactRecord || !inActiveProfile(selectedProfileForTable, get().selectedProfile)) return false;
    navigationHistoryStore.getState().push({
      profile: selectedProfileForTable,
      table: selectedTable,
      recordId: pendingExactRecord.id,
      way,
    });
    wsPersist(WS_TABLE_KEY, selectedTable);
    wsPersist(WS_TABLE_PROFILE_KEY, selectedProfileForTable);
    wsPersistRecord(pendingExactRecord);
    set({ selectedTable, selectedProfileForTable, pendingExactRecord, lastRecord: pendingExactRecord });
    const context = { way: way && { id: pendingExactRecord.id, steps: way }, ...(accountingContext ? { accountingContext } : {}) };
    changeBuffers((source) => {
      const { recordBuffers, recordPanes } = get();
      const shown = source && showsRecord(source, pendingExactRecord) ? source
        : recordBuffers.find((buffer) => showsRecord(buffer, pendingExactRecord));
      if (shown) return buffersApi.activate(Number(shown.key));
      const protectedKeys = recordPanes ? protectedRecordBuffers(recordBuffers, false) : [];
      return buffersApi.openTable(selectedProfileForTable, selectedTable, protectedKeys);
    }, (buffer, created) => {
      if (created) return { id: pendingExactRecord.id, ...context };
      if (showsRecord(buffer, pendingExactRecord)) return context;
      return { request: { sequence: nextRecordBufferRequest++, kind: "record", target: pendingExactRecord }, ...context };
    });
    return true;
  },
  openRecordBuffer: (selectedProfileForTable, selectedTable, newRecord = false, initialCarry, accountingContext, way) => {
    if (!selectedTable || !inActiveProfile(selectedProfileForTable, get().selectedProfile)) return false;
    // The invoice checklist can resume a new entry in another pane or a hidden tab.
    if (newRecord && !initialCarry) {
      const { recordBuffers } = get();
      const unfinished = unfinishedEntry(recordBuffers, selectedProfileForTable, selectedTable);
      if (unfinished) {
        if (unfinished.newRecord && unfinished.dirty) get().activateRecordBuffer(unfinished.key);
        else {
          if (way) navigationHistoryStore.getState().push({ profile: selectedProfileForTable, table: selectedTable, way });
          get().openKeptRow(unfinished.key, { kind: "new" });
        }
        return true;
      }
      const prefilled = way && recordBuffers.find(buffer => buffer.profile === selectedProfileForTable
        && buffer.table === selectedTable && buffer.newRecord && wayOf(buffer) === way);
      if (prefilled) {
        get().activateRecordBuffer(prefilled.key);
        return true;
      }
    }
    navigationHistoryStore.getState().push({ profile: selectedProfileForTable, table: selectedTable, way });
    wsPersist(WS_TABLE_KEY, selectedTable);
    wsPersist(WS_TABLE_PROFILE_KEY, selectedProfileForTable);
    set({ selectedTable, selectedProfileForTable, pendingExactRecord: null });
    changeBuffers(() => {
      const { recordBuffers, recordPanes } = get();
      const protectedKeys = recordPanes && newRecord ? protectedRecordBuffers(recordBuffers, true) : [];
      return buffersApi.openTable(selectedProfileForTable, selectedTable, protectedKeys);
    }, (buffer, created) => ({
      way: way && { steps: way },
      // Reopening the shown entry must keep even the values filled in before the person typed.
      ...(newRecord && !(way && !initialCarry && buffer.newRecord) ? {
        ...(created ? { newRecord: true } : {}),
        request: { sequence: nextRecordBufferRequest++, kind: "new" as const, ...(initialCarry ? { initialCarry } : {}) },
        ...(initialCarry?.origin ? { origin: initialCarry.origin } : {}),
      } : {}),
      ...(accountingContext ? { accountingContext } : {}),
    }));
    return true;
  },
  activateRecordBuffer: (key) => {
    const buffer = get().recordBuffers.find((candidate) => candidate.key === key);
    if (!buffer || !inActiveProfile(buffer.profile, get().selectedProfile)) return;
    navigationHistoryStore.getState().push({
      profile: buffer.profile,
      table: buffer.table,
      recordId: buffer.id,
      label: buffer.label,
      way: wayOf(buffer),
    });
    set(selectBuffer(get(), buffer));
    changeBuffers(() => buffersApi.activate(Number(key)), undefined, { focus: key });
  },
  splitRecordPane: (direction) => {
    changePane((source) => {
      if (!source || !inActiveProfile(source.profile, get().selectedProfile)) return null;
      return buffersApi.pane({ kind: "split", direction });
    }, (_, created, source) => created && source ? splitRecordSeed(source) : {});
  },
  focusRecordPane: (forward) => {
    set({ pendingExactRecord: null });
    changePane(() => buffersApi.pane({ kind: "focus", forward }));
  },
  closeRecordPane: () => {
    set({ pendingExactRecord: null });
    changePane(() => buffersApi.pane({ kind: "close" }));
  },
  unsplitRecordPanes: () => {
    set({ pendingExactRecord: null });
    changePane(() => buffersApi.pane({ kind: "unsplit" }));
  },
  openRecordBeside: (target, keepSource) => {
    let seed: Partial<RecordBuffer> = {};
    changePane((source) => {
      const { recordBuffers, selectedProfile } = get();
      if (keepSource && source?.key !== keepSource) return null;
      const open = recordBeside(recordBuffers, source?.key ?? "", selectedProfile, target);
      if (!open) return null;
      seed = open.seed;
      const { destination, exact } = open;
      const entry = destination.kind === "buffer"
        ? recordBuffers.find((buffer) => Number(buffer.key) === destination.key) : undefined;
      const table = destination.kind === "table" ? destination : entry;
      if (table && !keepSource) navigationHistoryStore.getState().push({
        profile: table.profile, table: table.table, recordId: exact?.id ?? entry?.id,
        way: entry && wayOf(entry),
      });
      set({ pendingExactRecord: null });
      if (!source || !inActiveProfile(source.profile, selectedProfile)) {
        return destination.kind === "buffer" ? buffersApi.activate(destination.key)
          : buffersApi.openTable(destination.profile, destination.table, recordBuffers.map((buffer) => Number(buffer.key)));
      }
      return buffersApi.pane({ kind: "beside", target: destination });
    }, (_, created) => created ? seed : {});
    // Tauri activates the destination to seed its editor. Queue the source now so
    // the list never briefly targets the other pane and later clicks still win.
    if (keepSource) changePane(
      (active) => active?.key !== keepSource && get().recordPanes?.keys.includes(keepSource)
        ? buffersApi.activate(Number(keepSource)) : null,
      undefined, { focus: keepSource },
    );
  },
  switchRecordBuffer: (forward) => {
    const profiles = profilesInScope(get().selectedProfile);
    const scope = useRecordLayout.getState().tabScope;
    let open: RowKey | null = null;
    changeBuffers(async (source) => {
      const state = get();
      const { shared } = recordTabLayout({ ...state, activeRecordBufferKey: source?.key ?? "" });
      const result = await buffersApi.switch(forward, profiles, scope, shared);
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
    // The edit guard in another editor needs the row even while Tauri is still receiving it.
    set((state) => ({ recordBuffers: state.recordBuffers.map((candidate) => candidate.key === key
      ? { ...candidate, kept: [...candidate.kept.filter((kept) => !sameRow(kept.row, edits.row)), edits] } : candidate) }));
    changeBuffers(() => buffersApi.keepRow(Number(key), edits), undefined, { drafts: key });
  },
  releaseRecordRow: (key, row) => {
    const buffer = get().recordBuffers.find((candidate) => candidate.key === key);
    if (!buffer || !buffer.kept.some((kept) => sameRow(kept.row, row))) return;
    set((state) => ({ recordBuffers: state.recordBuffers.map((candidate) => candidate.key === key
      ? { ...candidate, kept: candidate.kept.filter((kept) => !sameRow(kept.row, row)) } : candidate),
      recordPlaces: state.recordPlaces.filter((tab) => tab.kind !== "kept" || String(tab.key) !== key || !sameRow(tab.row, row)) }));
    changeBuffers(() => buffersApi.releaseRow(Number(key), row), undefined, { drafts: key });
  },
  forgetShownRow: (key) => {
    const buffer = get().recordBuffers.find((candidate) => candidate.key === key);
    if (!buffer) return;
    changeBuffers(() => buffersApi.forgetShown(Number(key)));
  },
  dropKeptRows: () => {
    set((state) => ({ recordBuffers: state.recordBuffers.map((buffer) => ({ ...buffer, kept: [] })),
      recordPlaces: state.recordPlaces.filter((tab) => tab.kind === "buffer") }));
    changeBuffers(buffersApi.dropKept, undefined, { drafts: null });
  },
  openKeptRow: (key, row) => {
    const buffer = get().recordBuffers.find((candidate) => candidate.key === key);
    if (!buffer || !inActiveProfile(buffer.profile, get().selectedProfile)) return;
    set(selectBuffer(get(), buffer));
    changeBuffers(() => buffersApi.activate(Number(key), row), (active) => {
      const request = keptRowRequest(active, row);
      if (row.kind === "new" && active.origin) return { request, way: { steps: active.origin.way } };
      return request ? { request } : {};
    }, { focus: key });
  },
  updateRecordBuffer: (key, update) => set((state) => patchRecordBuffer(state, key, update)),
  closeRecordTab: (keys, reason) => {
    const profiles = profilesInScope(get().selectedProfile);
    set({ pendingExactRecord: null });
    changeBuffers(() => buffersApi.close(keys.map(Number), profiles, reason));
  },
  releaseUnusedViews: () => {
    changeBuffers(() => {
      // Re-evaluate after queued navigation or draft changes. A hidden view
      // may have become the only copy of a saved record in the meantime.
      const state = get();
      const { unused, shared } = recordTabLayout(state);
      return unused.length ? buffersApi.close(unused, profilesInScope(state.selectedProfile), { unusedView: shared }) : null;
    });
  },
  clearRecordBuffers: () => {
    navigationHistoryStore.getState().reset();
    // Signing out ended the active profile in Tauri too. The choice stays stored for the next time.
    set({ selectedProfile: "", recordBuffers: [], recordPlaces: [], recordPanes: null, activeRecordBufferKey: "", pendingExactRecord: null,
      recordBufferServerId: "", recordBufferUsername: "" });
    resetBuffers();
  },
  resumeRecordBuffers: (recordBufferServerId, recordBufferUsername) => {
    const state = get();
    // Tauri has no profile after a start or a sign-out, also one from the lock screen that kept everything open here.
    const resumed = () => activateProfile(() => get().selectedProfile);
    if (state.recordBufferServerId === recordBufferServerId && state.recordBufferUsername === recordBufferUsername) return resumed();
    resetBuffers();
    navigationHistoryStore.getState().reset();
    workspaceOwner = workspaceOwnerKey(recordBufferServerId, recordBufferUsername);
    const selectedProfile = wsStored(WS_PROFILE_KEY);
    const table = inActiveProfile(wsStored(WS_TABLE_PROFILE_KEY), selectedProfile);
    set({ recordBuffers: [], recordPlaces: [], recordPanes: null, activeRecordBufferKey: "", recordBufferServerId, recordBufferUsername,
      profiles: [], tables: [], selectedProfile, selectedTable: table ? wsStored(WS_TABLE_KEY) : "",
      selectedProfileForTable: table ? wsStored(WS_TABLE_PROFILE_KEY) : "", pendingExactRecord: null,
      lastRecord: wsStoredRecord(), recentRecords: wsStoredRecentRecords() });
    return resumed();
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
  rememberRecord: (profile, table, id, label) => {
    const target = exactRecordTarget(profile, table, id, label);
    if (target) {
      if (target.label) {
        navigationHistoryStore.getState().updateCurrentLabel(
          { profile: target.profile, table: target.table, recordId: target.id },
          target.label,
        );
      }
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
