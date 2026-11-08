import { PageLayout } from "@/components/layout/PageLayout";
import { useEffect, useRef, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { CircleAlert, LoaderCircle, Table2, X } from "lucide-react";

import { translate as tr } from "@/i18n";
import { confirmUnsavedChanges, discardRecordBuffer } from "@/lib/unsaved";
import { recordTabCanClose, recordTabStatus } from "@/lib/forms/recordTabStatus";
import { useWorkspace, type RecordBuffer } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type RecordTabsProps = {
  renderEditor: (buffer: RecordBuffer, isActive: boolean) => ReactNode;
};

function bufferLabel(buffer: RecordBuffer): string {
  return buffer.table;
}

export function RecordTabs({ renderEditor }: RecordTabsProps) {
  const ws = useWorkspace();
  const nav = useNavigate();
  const initialized = useRef(false);
  const buffers = ws.recordBuffers.filter((buffer) => buffer.profile === "global" || buffer.profile === ws.selectedProfile);
  const activeBuffer = buffers.find((buffer) => buffer.key === ws.activeRecordBufferKey) ?? buffers[0];

  useEffect(() => {
    if (activeBuffer && activeBuffer.key !== ws.activeRecordBufferKey) ws.activateRecordBuffer(activeBuffer.key);
  }, [activeBuffer, ws.activeRecordBufferKey, ws.activateRecordBuffer]);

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

  async function closeBuffer(buffer: RecordBuffer) {
    if (!recordTabCanClose(buffer)) return;
    if (!await confirmUnsavedChanges(buffer.dirty)) return;
    discardRecordBuffer(buffer.key);
    ws.closeRecordBuffer(buffer.key);
  }

  if (buffers.length === 0) {
    return (
      <div className="p-4">
        <PageLayout>
          <div className="text-sm text-muted-foreground">{tr("msg-no-record-loaded")}</div>
          <Button variant="outline" onClick={() => nav("/tables")}>{tr("td-choose-table")}</Button>
        </PageLayout>
      </div>
    );
  }

  return (
    <Tabs value={activeBuffer?.key ?? ""} onValueChange={ws.activateRecordBuffer} className="min-h-0 min-w-0 flex-1 gap-0">
      <div className="shrink-0 border-b px-4 py-1">
        <TabsList aria-label={tr("record-buffers-label")} className="w-fit max-w-full flex-wrap justify-start group-data-[orientation=horizontal]/tabs:h-auto">
        {buffers.map((buffer) => {
          const status = recordTabStatus(buffer);
          const title = buffer.saveError
            ? `${buffer.profile}/${buffer.table}${buffer.id ? ` #${buffer.id}` : ""} · ${tr("record-buffer-save-failed")}: ${buffer.saveError}`
            : `${buffer.profile}/${buffer.table}${buffer.id ? ` #${buffer.id}` : ""}`;
          return (
            <TabsTrigger
              key={buffer.key}
              asChild
              data-status={status}
              value={buffer.key}
              title={title}
              className="min-w-0 max-w-[min(20rem,100%)] flex-none cursor-pointer"
            >
              <div className="flex items-center gap-1">
                <span className="flex w-4 shrink-0 items-center justify-center">
                  {status === "saving" ? (
                    <LoaderCircle className="h-3 w-3 animate-spin" aria-label={tr("record-buffer-saving")} />
                  ) : status === "error" ? (
                    <CircleAlert className="h-3 w-3 text-destructive" aria-label={tr("record-buffer-save-failed")} />
                  ) : status === "dirty" ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-label={tr("record-buffer-unsaved")} />
                  ) : (
                    <Table2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
                <span className="truncate font-medium">{bufferLabel(buffer)}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  disabled={!recordTabCanClose(buffer)}
                  aria-label={tr("record-buffer-close", { record: bufferLabel(buffer) })}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void closeBuffer(buffer);
                  }}
                >
                  <X className="size-3" />
                </Button>
              </div>
            </TabsTrigger>
          );
        })}
        </TabsList>
      </div>
      {ws.recordBuffers.map((buffer) => {
        const active = buffer.key === activeBuffer?.key;
        return (
          <TabsContent key={buffer.key} value={buffer.key} forceMount hidden={!active} className="flex min-h-0 flex-col data-[state=inactive]:hidden">{renderEditor(buffer, active)}</TabsContent>
        );
      })}
    </Tabs>
  );
}
