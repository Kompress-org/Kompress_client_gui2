import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { RecordDelivery, restricted, type RecordStatus } from "../lib/lifecycle";
import { protectionApi } from "./api";
import type { Intent, ProtectedRecord } from "./model";
import { askProtection } from "./questions";
import { useWorkspace } from "@/workspace/store";
import type { View } from "./views";
import { recordViews } from "./window";

export function useProtection(record: ProtectedRecord | null, revision: string, epoch: number,
  active: boolean, onRevision?: (before: string, after: string) => void, delay = 0, transitioning = false) {
  const [result, setResult] = useState<{ view: View; row?: RecordStatus; error?: string }>();
  const [refresh, reload] = useState(0);
  const revise = useRef(onRevision);
  revise.current = onRevision;
  const inProfile = useWorkspace(state => record?.profile === "global" || record?.profile === state.selectedProfile);
  const view = useMemo<View | null>(() => {
    if (!record || !inProfile) return null;
    const target: View = {
      record, loading: true,
      update(row, before) {
        if (before && before !== row.revision) revise.current?.(before, row.revision);
        setResult({ view: target, row });
      },
      refresh: () => reload(n => n + 1),
    };
    return target;
  }, [record?.profile, record?.table, record?.id, inProfile]);
  useLayoutEffect(() => {
    if (!view) return;
    view.revision = revision;
    if (view.row?.revision === revision) view.baseline = view.row;
  }, [view, revision]);
  useLayoutEffect(() => {
    if (transitioning && active) return recordViews.transition();
  }, [transitioning, active]);
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    if (view) return recordViews.show(view);
  }, [view]);
  useLayoutEffect(() => () => { pending.current?.abort(); pending.current = null; }, [view, active]);

  useEffect(() => {
    if (!view) return;
    let valid = true;
    const load = () => {
      const previous = view.row;
      void protectionApi.status(view.record).then(row => {
        if (valid && previous === view.row) recordViews.receive(view.record, row);
      }, error => {
        if (!valid || previous !== view.row) return;
        view.loading = false;
        recordViews.settle();
        setResult({ view, row: previous, error: translateError(error) });
      });
    };
    const timer = delay ? window.setTimeout(load, delay) : undefined;
    if (!delay) load();
    return () => { valid = false; window.clearTimeout(timer); };
  }, [view, revision, epoch, refresh, delay]);

  function intercept(intent: Intent, resume: () => void, target = record) {
    if (!target || !active) return false;
    return recordViews.intercept({ record: target, intent }, prompt => {
      if (pending.current) return Promise.resolve(null);
      const controller = new AbortController();
      pending.current = controller;
      return askProtection({ ...prompt, signal: controller.signal }).then(answer => {
        if (controller.signal.aborted) return null;
        pending.current = null;
        return answer;
      });
    }, resume);
  }

  const current = result?.view === view ? result : undefined;
  const row = current?.row;
  useEffect(() => {
    if (!view || !row?.unlock) return;
    const remaining = Date.parse(row.unlock.locksAt) - Date.now();
    const timer = window.setTimeout(view.refresh, remaining > 0 ? remaining + 100 : 10000);
    return () => window.clearTimeout(timer);
  }, [view, row]);
  const stale = row?.supported && revision !== "0" && row.revision !== revision;
  const deliveryLock = row && restricted(row) && row.deliveryState !== RecordDelivery.None;
  const error = stale && !deliveryLock ? tr("row-status-stale") : current?.error;
  return { row, error, intercept, record };
}
