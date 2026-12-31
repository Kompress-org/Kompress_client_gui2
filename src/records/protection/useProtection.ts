import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { RecordDelivery, restricted, type RecordStatus } from "../lib/lifecycle";
import { protectionApi } from "./api";
import type { Intent, ProtectedRecord } from "./model";
import { askProtection } from "./questions";
import { recordViews, type View } from "./views";

export function useProtection(record: ProtectedRecord | null, revision: string, epoch: number,
  active: boolean, onRevision?: (before: string, after: string) => void, delay = 0) {
  const [result, setResult] = useState<{ view: View; row?: RecordStatus; error?: string }>();
  const [refresh, reload] = useState(0);
  const revise = useRef(onRevision);
  revise.current = onRevision;
  const view = useMemo<View | null>(() => {
    if (!record) return null;
    const target: View = {
      record,
      update(row, before) {
        if (before && before !== row.revision) revise.current?.(before, row.revision);
        setResult({ view: target, row });
      },
      refresh: () => reload(n => n + 1),
    };
    return target;
  }, [record?.profile, record?.table, record?.id]);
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
        if (valid && previous === view.row) setResult({ view, row: previous, error: translateError(error) });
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
  const stale = row?.supported && revision !== "0" && row.revision !== revision;
  const deliveryLock = row && restricted(row) && row.deliveryState !== RecordDelivery.None;
  const error = stale && !deliveryLock ? tr("row-status-stale") : current?.error;
  return { row, error, intercept };
}
