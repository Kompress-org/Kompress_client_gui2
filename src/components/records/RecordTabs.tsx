import { useEffect, useRef, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { CircleAlert, LoaderCircle, Table2, X } from "lucide-react";

import { translate as tr } from "@/i18n";
import { confirmUnsavedChanges, discardRecordBuffer } from "@/lib/unsaved";
import { recordTabCanClose, recordTabStatus, type RecordTabStatus } from "@/lib/forms/recordTabStatus";
import { useWorkspace, type RecordBuffer } from "@/stores/app";
import { Button } from "@/components/ui/button";

type RecordTabsProps = {
  renderEditor: (buffer: RecordBuffer, isActive: boolean) => ReactNode;
};

function bufferLabel(buffer: RecordBuffer): string {
  return buffer.table;
}

function tabClass(active: boolean, status: RecordTabStatus): string {
  if (status === "error") return "border-destructive/30 bg-destructive-surface text-destructive-surface-foreground";
  if (status === "dirty") return "border-warning/30 bg-warning-surface text-warning-surface-foreground";
  return active
    ? "border-primary/30 bg-primary-surface text-primary-surface-foreground"
    : "border-transparent text-muted-foreground hover:bg-accent hover:text-accent-foreground";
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

  async function closeBuffer(buffer: RecordBuffer) {
    if (!recordTabCanClose(buffer)) return;
    if (!await confirmUnsavedChanges(buffer.dirty)) return;
    discardRecordBuffer(buffer.key);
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
      <div
        className="sticky top-0 z-30 mb-2 flex h-9 min-w-0 items-stretch gap-1 overflow-x-auto bg-background"
        role="tablist"
        aria-label={tr("record-buffers-label")}
      >
        {ws.recordBuffers.map((buffer) => {
          const active = buffer.key === ws.activeRecordBufferKey;
          const status = recordTabStatus(buffer);
          const title = buffer.saveError
            ? `${buffer.profile}/${buffer.table}${buffer.id ? ` #${buffer.id}` : ""} · ${tr("record-buffer-save-failed")}: ${buffer.saveError}`
            : `${buffer.profile}/${buffer.table}${buffer.id ? ` #${buffer.id}` : ""}`;
          return (
            <div
              key={buffer.key}
              data-status={status}
              className={`group flex max-w-80 shrink-0 items-center rounded-t-md border-x border-t text-sm ${tabClass(active, status)}`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={active}
                title={title}
                className="flex h-full min-w-0 items-center gap-2 pl-2.5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-current"
                onClick={() => ws.activateRecordBuffer(buffer.key)}
              >
                <span className="flex w-4 shrink-0 items-center justify-center">
                  {status === "saving" ? (
                    <LoaderCircle className="h-3 w-3 animate-spin" aria-label={tr("record-buffer-saving")} />
                  ) : status === "error" ? (
                    <CircleAlert className="h-3 w-3" aria-label={tr("record-buffer-save-failed")} />
                  ) : status === "dirty" ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-current" aria-label={tr("record-buffer-unsaved")} />
                  ) : (
                    <Table2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
                <span className="truncate font-medium">{bufferLabel(buffer)}</span>
              </button>
              <button
                type="button"
                className="mx-1 rounded-sm p-1 opacity-100 hover:outline hover:outline-1 hover:outline-current focus-visible:outline-current disabled:cursor-wait disabled:opacity-50"
                disabled={!recordTabCanClose(buffer)}
                aria-label={tr("record-buffer-close", { record: bufferLabel(buffer) })}
                onClick={() => closeBuffer(buffer)}
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>
      {ws.recordBuffers.map((buffer) => {
        const active = buffer.key === ws.activeRecordBufferKey;
        return (
          <div key={buffer.key} role="tabpanel" hidden={!active}>{renderEditor(buffer, active)}</div>
        );
      })}
    </div>
  );
}
