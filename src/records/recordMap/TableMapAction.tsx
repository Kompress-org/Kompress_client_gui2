import { useCallback, useState } from "react";
import { Workflow } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { recordSearchProfile } from "../lib/searchProfile";
import { TableDefinitionMap } from "./TableDefinitionMap";

type Target = { table: string; profile: string; workspace: string };
export type OpenTableMap = (profile: string, table: string) => void;

/** Keep one dialog per search surface, independent of the number of matches. */
export function useTableMap(workspace: string, active = true) {
  const [target, setTarget] = useState<Target | null>(null);
  const openTableMap = useCallback<OpenTableMap>((profile, table) => {
    setTarget({ profile, table, workspace });
  }, [workspace]);
  const close = useCallback(() => setTarget(null), []);
  const visible = active && target?.workspace === workspace;
  if (target && !visible) setTarget(null);
  const tableMap = visible && target && <TableDefinitionMap
    profile={target.profile} table={target.table} metadataProfile={recordSearchProfile(target.profile, workspace)} onClose={close}
  />;
  return { openTableMap, tableMap };
}

export function TableMapAction({ profile, table, onOpen, className = "" }: {
  profile: string; table: string; onOpen: OpenTableMap; className?: string;
}) {
  if (!profile || !table) return null;
  const label = tr("record-map-table-action", { table });
  return (
    <Button type="button" variant="ghost" size="icon-xs" aria-haspopup="dialog" aria-label={label} title={label}
      className={`text-muted-foreground [@media(pointer:coarse)]:size-11 ${className}`}
      onMouseDown={event => {
        if (event.button === 0 && document.activeElement instanceof HTMLInputElement) event.preventDefault();
      }}
      onKeyDown={event => {
        // Enter on the icon must not also select the highlighted command.
        if (event.key === "Enter" || event.key === " ") event.stopPropagation();
      }}
      onClick={event => {
        event.stopPropagation();
        onOpen(profile, table);
      }}>
      <Workflow aria-hidden className="size-3.5" />
    </Button>
  );
}
