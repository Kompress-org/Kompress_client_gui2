import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useShallow } from "zustand/react/shallow";
import { useNavigate } from "react-router-dom";
import { CircleAlert, LoaderCircle, Plus, Table2, X } from "lucide-react";

import { translate as tr } from "@/i18n";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { emptyRecordPage } from "@/records/lib/emptyRecordPage";
import { recordTabCanClose, recordTabStatus } from "@/records/lib/recordTabStatus";
import { requestCloseRecordTab } from "@/records/panes/closeTab";
import { recordTabLayout, recordTabs } from "@/records/panes/recordTabs";
import { OpenBesideButton } from "@/records/panes/OpenBesideButton";
import { useRowsPanel, type RowsPanelState } from "@/records/rows/RowsPanel";
import { RecordPaneButtons, RecordPaneHeader, RecordPanes, useRecordPanes } from "@/records/panes/RecordPanes";
import { useWorkspace, type RecordBuffer } from "@/workspace/store";
import type { KeptEdits } from "@/records/buffers";
import { sameRow } from "@/records/lib/rowKey";
import { Button } from "@/shared/ui/button";
import { MiddleEllipsis } from "@/shared/ui/middle-ellipsis";
import { useDeferredLoading } from "@/shared/utils/useDeferredLoading";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import { cn } from "@/shared/utils/utils";

/** The desktop toolbar shares the tab strip. Phones use the record title to open a sheet. */
export type RecordTabSwitcher = {
  desktopTools: HTMLElement | null;
  rowsPanel?: RowsPanelState;
  count: number;
  hasDirty: boolean;
  hasError: boolean;
  open: () => void;
};

type RecordTabsProps = {
  /** False while the record page is kept hidden behind another page. */
  routeActive?: boolean;
  searchOpen?: boolean;
  onOpenTablePicker?: () => void;
  /** Shown while no tab is open. */
  emptyPage: ReactNode;
  renderEditor: (buffer: RecordBuffer, visibility: { isActive: boolean; isVisible: boolean; inSplit: boolean }, onReady: (bufferKey: string) => void, tabSwitcher: RecordTabSwitcher) => ReactNode;
};

type RecordTabEntry =
  | { kind: "buffer"; buffer: RecordBuffer }
  | { kind: "kept"; buffer: RecordBuffer; kept: KeptEdits; label: string };

function bufferLabel(buffer: RecordBuffer): string {
  const id = buffer.gridEditId ?? buffer.editingId ?? (buffer.gridSelectedId || buffer.id);
  if (id) {
    const editing = buffer.editingId && !buffer.dirty && !buffer.saving ? ` · ${tr("gui-editing")}` : "";
    return `${buffer.table} · #${id}${editing}`;
  }
  return `${buffer.table} · ${tr("record-grid-new-row")}`;
}

/** `invoices:5`, like the TUI's tab of a row with kept edits. */
function keptLabel(buffer: RecordBuffer, kept: KeptEdits): string {
  const place = kept.position > 0 ? String(kept.position)
    : kept.row.kind === "record" ? `#${kept.row.id}` : tr("record-grid-new-row");
  return `${buffer.table}:${place}`;
}

export function RecordTabs({ routeActive = true, searchOpen, onOpenTablePicker, emptyPage, renderEditor }: RecordTabsProps) {
  const ws = useWorkspace(useShallow((state) => ({
    selectedProfile: state.selectedProfile,
    recordBuffers: state.recordBuffers,
    activeRecordBufferKey: state.activeRecordBufferKey,
    buffersPending: state.buffersPending > 0,
    recordPlaces: state.recordPlaces,
    recordPanes: state.recordPanes,
    activateRecordBuffer: state.activateRecordBuffer,
    releaseUnusedViews: state.releaseUnusedViews,
    openKeptRow: state.openKeptRow,
  })));
  const nav = useNavigate();
  const initialized = useRef(false);
  const [restored, setRestored] = useState(false);
  const [catalogShown, setCatalogShown] = useState(false);
  const buffers = ws.recordBuffers.filter((buffer) => buffer.profile === "global" || buffer.profile === ws.selectedProfile);
  const activeBuffer = buffers.find((buffer) => buffer.key === ws.activeRecordBufferKey) ?? buffers[0];
  const activeKey = activeBuffer?.key;
  const [readyKeys, setReadyKeys] = useState(() => new Set<string>());
  const [displayedKey, setDisplayedKey] = useState<string>();
  const shownKey = !ws.recordPanes && activeKey && !readyKeys.has(activeKey) && buffers.some((buffer) => buffer.key === displayedKey)
    ? displayedKey : activeKey;
  const noBuffers = buffers.length === 0;
  const empty = emptyRecordPage({ routeActive, restored, pending: ws.buffersPending, catalogShown });
  const showLoading = useDeferredLoading(noBuffers && ws.buffersPending);
  const bufferlineRef = useRef<HTMLDivElement>(null);
  const [desktopTools, setDesktopTools] = useState<HTMLDivElement | null>(null);
  const [tabsSheetOpen, setTabsSheetOpen] = useState(false);
  const openTabsSheet = useCallback(() => setTabsSheetOpen(true), []);
  const panes = ws.recordPanes?.keys.every((key) => buffers.some((buffer) => buffer.key === key)) ? ws.recordPanes : null;
  const { host, setHost, limits, direction } = useRecordPanes(routeActive && !searchOpen && !tabsSheetOpen ? activeKey : undefined, panes?.direction);
  const { button: rowsButton, panel: rowsPanel } = useRowsPanel(host, {
    direction,
    slot: panes?.keys.indexOf(activeKey ?? "") ?? -1,
    grid: activeBuffer?.gridSelectedId !== undefined,
    canSplit: limits.vertical !== null,
  });
  const layout = recordTabLayout(ws);
  const unused = layout.unused.join(",");
  useEffect(() => {
    if (unused) ws.releaseUnusedViews();
  }, [unused, ws.releaseUnusedViews]);

  // Tabs come in the order they were opened, as in helix; hidden profiles' tabs are left out.
  const tabEntries = recordTabs(ws.recordPlaces, layout.shared).flatMap((tab): RecordTabEntry[] => {
    const buffer = buffers.find((candidate) => candidate.key === String(tab.key));
    if (!buffer) return [];
    if (tab.kind !== "kept") return [{ kind: "buffer", buffer }];
    const kept = buffer.kept.find((candidate) => sameRow(candidate.row, tab.row));
    return kept ? [{ kind: "kept", buffer, kept, label: keptLabel(buffer, kept) }] : [];
  });
  const count = tabEntries.length;
  const hasDirty = tabEntries.some((entry) => entry.kind === "kept" || recordTabStatus(entry.buffer) === "dirty");
  const hasError = tabEntries.some((entry) => entry.kind === "buffer" && recordTabStatus(entry.buffer) === "error");
  const tabSwitcher = useMemo<RecordTabSwitcher>(() => ({
    desktopTools, rowsPanel, count, hasDirty, hasError, open: openTabsSheet,
  }), [desktopTools, rowsPanel, count, hasDirty, hasError, openTabsSheet]);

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

  // Keep the active tab visible when the toolbar or the window changes width.
  useEffect(() => {
    const line = bufferlineRef.current;
    if (!routeActive || !line) return;
    const tab = line.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
    if (!tab) return;
    const group = tab.parentElement ?? tab;
    const revealTab = () => {
      if (line.scrollWidth <= line.clientWidth) return;
      const lineBox = line.getBoundingClientRect();
      const tabBox = group.getBoundingClientRect();
      if (tabBox.left < lineBox.left) line.scrollLeft -= lineBox.left - tabBox.left;
      else if (tabBox.right > lineBox.right) line.scrollLeft += tabBox.right - lineBox.right;
    };
    const observer = new ResizeObserver(revealTab);
    observer.observe(line);
    observer.observe(group);
    return () => observer.disconnect();
  }, [routeActive, activeKey, count, limits]);

  useEffect(() => {
    if (routeActive && activeBuffer && activeBuffer.key !== ws.activeRecordBufferKey) ws.activateRecordBuffer(activeBuffer.key);
  }, [routeActive, activeBuffer, ws.activeRecordBufferKey, ws.activateRecordBuffer]);

  useEffect(() => {
    if (!routeActive || initialized.current || ws.buffersPending) return;
    initialized.current = true;
    setRestored(true);
    const workspace = useWorkspace.getState();
    if (workspace.recordBuffers.length === 0 && workspace.selectedTable) {
      const profile = workspace.selectedProfileForTable || workspace.selectedProfile;
      // The table tools can select a table of another profile, and its records are not shown in this one.
      if (profile !== "global" && profile !== workspace.selectedProfile) return;
      const remembered = workspace.pendingExactRecord ?? workspace.lastRecord;
      if (remembered?.profile === profile && remembered.table === workspace.selectedTable) {
        workspace.openExactRecord(remembered.profile, remembered.table, remembered.id);
      } else {
        workspace.openRecordBuffer(profile, workspace.selectedTable);
      }
    }
  }, [routeActive, ws.buffersPending]);

  useEffect(() => {
    setCatalogShown(noBuffers && empty === "catalog");
  }, [noBuffers, empty]);

  useEffect(() => {
    if (!routeActive) setTabsSheetOpen(false);
  }, [routeActive]);

  if (noBuffers) {
    if (empty === "catalog") return emptyPage;
    return <div className="p-4 text-sm text-muted-foreground">{showLoading && tr("msg-loading")}</div>;
  }

  return (
    <Tabs value={activeKey ?? ""} onValueChange={ws.activateRecordBuffer} className="min-h-0 min-w-0 flex-1 gap-0">
      <div className="record-bufferline flex shrink-0 items-center gap-x-2 border-b bg-bufferline px-4 text-bufferline-foreground">
        <TabsList ref={bufferlineRef} aria-label={tr("record-buffers-label")} className="min-w-0 shrink justify-start overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-none p-0 group-data-[orientation=horizontal]/tabs:h-11">
        {tabEntries.flatMap((entry) => {
          const buffer = entry.buffer;
          if (entry.kind === "kept") {
            const { kept, label } = entry;
            return [
              <button
                key={`${buffer.key}:${kept.row.kind === "record" ? kept.row.id : "new"}`}
                type="button"
                data-status="dirty"
                title={`${buffer.profile}/${label} · ${tr("record-buffer-unsaved")}`}
                className="inline-flex h-[calc(100%-1px)] min-w-[min(7rem,100%)] max-w-[min(20rem,100%)] flex-initial cursor-pointer max-md:min-h-9 max-md:max-w-[12rem] items-center gap-1 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                onClick={(event) => {
                  event.currentTarget.blur();
                  ws.openKeptRow(buffer.key, kept.row);
                }}
              >
                <span className="flex w-4 shrink-0 items-center justify-center">
                  <span className="h-1.5 w-1.5 rounded-full bg-current" aria-label={tr("record-buffer-unsaved")} />
                </span>
                <MiddleEllipsis className="overflow-hidden" text={label} />
              </button>,
            ];
          }
          const status = recordTabStatus(buffer);
          const label = bufferLabel(buffer);
          const title = `${buffer.profile}/${label}` + (buffer.saveError ? ` · ${tr("record-buffer-save-failed")}: ${buffer.saveError}` : "");
          const current = buffer.key === activeKey;
          return [
            <div
              key={buffer.key}
              className={cn("flex h-full min-w-[min(9rem,100%)] max-w-[min(20rem,100%)] flex-initial shrink items-center border-t-2 border-transparent pr-1",
                current && "border-t-primary bg-bufferline-active text-bufferline-active-foreground")}
            >
              <TabsTrigger
                data-status={status}
                value={buffer.key}
                title={title}
                className="min-w-0 shrink cursor-pointer gap-1 overflow-hidden rounded-none border-0 pl-3 pr-1 transition-colors after:hidden"
                onClick={(event) => { event.currentTarget.blur(); }}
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
                <MiddleEllipsis className="overflow-hidden font-medium" text={label} />
              </TabsTrigger>
              {(direction || limits.vertical !== null) && (
                <OpenBesideButton target={{ kind: "buffer", key: buffer.key }} label={label} />
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="max-md:size-7"
                disabled={!recordTabCanClose(buffer)}
                aria-label={tr("record-buffer-close", { record: label })}
                onClick={() => void requestCloseRecordTab(buffer.key)}
              >
                <X className="size-3" />
              </Button>
            </div>,
          ];
        })}
        </TabsList>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="shrink-0"
          aria-label={tr("record-tab-open-table")}
          title={tr("record-tab-open-table")}
          onClick={() => {
            if (onOpenTablePicker) onOpenTablePicker();
            else nav("/tables");
          }}
        >
          <Plus className="size-3.5" />
          <span className="hidden lg:inline">{tr("record-tab-open-table")}</span>
        </Button>
        <div className="flex items-center gap-0.5">
          {rowsButton}
          <RecordPaneButtons limits={limits} direction={direction} />
        </div>
        <div ref={setDesktopTools} className="ml-auto flex max-w-[60%] shrink-0 flex-wrap items-center justify-end gap-1 empty:hidden" />
      </div>
      <RecordPanes setHost={setHost} direction={direction} limits={limits}>
        {ws.recordBuffers.map((buffer) => {
          const slot = direction && panes ? panes.keys.indexOf(buffer.key) : -1;
          const shown = direction ? slot >= 0 : buffer.key === shownKey;
          const isVisible = routeActive && shown;
          const isActive = isVisible && buffer.key === activeKey;
          const activate = (beforeClick: boolean) => {
            if (slot < 0 || !isVisible || searchOpen || useWorkspace.getState().activeRecordBufferKey === buffer.key) return;
            if (beforeClick) flushSync(() => ws.activateRecordBuffer(buffer.key));
            else ws.activateRecordBuffer(buffer.key);
          };
          return (
            <TabsContent
              key={buffer.key}
              value={buffer.key}
              forceMount
              hidden={!shown}
              data-pane={slot >= 0 ? slot : undefined}
              className={shown ? "flex min-h-0 flex-1 flex-col" : "hidden"}
              onPointerDownCapture={(event) => {
                if (event.pointerType === "mouse" && event.button === 0 && event.currentTarget.contains(event.target as Node)) activate(true);
              }}
              onClickCapture={(event) => {
                if (event.currentTarget.contains(event.target as Node)) activate(true);
              }}
              onFocusCapture={(event) => {
                if (event.currentTarget.contains(event.target)) activate(false);
              }}
            >
              {slot >= 0 && <RecordPaneHeader buffer={buffer} label={bufferLabel(buffer)} active={isActive} />}
              {renderEditor(buffer, { isActive, isVisible, inSplit: !!panes }, markReady, tabSwitcher)}
            </TabsContent>
          );
        })}
      </RecordPanes>
      {/* Phones hide the tab strip; the record title opens this sheet instead. */}
      <Sheet open={tabsSheetOpen} onOpenChange={setTabsSheetOpen}>
        <SheetContent side="bottom" aria-describedby={undefined} className="gap-0">
          <SheetHeader className="pb-2 pr-14">
            <SheetTitle>{tr("record-buffers-label")}</SheetTitle>
          </SheetHeader>
          <ul className="flex flex-col gap-1 px-2">
            {tabEntries.map((entry) => {
              const buffer = entry.buffer;
              const kept = entry.kind === "kept";
              const status = kept ? "dirty" : recordTabStatus(buffer);
              const current = !kept && buffer.key === activeKey;
              const label = kept ? entry.label : bufferLabel(buffer);
              const statusLabel = status === "saving" ? tr("record-buffer-saving")
                : status === "error" ? tr("record-buffer-save-failed")
                : status === "dirty" ? tr("record-buffer-unsaved") : undefined;
              return (
                <li
                  key={kept ? `${buffer.key}:${entry.kept.row.kind === "record" ? entry.kept.row.id : "new"}` : buffer.key}
                  className={cn("flex min-h-12 items-stretch gap-1 rounded-md", current && "bg-accent text-accent-foreground")}
                >
                  <button
                    type="button"
                    aria-current={current ? "page" : undefined}
                    className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-ring"
                    onClick={() => {
                      setTabsSheetOpen(false);
                      if (entry.kind === "kept") ws.openKeptRow(buffer.key, entry.kept.row);
                      else ws.activateRecordBuffer(buffer.key);
                    }}
                  >
                    <span className={cn("flex w-4 shrink-0 items-center justify-center", status === "error" && "text-destructive-text")}>
                      {status === "saving" ? (
                        <LoaderCircle className="h-4 w-4 animate-spin" aria-label={statusLabel} />
                      ) : status === "error" ? (
                        <CircleAlert className="h-4 w-4" aria-label={statusLabel} />
                      ) : status === "dirty" ? (
                        <span className="h-2 w-2 rounded-full bg-current" aria-label={statusLabel} />
                      ) : (
                        <Table2 className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={cn("truncate text-sm", current ? "font-semibold" : "font-medium")}>{label}</span>
                      {buffer.profile !== ws.selectedProfile && <span className="truncate text-xs text-muted-foreground">{buffer.profile}</span>}
                      {!kept && buffer.saveError && (
                        <span className="text-xs whitespace-pre-wrap break-words text-destructive-text">{tr("record-buffer-save-failed")}: {buffer.saveError}</span>
                      )}
                    </span>
                  </button>
                  {!kept && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11 shrink-0 self-center"
                      disabled={!recordTabCanClose(buffer)}
                      aria-label={tr("record-buffer-close", { record: bufferLabel(buffer) })}
                      onClick={() => void requestCloseRecordTab(buffer.key)}
                    >
                      <X className="size-4" />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          <SheetFooter className="pt-3">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={async () => {
                setTabsSheetOpen(false);
                if (await confirmDiscardUnsavedChanges()) nav("/tables");
              }}
            >
              <Plus />
              {tr("td-choose-table")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </Tabs>
  );
}
