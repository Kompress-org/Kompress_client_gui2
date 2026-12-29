import { ArrowLeft } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import type { RecordOrigin } from "./origin";

/** Says what the new record is for and leads back without it. */
export function OriginBar({ origin, busy, back }: { origin: RecordOrigin; busy: boolean; back: () => void }) {
  return <div className="mx-2 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b px-2 py-2.5 text-sm">
    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={back}><ArrowLeft />{tr("record-origin-back")}</Button>
    <p className="min-w-0 flex-[1_1_16rem] [overflow-wrap:anywhere]"><bdi className="font-medium">{origin.title}</bdi>
      <span className="text-muted-foreground"> · {tr("record-origin-help")}</span></p>
  </div>;
}
