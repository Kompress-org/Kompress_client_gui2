import { useEffect, useMemo, useState } from "react";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { recordsApi } from "./api";
import { onRecordChanges, type RowChanges } from "./useRecordSync";
import { liveMenuView, liveTargets, targetKey, type LiveData, type LiveTarget } from "./lib/liveDataMenu";
import type { DataMenuField } from "./lib/recordViewPreference";
import type { FormStateShape } from "./lib/state";

export function useLiveDataMenu(form: FormStateShape, pins: readonly DataMenuField[], picking: boolean, profile?: string) {
  const session = useWorkspaceSession();
  const signature = JSON.stringify(profile ? liveTargets(form, pins, picking) : []);
  const scope = useMemo(() => ({
    targets: JSON.parse(signature) as LiveTarget[],
    session, profile, row: form.id, revision: form.rowRevision,
  }), [signature, session, profile, form.id, form.rowRevision]);
  const [fresh, setFresh] = useState<{ scope: typeof scope; values: Map<string, LiveData> }>();

  useEffect(() => {
    if (!profile || !session || !scope.targets.length) return;
    let cancelled = false;
    const activeProfile = profile;
    const pending = new Set<string>();
    const queued = new Set<string>();
    const targets = new Map(scope.targets.map(target => [targetKey(target), target] as const));
    async function read(key: string, { table, id }: LiveTarget) {
      // More commits during a slow read need one follow-up, never an expanding queue.
      if (pending.has(key)) {
        queued.add(key);
        return;
      }
      pending.add(key);
      do {
        const response = await recordsApi.getRecord(activeProfile, table, id).catch(() => null);
        if (cancelled || !scope.session?.isCurrent()) return;
        const row = response?.row ?? response;
        const data = row?.data && !row.deleted
          ? Object.fromEntries(Object.entries(row.data).map(([name, value]) => [name, String(value ?? "")]))
          : null;
        setFresh(previous => {
          const values = new Map(previous?.scope === scope ? previous.values : undefined);
          values.set(key, data);
          return { scope, values };
        });
      } while (queued.delete(key));
      pending.delete(key);
    }
    function refresh(rows: RowChanges) {
      let affected = false;
      for (const [key, target] of targets) {
        const ids = rows?.get(target.table);
        if (rows && !ids?.has(target.id) && !ids?.has("0")) continue;
        affected = true;
        void read(key, target);
      }
      return affected;
    }
    // A resumed draft may have missed changes while another tab or profile was active.
    refresh(null);
    const stop = onRecordChanges((activeProfile, rows) => activeProfile === profile && refresh(rows));
    return () => { cancelled = true; stop(); };
  }, [scope, profile, session]);

  return fresh?.scope === scope ? liveMenuView(form, scope.targets, fresh.values) : form;
}
