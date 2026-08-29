import { useEffect, useRef, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { X } from "lucide-react";

import { translate as tr } from "@/i18n";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { useWorkspace, type RecordBuffer } from "@/stores/app";
import { Button } from "@/components/ui/button";

type RecordTabsProps = {
  renderEditor: (buffer: RecordBuffer, isActive: boolean) => ReactNode;
};

function bufferLabel(buffer: RecordBuffer): string {
  const record = buffer.newRecord ? tr("gui-new") : buffer.id ? `#${buffer.id}` : "…";
  const version = buffer.version ? ` · v${buffer.version}` : "";
  return `${buffer.profile}/${buffer.table} · ${record}${version}`;
}

export function RecordTabs({ renderEditor }: RecordTabsProps) {
  const ws = useWorkspace();
  const nav = useNavigate();
  const initialized = useRef(false);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    if (ws.recordBuffers.length === 0 && ws.selectedTable) {
      const profile = ws.selectedProfileForTable || ws.selectedProfile;
      const remembered = ws.pendingExactRecord ?? ws.lastRecord;
      if (remembered?.profile === profile && remembered.table === ws.selectedTable) {
        ws.openExactRecord(remembered.profile, remembered.table, remembered.id, remembered.version);
      } else {
        ws.openRecordBuffer(profile, ws.selectedTable);
      }
    }
  }, [ws]);

  useEffect(() => {
    const switchBuffer = (event: KeyboardEvent) => {
      const direction = event.key === "PageDown" || (event.key === "Tab" && !event.shiftKey)
        ? 1
        : event.key === "PageUp" || (event.key === "Tab" && event.shiftKey)
          ? -1
          : 0;
      if (!event.ctrlKey || direction === 0 || ws.recordBuffers.length < 2) return;
      event.preventDefault();
      const current = ws.recordBuffers.findIndex((buffer) => buffer.key === ws.activeRecordBufferKey);
      const next = (current + direction + ws.recordBuffers.length) % ws.recordBuffers.length;
      ws.activateRecordBuffer(ws.recordBuffers[next].key);
    };
    window.addEventListener("keydown", switchBuffer);
    return () => window.removeEventListener("keydown", switchBuffer);
  }, [ws.recordBuffers, ws.activeRecordBufferKey, ws.activateRecordBuffer]);

  function closeBuffer(buffer: RecordBuffer) {
    if (!confirmDiscardUnsavedChanges(buffer.dirty)) return;
    ws.closeRecordBuffer(buffer.key);
  }

  if (ws.recordBuffers.length === 0) {
    return (
      <div className="space-y-3 p-6 text-sm text-muted-foreground">
        <div>{tr("msg-no-record-loaded")}</div>
        <Button variant="outline" onClick={() => nav("/tables")}>{tr("td-choose-table")}</Button>
      </div>
    );
  }

  return (
    <div className="min-w-0">
      <div className="sticky top-0 z-30 mb-2 flex h-9 min-w-0 items-end overflow-x-auto border-b bg-background/95 px-1 backdrop-blur" role="tablist" aria-label={tr("record-buffers-label")}>
        {ws.recordBuffers.map((buffer) => {
          const active = buffer.key === ws.activeRecordBufferKey;
          return (
            <div
              key={buffer.key}
              className={`group flex h-8 max-w-64 shrink-0 items-center border-x border-t text-xs transition-colors ${active ? "rounded-t-md bg-card font-medium text-foreground" : "border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground"}`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={active}
                title={`${buffer.profile}/${buffer.table}${buffer.id ? ` #${buffer.id}` : ""}`}
                className="flex min-w-0 items-center gap-2 py-2 pl-3"
                onClick={() => ws.activateRecordBuffer(buffer.key)}
              >
                {buffer.dirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-label={tr("record-buffer-unsaved")} />}
                <span className="truncate">{bufferLabel(buffer)}</span>
              </button>
              <button
                type="button"
                className="mx-1 rounded p-0.5 opacity-60 hover:bg-muted hover:opacity-100"
                aria-label={tr("record-buffer-close", { record: bufferLabel(buffer) })}
                onClick={() => closeBuffer(buffer)}
              ><X className="h-3 w-3" /></button>
            </div>
          );
        })}
      </div>
      {ws.recordBuffers.map((buffer) => {
        const active = buffer.key === ws.activeRecordBufferKey;
        return (
          <div key={buffer.key} role="tabpanel" hidden={!active}>
            {renderEditor(buffer, active)}
          </div>
        );
      })}
    </div>
  );
}
