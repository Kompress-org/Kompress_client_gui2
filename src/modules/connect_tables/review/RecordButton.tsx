import { ExternalLink } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { translate as tr } from "@/i18n";
import { confirmLeaveUnsavedChanges } from "@/shared/utils/unsaved";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { Button } from "@/shared/ui/button";
import type { Int64 } from "@/shared/utils/int64";
import { canOpenRecord, openInProfile } from "@/workspace/profile_switch/profileSwitch";
import { useWorkspace } from "@/workspace/store";
import type { Way } from "@/workspace/way/way";
import type { Table } from "../api";

export async function openRecord(profile: string, table: Table, row: Int64, navigate: (route: string) => void, way?: Way) {
  const owner = table.global ? "global" : profile;
  if (!canOpenRecord(owner, table.name, row)) {
    toast.error(tr("msg-cannot-open-the-selected-record"));
    return;
  }
  if (await openInProfile(owner, () => useWorkspace.getState().openExactRecord(owner, table.name, row, undefined, way))) navigate("/record?view=form");
}

export function RecordButton({ profile, table, row, label }: {
  profile: string; table: Table; row: Int64; label: string;
}) {
  const navigate = useNavigate();
  const guard = useDraftAction([profile, table.id, row]);
  return <Button type="button" size="sm" variant="link" className="h-auto min-h-7 max-w-full whitespace-normal px-0 text-left"
    onClick={() => void guard(() => confirmLeaveUnsavedChanges(), () => openRecord(profile, table, row, navigate))}>{label || table.name}<ExternalLink /></Button>;
}
