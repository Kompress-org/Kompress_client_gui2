import { PageLayout } from "@/components/layout/PageLayout";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { CircleAlert, LoaderCircle, Table2, X } from "lucide-react";

import { translate as tr } from "@/i18n";
import { confirmUnsavedChanges, discardRecordBuffer } from "@/lib/unsaved";
import { recordTabCanClose, recordTabStatus } from "@/lib/forms/recordTabStatus";
import { useWorkspace, type RecordBuffer } from "@/stores/app";
import type { KeptEdits } from "@/api/buffers";
import { sameRow } from "@/lib/forms/rowKey";
import { Button } from "@/components/ui/button";
import { useDeferredLoading } from "@/hooks/useDeferredLoading";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type RecordTabsProps = {
  /** False while the record page is kept hidden behind another page. */
  routeActive?: boolean;
  renderEditor: (buffer: RecordBuffer, isActive: boolean, onReady: (bufferKey: string) => void) => ReactNode;
};

function bufferLabel(buffer: RecordBuffer): string {
  return buffer.table;
}

/** `invoices:5`, like the TUI's tab of a row with kept edits. */
function keptLabel(buffer: RecordBuffer, kept: KeptEdits): string {
  const place = kept.position > 0 ? String(kept.position)
    : kept.row.kind === "record" ? `#${kept.row.id}` : tr("record-grid-new-row");
  return `${buffer.table}:${place}`;
}

export function RecordTabs({ routeActive = true, renderEditor }: RecordTabsProps) {
  const ws = useWorkspace();
  const nav = useNavigate();
  const initialized = useRef(false);
  const buffers = ws.recordBuffers.filter((buffer) => buffer.profile === "global" || buffer.profile === ws.selectedProfile);
  const activeBuffer = buffers.find((buffer) => buffer.key === ws.activeRecordBufferKey) ?? buffers[0];
  const activeKey = activeBuffer?.key;
  const [readyKeys, setReadyKeys] = useState(() => new Set<string>());
  const [displayedKey, setDisplayedKey] = useState<string>();
  const shownKey = activeKey && !readyKeys.has(activeKey) && buffers.some((buffer) => buffer.key === displayedKey)
    ? displayedKey : activeKey;
  const showEmpty = useDeferredLoading(ws.buffersPending > 0, 150);
  const bufferlineRef = useRef<HTMLDivElement>(null);

  const markReady = useCallback((key: string) => {
    setReadyKeys((current) => current.has(key) ? current : new Set(current).add(key));
  }, []);

  useEffect(() => {
    setReadyKeys((current) => {
      const openKeys = new Set(ws.recordBuffers.map((buffer) => buffer.key));
      const kept = [...current].filter((key) => openKeys.has(key));
      return kept.length === current.size ? current : new Set(kept);
    });
  }, [ws.recordBuffers]);

  useEffect(() => {
    setDisplayedKey(shownKey);
    if (!activeKey || activeKey === shownKey) return;
    const timer = setTimeout(() => setDisplayedKey(activeKey), 180);
    return () => clearTimeout(timer);
  }, [activeKey, shownKey]);

  // On phones the bufferline scrolls sideways; keep the active tab in view without scrolling any other ancestor.
  useEffect(() => {
    const line = bufferlineRef.current;
    if (!routeActive || !line || line.scrollWidth <= line.clientWidth) return;
    const tab = line.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
    if (!tab) return;
    const lineBox = line.getBoundingClientRect();
    const tabBox = tab.getBoundingClientRect();
    if (tabBox.left < lineBox.left) line.scrollLeft -= lineBox.left - tabBox.left + 8;
    else if (tabBox.right > lineBox.right) line.scrollLeft += tabBox.right - lineBox.right + 8;
  }, [routeActive, activeKey, ws.recordTabs.length]);

  useEffect(() => {
    if (routeActive && activeBuffer && activeBuffer.key !== ws.activeRecordBufferKey) ws.activateRecordBuffer(activeBuffer.key);
  }, [routeActive, activeBuffer, ws.activeRecordBufferKey, ws.activateRecordBuffer]);

  useEffect(() => {
    if (!routeActive || initialized.current || ws.buffersPending > 0) return;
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
  }, [routeActive, ws]);

  async function closeBuffer(buffer: RecordBuffer) {
    if (!recordTabCanClose(buffer)) return;
    if (!await confirmUnsavedChanges(buffer.dirty || buffer.kept.length > 0)) return;
    discardRecordBuffer(buffer.key);
    ws.closeRecordBuffer(buffer.key);
  }

  if (buffers.length === 0) {
    if (ws.buffersPending > 0 && !showEmpty) return <div className="p-4" />;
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
    <Tabs value={activeKey ?? ""} onValueChange={ws.activateRecordBuffer} className="min-h-0 min-w-0 flex-1 gap-0">
      <div ref={bufferlineRef} className="record-bufferline shrink-0 border-b px-4 py-1 max-md:overflow-x-auto max-md:overscroll-x-contain max-md:px-2 max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden">
        <TabsList aria-label={tr("record-buffers-label")} className="w-fit max-w-full flex-wrap justify-start group-data-[orientation=horizontal]/tabs:h-auto max-md:max-w-none max-md:flex-nowrap">
        {ws.recordTabs.flatMap((tab) => {
          // Tabs come in the order they were opened, as in helix; hidden profiles' tabs are left out.
          const buffer = buffers.find((candidate) => candidate.key === String(tab.key));
          if (!buffer) return [];
          if (tab.kind === "kept") {
            const kept = buffer.kept.find((candidate) => sameRow(candidate.row, tab.row));
            if (!kept) return [];
            const label = keptLabel(buffer, kept);
            return [
              <button
                key={`${buffer.key}:${kept.row.kind === "record" ? kept.row.id : "new"}`}
                type="button"
                data-status="dirty"
                title={`${buffer.profile}/${label} · ${tr("record-buffer-unsaved")}`}
                className="inline-flex h-[calc(100%-1px)] min-w-0 max-w-[min(20rem,100%)] flex-none cursor-pointer max-md:min-h-9 max-md:max-w-[12rem] items-center gap-1 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                onClick={(event) => {
                  event.currentTarget.blur();
                  ws.openKeptRow(buffer.key, kept.row);
                }}
              >
                <span className="flex w-4 shrink-0 items-center justify-center">
                  <span className="h-1.5 w-1.5 rounded-full bg-current" aria-label={tr("record-buffer-unsaved")} />
                </span>
                <span className="truncate">{label}</span>
              </button>,
            ];
          }
          const status = recordTabStatus(buffer);
          const title = buffer.saveError
            ? `${buffer.profile}/${buffer.table}${buffer.id ? ` #${buffer.id}` : ""} · ${tr("record-buffer-save-failed")}: ${buffer.saveError}`
            : `${buffer.profile}/${buffer.table}${buffer.id ? ` #${buffer.id}` : ""}`;
          return [
            <TabsTrigger
              key={buffer.key}
              asChild
              data-status={status}
              value={buffer.key}
              title={title}
              className="min-w-0 max-w-[min(20rem,100%)] flex-none cursor-pointer max-md:min-h-9 max-md:max-w-[12rem]"
              onClick={(event) => { event.currentTarget.blur(); }}
            >
              <div className="flex items-center gap-1">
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
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="max-md:size-7"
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
            </TabsTrigger>,
          ];
        })}
        </TabsList>
      </div>
      {ws.recordBuffers.map((buffer) => {
        const paneShown = buffer.key === shownKey;
        return (
          <TabsContent key={buffer.key} value={buffer.key} forceMount hidden={!paneShown} className={paneShown ? "flex min-h-0 flex-1 flex-col" : "hidden"}>{renderEditor(buffer, routeActive && paneShown && buffer.key === activeKey, markReady)}</TabsContent>
        );
      })}
    </Tabs>
  );
}
