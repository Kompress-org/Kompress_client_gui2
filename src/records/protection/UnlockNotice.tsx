import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { translate as tr, translateError } from "@/i18n";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import type { Protection } from "./useProtection";
import { recordViews } from "./window";

export function UnlockNotice({ protection: { record, unlock }, canUpdate }: { protection: Protection; canUpdate: boolean }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [busy, setBusy] = useState(false);
  if (!record || !unlock) return null;
  const time = formatLocalDateTime(unlock.locksAt, "minute");
  return <div role="status" className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-1 text-sm text-muted-foreground">
    {unlock.byYou ? tr("protection-until", { time }) : tr("protection-other", { time, name: unlock.unlockedBy })}
    {(unlock.byYou || canUpdate) && <Button variant="outline" size="sm" disabled={busy} onClick={() => {
      setBusy(true);
      void recordViews.lock(unlock.id, unlock.record ?? record)
        .catch(error => toast.error(translateError(error))).finally(() => setBusy(false));
    }}>{tr("protection-relock")}</Button>}
  </div>;
}
