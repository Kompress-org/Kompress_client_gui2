import { ExternalLink } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { translate as tr } from "@/i18n";
import { confirmLeaveUnsavedChanges } from "@/shared/utils/unsaved";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { Button } from "@/shared/ui/button";
import { recordBuffersSettled, useWorkspace } from "@/workspace/store";
import type { Way } from "@/workspace/way/way";
import type { Table } from "../api";

export async function openRecord(profile: string, table: Table, row: number | string, navigate: (route: string) => void, way?: Way, version?: string) {
  if (!useWorkspace.getState().openExactRecord(table.global ? "global" : profile, table.name, row, version, undefined, way)) {
    toast.error(tr("msg-cannot-open-the-selected-record"));
    return;
  }
  if (way) await recordBuffersSettled();
  navigate("/record?view=form");
}

export function RecordButton({ profile, table, row, label }: {
  profile: string; table: Table; row: number | string; label: string;
}) {
  const navigate = useNavigate();
  const guard = useDraftAction([profile, table.id, row]);
  return <Button type="button" size="sm" variant="link" className="h-auto min-h-7 max-w-full whitespace-normal px-0 text-left"
    onClick={() => void guard(() => confirmLeaveUnsavedChanges(), () => openRecord(profile, table, row, navigate))}>{label || table.name}<ExternalLink /></Button>;
}
