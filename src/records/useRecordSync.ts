import { Channel, invoke } from "@tauri-apps/api/core";
import { useEffect } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import { useAuth } from "@/auth/store";
import { translate as tr } from "@/i18n";
import { useWorkspace } from "@/workspace/store";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { syncDataMenu, type RemoteMenu } from "./lib/dataMenuSync";
import { useRecordLayout } from "./lib/recordLayoutStore";
import { dataMenuKey } from "./lib/recordViewPreference";
import { invalidateRecordNavigation } from "./lib/recordPrefetch";
import { addRecordChange, type PendingRows, type RecordInvalidation, type RowChanges } from "./lib/recordRefresh";

type Change = { kind: "resync" } | RecordInvalidation | { kind: "searchIndex"; table: string } | { kind: "dataMenu"; table: string };
type Subscriber = (profile: string, rows: RowChanges) => boolean;
const subscribers = new Set<Subscriber>();
export const useRecordFeed = create<{ disconnected: boolean }>(() => ({ disconnected: false }));

export function onRecordChanges(subscriber: Subscriber) {
  subscribers.add(subscriber);
  return () => { subscribers.delete(subscriber); };
}

export function useRecordSync() {
  const session = useWorkspaceSession();
  const ready = useAuth(s => s.authenticated && !s.requiresSecuritySetup && !s.enrollmentCodes.length);
  const permissions = useAuth(s => s.permissions);
  const profile = useWorkspace(s => s.selectedProfile);

  useEffect(() => {
    if (!session || !profile || !ready) return;
    const { serverId, userId } = useAuth.getState();
    let closed = false;
    const current = () => !closed && session.isCurrent() && useWorkspace.getState().selectedProfile === profile;
    const menus = new Map<string, ReturnType<typeof syncDataMenu>>();
    const keyOf = (table: string) => dataMenuKey(serverId, userId, profile, table);
    let applying = false;
    let connected = false;
    function openTables() {
      if (!current()) return;
      for (const buffer of useWorkspace.getState().recordBuffers) {
        if (buffer.profile !== profile && buffer.profile !== "global") continue;
        const table = buffer.table;
        if (menus.has(table)) continue;
        const key = keyOf(table);
        const target = { profileName: profile, tableName: table };
        const menu = syncDataMenu({
          read: () => useRecordLayout.getState().dataMenus[key],
          apply(layout) {
            if (!current()) return;
            applying = true;
            try { useRecordLayout.getState().setDataMenu(key, layout); }
            finally { applying = false; }
          },
          get: () => current() ? invoke<RemoteMenu>("get_data_menu", target) : Promise.reject(),
          put: (expectedRevision, layout) => current()
            ? invoke<RemoteMenu | null>("put_data_menu", { ...target, expectedRevision, layout })
            : Promise.reject(),
          conflict: () => { if (current()) toast.warning(tr("data-menu-sync-conflict", { table })); },
        });
        menus.set(table, menu);
        if (connected) void menu.refresh();
      }
    }
    openTables();
    const unsubscribeBuffers = useWorkspace.subscribe((next, prev) => {
      if (next.recordBuffers !== prev.recordBuffers) openTables();
    });
    const unsubscribeLayout = useRecordLayout.subscribe((next, prev) => {
      if (!current() || applying || next.dataMenus === prev.dataMenus) return;
      for (const [table, menu] of menus) {
        const key = keyOf(table);
        if (next.dataMenus[key] !== prev.dataMenus[key]) void menu.changed();
      }
    });

    // Batch related stock, ledger and source-row commits into one cache invalidation.
    let rows: PendingRows = new Map();
    let indexed = new Set<string>();
    let resync = false;
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    function flush() {
      flushTimer = undefined;
      if (!current()) return;
      const batch = resync ? null : rows;
      const searched = resync ? null : indexed;
      rows = new Map();
      indexed = new Set();
      resync = false;
      const ws = useWorkspace.getState();
      const open = (tables: { has(table: string): boolean } | null) =>
        ws.recordBuffers.some(b => (b.profile === profile || b.profile === "global") && (!tables || tables.has(b.table)));
      if (open(searched)) ws.bumpSearchIndexRevision();
      // Stored rows were already read again when they were saved.
      if (batch && !batch.size) return;
      invalidateRecordNavigation();
      session?.invalidateCounts();
      let affected = open(batch);
      for (const notify of subscribers) if (notify(profile, batch)) affected = true;
      if (affected) ws.bumpRecordDataRevision();
    }

    let id: number | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let delay = 1000;
    const stop = (handle: number) => invoke("stop_record_changes", { id: handle }).catch(() => {});
    function reconnect() {
      if (!current()) return;
      connected = false;
      useRecordFeed.setState({ disconnected: true });
      timer = setTimeout(connect, delay);
      delay = Math.min(delay * 2, 30000);
    }
    function connect() {
      if (!current()) return;
      const events = new Channel<Change | null>();
      events.onmessage = event => {
        if (!current()) return;
        if (!event) return reconnect();
        if (event.kind === "dataMenu") {
          void menus.get(event.table)?.refresh();
          return;
        }
        if (event.kind === "resync") {
          connected = true;
          delay = 1000;
          useRecordFeed.setState({ disconnected: false });
          for (const menu of menus.values()) void menu.refresh();
          resync = true;
        } else if (!resync) {
          if (event.kind === "searchIndex") indexed.add(event.table);
          else addRecordChange(rows, event);
        }
        flushTimer ??= setTimeout(flush, 100);
      };
      void invoke<number>("watch_record_changes", { profileName: profile, events }).then(handle => {
        if (!current()) void stop(handle);
        else id = handle;
      }, reconnect);
    }
    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      clearTimeout(flushTimer);
      if (id !== undefined) void stop(id);
      unsubscribeBuffers();
      unsubscribeLayout();
      for (const menu of menus.values()) menu.close();
    };
  }, [session, ready, permissions, profile]);
}
