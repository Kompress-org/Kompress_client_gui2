import { useState, useSyncExternalStore } from "react";
import { translate as tr } from "@/i18n";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import type { ProtectedRecord, RecordUnlock } from "./model";
import { recordViews } from "./window";

export function UnlockNotice({ record, unlock, canUpdate }: {
  record: ProtectedRecord; unlock: RecordUnlock; canUpdate: boolean;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [busy, setBusy] = useState(false);
  const time = formatLocalDateTime(unlock.locksAt, "minute");
  return <div role="status" className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-1 text-sm text-muted-foreground">
    {unlock.byYou ? tr("protection-until", { time }) : tr("protection-other", { time, name: unlock.unlockedBy })}
    {(unlock.byYou || canUpdate) && <Button variant="outline" size="sm" disabled={busy} onClick={() => {
      setBusy(true);
      void recordViews.lock(unlock, record).finally(() => setBusy(false));
    }}>{tr("protection-relock")}</Button>}
  </div>;
}
