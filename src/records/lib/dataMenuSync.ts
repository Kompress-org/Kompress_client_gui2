import type { DataMenuPreference } from "./recordViewPreference.ts";
import type { RowRevision } from "./rowRevision.ts";

export type RemoteMenu = { revision: RowRevision; layout: DataMenuPreference | null };

type MenuAccess = {
  read: () => DataMenuPreference | undefined;
  apply: (layout: DataMenuPreference | undefined) => void;
  get: () => Promise<RemoteMenu>;
  put: (revision: RowRevision, layout: DataMenuPreference | null) => Promise<RemoteMenu | null>;
  conflict: () => void;
};

/** One writer per signed-in profile and table. Changes made while a write is in flight are coalesced. */
export function syncDataMenu(access: MenuAccess) {
  let revision: RowRevision | undefined;
  let changed = false;
  let refresh = false;
  let running = false;
  let closed = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let backoff = 1000;

  async function drain() {
    if (closed || running) return;
    clearTimeout(retry);
    running = true;
    let writing = false;
    try {
      while (!closed && (refresh || changed)) {
        if (revision === undefined || !changed) {
          writing = false;
          refresh = false;
          const remote = await access.get();
          if (closed) return;
          revision = remote.revision;
          if (!changed) {
            // Adopt existing local customizations only on a server with no preference yet.
            if (revision === "0" && access.read()) changed = true;
            else access.apply(remote.layout ?? undefined);
          }
          continue;
        }
        writing = true;
        changed = false;
        const sent = access.read() ?? null;
        const saved = await access.put(revision, sent);
        if (closed) return;
        if (saved) {
          revision = saved.revision;
        } else {
          // A second device won. Never silently retry a stale layout over its newer choices.
          writing = false;
          const latest = await access.get();
          if (closed) return;
          revision = latest.revision;
          if (!changed) {
            if (JSON.stringify(sent) !== JSON.stringify(latest.layout)) access.conflict();
            access.apply(latest.layout ?? undefined);
          }
        }
      }
      backoff = 1000;
    } catch {
      if (closed) return;
      if (writing) changed = true;
      else refresh = true;
      retry = setTimeout(drain, backoff);
      backoff = Math.min(30000, backoff * 2);
    } finally {
      running = false;
    }
  }

  return {
    refresh() { refresh = true; return drain(); },
    changed() { changed = true; return drain(); },
    close() { closed = true; clearTimeout(retry); },
  };
}
