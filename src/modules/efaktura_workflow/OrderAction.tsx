import { useEffect, useState } from "react";
import { Button } from "@/shared/ui/button";
import { translate as tr } from "@/i18n";
import { Action, nextLabel, request, run, settings, type State } from "./api";

export function OrderAction({ profile, table, order, disabled, open }: { profile: string; table: string; order: string; disabled: boolean; open: () => void }) {
  const [state, set] = useState<State>();
  useEffect(() => {
    let current = true;
    set(undefined);
    if (profile !== "global" && !disabled) settings(profile).then(async r => {
      if (!current || !r.installed || r.settings?.orders?.name !== table) return;
      const result = await run({ ...request(profile, Action.Order), order: Number(order) });
      if (current) set(result.states[0]);
    }).catch(() => { if (current) set(undefined); });
    return () => { current = false; };
  }, [profile, table, order, disabled]);
  return state ? <div className="flex items-center gap-2 text-sm"><span>{tr("wf-phase-" + state.phase)}</span>
    {!!state.next && <Button type="button" disabled={disabled} size="sm" onClick={open}>{nextLabel(state, profile)}</Button>}
  </div> : null;
}
