import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { translate as tr } from "@/i18n";
import { InteractionDialog } from "@/shared/layout/InteractionDialog";
import { CANCEL_BUTTON_ID, CONFIRM_BUTTON_ID } from "@/shared/utils/confirmService";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { useWorkspace } from "@/workspace/store";
import type { Check } from "../api";
import { confirmedByWord } from "./outdated";
import { recordName, SourceChanges } from "./SourceChanges";

const OPEN_BUTTON_ID = "open";

/** Stops an invoice older than its record. It goes out only after the word is typed. */
export function OutdatedDialog({ check, onClose, onSend }: { check: Check; onClose: () => void; onSend: () => void }) {
  const navigate = useNavigate();
  const [typed, setTyped] = useState("");
  const word = tr("outdated-word");
  const record = check.source_record;
  function choose(button: string | null) {
    onClose();
    if (button === CONFIRM_BUTTON_ID) onSend();
    if (button !== OPEN_BUTTON_ID || !record) return;
    if (useWorkspace.getState().openExactRecord(record.profile, record.table, record.row)) navigate("/record?view=form");
    else toast.error(tr("msg-cannot-open-the-selected-record"));
  }
  return <InteractionDialog onChoose={choose} request={{
    tone: "warning",
    title: tr("outdated-title"),
    description: tr("outdated-help", { record: recordName(record) }),
    children: <div className="space-y-4">
      <SourceChanges changes={check.source_changes} />
      <div className="space-y-2">
        <Label htmlFor="send-outdated-confirmation">{tr("outdated-type")}</Label>
        <code className="block rounded-md border bg-muted px-3 py-2 text-sm font-semibold select-all">{word}</code>
        <Input id="send-outdated-confirmation" value={typed} onChange={event => setTyped(event.target.value)}
          autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} />
      </div>
    </div>,
    buttons: [
      { id: CANCEL_BUTTON_ID, label: tr("common-cancel"), variant: "outline" },
      { id: CONFIRM_BUTTON_ID, label: tr("outdated-send"), variant: "destructive", disabled: !confirmedByWord(typed, word) },
      ...(record ? [{ id: OPEN_BUTTON_ID, label: tr("outdated-open", { record: recordName(record) }) }] : []),
    ],
  }} />;
}
