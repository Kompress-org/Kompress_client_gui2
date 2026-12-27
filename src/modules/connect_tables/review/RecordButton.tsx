import { ExternalLink } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { useWorkspace } from "@/workspace/store";
import type { Table } from "../api";

export function openRecord(profile: string, table: Table, row: number | string, navigate: (route: string) => void) {
  if (useWorkspace.getState().openExactRecord(table.global ? "global" : profile, table.name, row)) navigate("/record?view=form");
  else toast.error(tr("msg-cannot-open-the-selected-record"));
}

export function RecordButton({ profile, table, row, label }: {
  profile: string; table: Table; row: number | string; label: string;
}) {
  const navigate = useNavigate();
  return <Button type="button" size="sm" variant="link" className="h-auto min-h-7 max-w-full whitespace-normal px-0 text-left"
    onClick={() => openRecord(profile, table, row, navigate)}>{label || table.name}<ExternalLink /></Button>;
}
