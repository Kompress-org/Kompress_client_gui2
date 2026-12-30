import { createContext, useContext } from "react";
import { Workflow } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import type { MapCamera } from "./canvasTypes";

export type MapMemory = { camera: MapCamera | null; selected?: string | null; values?: boolean; formulas?: boolean };
export const OpenRecordMap = createContext<((field?: string) => void) | null>(null);

export function RecordMapButton({ field, compact }: { field?: string; compact?: boolean }) {
  const open = useContext(OpenRecordMap);
  if (!open) return null;
  const label = field ? tr("record-map-trace") : tr("record-map-view");
  return (
    <Button type="button" variant="ghost" size={compact ? "icon" : "xs"} title={label} aria-label={label}
      className={compact ? "size-10 shrink-0" : "h-7 shrink-0"} onClick={() => open(field)}>
      <Workflow className="size-3.5" />
      {!compact && label}
    </Button>
  );
}
