import { Columns2 } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { useWorkspace } from "@/workspace/store";
import type { RecordPaneTarget } from "./workspace";

export function OpenBesideButton({ target, label, disabled, tabIndex, otherRow, keepSource }: {
  target: RecordPaneTarget;
  label: string;
  disabled?: boolean;
  tabIndex?: number;
  otherRow?: boolean;
  keepSource?: string;
}) {
  const action = tr("record-pane-open-beside");
  const description = otherRow ? tr("record-pane-other-row") : undefined;
  return (
    <Button
      type="button" size="icon-xs" variant={otherRow ? "secondary" : "ghost"}
      className="shrink-0 max-md:hidden"
      tabIndex={tabIndex} disabled={disabled}
      title={description ?? action}
      aria-label={`${action} · ${label}`}
      aria-description={description}
      onClick={(event) => {
        event.stopPropagation();
        if (!keepSource) event.currentTarget.blur();
        useWorkspace.getState().openRecordBeside(target, keepSource);
      }}
    >
      <Columns2 className={otherRow ? "size-3.5 text-primary-text" : "size-3.5"} />
    </Button>
  );
}
