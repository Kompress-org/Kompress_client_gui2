import { createContext, useContext } from "react";
import { createPortal } from "react-dom";
import { Workflow } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import type { FormStateShape } from "../lib/state";

export type MapForm = Pick<FormStateShape, "id" | "profileName" | "tableName" | "rowRevision" | "fields" | "values"
  | "valueOverrides" | "hasUnsavedChanges" | "lookupsSuspended" | "resolvedLinks" | "hydratedLinkData">;
export type MapMemory = { values?: boolean; formulas?: boolean };
export const OpenRecordMap = createContext<((field?: string, returnTo?: HTMLElement) => void) | null>(null);
export const RecordMapNavbarSlot = createContext<HTMLElement | null>(null);

export function RecordMapNavbarButton({ disabled }: { disabled: boolean }) {
  const slot = useContext(RecordMapNavbarSlot);
  const open = useContext(OpenRecordMap);
  if (!slot || !open) return null;
  const label = tr("record-map-title");
  return createPortal(
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" className="relative shrink-0"
          disabled={disabled} aria-label={label} aria-haspopup="dialog"
          onMouseDown={event => event.preventDefault()} onClick={event => open(undefined, event.currentTarget)}>
          <Workflow />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>,
    slot,
  );
}

export function RecordMapButton({ field }: { field: string }) {
  const open = useContext(OpenRecordMap);
  if (!open) return null;
  const label = tr("record-map-trace");
  return (
    <Button type="button" variant="ghost" size="xs" title={label} aria-label={label}
      className="h-7 shrink-0" aria-haspopup="dialog" onClick={event => open(field, event.currentTarget)}>
      <Workflow className="size-3.5" />
      {label}
    </Button>
  );
}
