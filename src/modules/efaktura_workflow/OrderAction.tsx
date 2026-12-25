import { useEffect, useState } from "react";
import { Button } from "@/shared/ui/button";
import { translate as tr } from "@/i18n";
import { settings } from "./api";

export function OrderAction({ profile, table, disabled, open }: { profile: string; table: string; disabled: boolean; open: () => void }) {
  const [orders, set] = useState("");
  useEffect(() => {
    let current = true;
    if (profile !== "global") settings(profile).then(r => {
      if (current && r.installed) set(r.settings?.orders?.name ?? "");
    }).catch(() => set(""));
    return () => { current = false; };
  }, [profile]);
  return orders === table ? <Button type="button" disabled={disabled} size="sm" onClick={open}>{tr("wf-next-1")}</Button> : null;
}
