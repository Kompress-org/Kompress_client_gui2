import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { useWorkspace } from "@/workspace/store";
import { RecordDelivery, restricted, type RecordStatus } from "../lib/lifecycle";
import { protectionApi } from "./api";
import { intentOf, type Intent, type ProtectedRecord, type Target } from "./model";
import { askProtection } from "./questions";
import { protectedFor, type View } from "./views";
import { recordViews } from "./window";

/** Follows the record a form or grid shows, and asks before a protected change of it. */
export function useProtection(target: Target | null, { revision = "0", epoch, active, busy, delay = target?.ownerColumn ? 300 : 0 }: {
  revision?: string; epoch: number; active: boolean;
  /** The view is on its way to another record. */
  busy: boolean;
  delay?: number;
}) {
  const record = target?.record;
  const [result, setResult] = useState<{ view: View; row?: RecordStatus; error?: string }>();
  const [refresh, reload] = useState(0);
  const inProfile = useWorkspace(state => record?.profile === "global" || record?.profile === state.selectedProfile);
  const view = useMemo<View | null>(() => {
    if (!record || !inProfile) return null;
    const shown: View = {
      record, loading: true,
      update: row => setResult({ view: shown, row }),
      refresh: () => reload(n => n + 1),
    };
    return shown;
  }, [record?.profile, record?.table, record?.id, inProfile]);
  useLayoutEffect(() => { if (busy) return recordViews.hold(); }, [busy]);
  useLayoutEffect(() => { if (view) return recordViews.show(view); }, [view]);

  useEffect(() => {
    if (!view) return;
    let valid = true;
    const load = () => {
      const previous = view.row;
      // An answer from before an unlock must not replace what the unlock returned.
      void protectionApi.status(view.record).then(row => {
        if (valid && previous === view.row) recordViews.receive(view.record, row);
      }, error => {
        if (!valid) return;
        view.loading = false;
        recordViews.settle();
        setResult({ view, row: view.row, error: translateError(error) });
      });
    };
    const timer = delay ? window.setTimeout(load, delay) : undefined;
    if (!delay) load();
    return () => { valid = false; window.clearTimeout(timer); };
  }, [view, revision, epoch, refresh, delay]);

  const current = result?.view === view ? result : undefined;
  const status = current?.row;
  useEffect(() => {
    if (!view || !status?.unlock) return;
    const remaining = Date.parse(status.unlock.locksAt) - Date.now();
    const timer = window.setTimeout(view.refresh, remaining > 0 ? remaining + 100 : 10_000);
    return () => window.clearTimeout(timer);
  }, [view, status]);

  const [asking, setAsking] = useState<AbortController>();
  const pending = useRef<AbortController | undefined>(undefined);
  useLayoutEffect(() => () => pending.current?.abort(), [view, active]);

  /** True when it asked. `resume` then repeats the attempt after the right code. */
  function ask(intent: Intent, resume: () => void, on: ProtectedRecord | undefined = record) {
    if (!on || !active) return false;
    return recordViews.intercept({ record: on, intent }, async prompt => {
      if (pending.current) return false;
      const controller = new AbortController();
      pending.current = controller;
      setAsking(controller);
      try { return await askProtection({ ...prompt, signal: controller.signal }); }
      finally { pending.current = undefined; setAsking(undefined); }
    }, resume);
  }
  function guard(columns: string[], resume: () => void, line = target) {
    const intent = line && intentOf(line, columns);
    return !!intent && ask(intent, resume, line.record);
  }
  /** Moving through the fields passes a protected one like a calculated one. */
  function covers(column: string, line = target) {
    const intent = line && intentOf(line, [column]);
    return !!intent && protectedFor(recordViews.status(line.record), intent);
  }

  // Settlement can advance the revision before the form reloads. The delivery
  // lock still shows then, without changing the revision used to save a draft.
  const differs = !!status?.supported && revision !== "0" && status.revision !== revision
    && !(restricted(status) && status.deliveryState !== RecordDelivery.None);
  const error = differs ? tr("row-status-stale") : current?.error;
  return { record, unlock: status?.unlock, row: error ? undefined : status, error, asking: !!asking, ask, guard, covers };
}

export type Protection = ReturnType<typeof useProtection>;
