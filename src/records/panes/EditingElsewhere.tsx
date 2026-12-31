import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { switchRecordProfile } from "@/workspace/profile_switch/profileSwitch";
import { useWorkspace, type RecordBuffer } from "@/workspace/store";
import { editingCurrentRow } from "./editing";

export function EditingElsewhere({ owner, id }: { owner: RecordBuffer; id: string }) {
  const focusEditor = async () => {
    if (!await switchRecordProfile(owner.profile)) return;
    const workspace = useWorkspace.getState();
    if (editingCurrentRow(owner, id)) workspace.activateRecordBuffer(owner.key);
    else workspace.openKeptRow(owner.key, { kind: "record", id });
  };
  return (
    <div role="status" className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-muted px-3 py-1 text-xs">
      {tr("record-pane-editing-elsewhere")}
      <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => void focusEditor()}>
        {tr("record-pane-focus-editor")}
      </Button>
    </div>
  );
}
