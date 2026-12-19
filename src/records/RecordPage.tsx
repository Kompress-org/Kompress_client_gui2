import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, X } from "lucide-react";
import { translate as tr } from "@/i18n";
import { CompanyReview } from "@/records/components/CompanyReview";
import type { CompanyUpdates } from "@/records/useCompanyUpdates";
import { RecordEditor } from "@/records/RecordEditor";
import { RecordSearch, type SearchMode, type SearchOpenKind } from "@/records/components/RecordSearch";
import { RecordTabs } from "@/records/components/RecordTabs";
import type { ExactRecordTarget } from "@/records/lib/openExactRecord";
import type { ActiveRecordFilter } from "@/records/lib/recordEditorHelpers";
import { actionIn, registerActions, useKeymapModes } from "@/shared/keybindings/keybindings";
import { Button } from "@/shared/ui/button";
import { recordBuffersSettled, useWorkspace } from "@/workspace/store";
import "@/records/styles/mobile-record.css";

type NarrowRequest = { key: string; filter: ActiveRecordFilter; sequence: number };

/** The page stays mounted while the user is elsewhere; `routeActive` is false then and nothing on it reacts to keys. */
export default function RecordPage({ routeActive = true, companyUpdates }: { routeActive?: boolean; companyUpdates: CompanyUpdates }) {
  const ws = useWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();
  const [openedRecord, setOpenedRecord] = useState<{ key: string; sequence: number } | null>(null);
  const [narrowRequest, setNarrowRequest] = useState<NarrowRequest | null>(null);
  const [bufferFilters, setBufferFilters] = useState<Record<string, ActiveRecordFilter | null>>({});
  const handleFilterChange = useCallback((key: string, filter: ActiveRecordFilter | null) => {
    setBufferFilters((current) => current[key] === filter ? current : { ...current, [key]: filter });
  }, []);
  const reviewing = routeActive && searchParams.get("registry") === "1";
  const searchOpen = routeActive && !reviewing && searchParams.get("search") === "1";
  useKeymapModes(["form_search", "picker", "global"], searchOpen, { text: true });
  const searchModeParam = searchParams.get("search_mode");
  const requestedSearchMode: SearchMode | null = searchModeParam === "tables" || searchModeParam === "data" ? searchModeParam : null;
  const buffers = ws.recordBuffers.filter((buffer) => buffer.profile === "global" || buffer.profile === ws.selectedProfile);
  const activeBuffer = buffers.find((buffer) => buffer.key === ws.activeRecordBufferKey) ?? buffers[0];
  const profile = activeBuffer?.profile ?? ws.selectedProfile;
  const catalogProfile = ws.selectedProfile;

  function setSearchOpen(open: boolean, mode?: SearchMode) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (open) next.set("search", "1"); else next.delete("search");
      if (open && mode) next.set("search_mode", mode); else next.delete("search_mode");
      return next;
    }, { replace: true });
  }

  function handleRecordOpened(kind: SearchOpenKind, expected?: ExactRecordTarget) {
    // One update: each setSearchParams starts from this render's params, so a
    // second call would put `search` back.
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("search");
      next.delete("search_mode");
      next.delete("view");
      return next;
    }, { replace: true });
    if (kind !== "record") return;
    // The opened buffer is known once Tauri has answered.
    void recordBuffersSettled().then(() => {
      const workspace = useWorkspace.getState();
      const key = workspace.activeRecordBufferKey;
      const target = workspace.recordBuffers.find((buffer) => buffer.key === key);
      if (!target || target.dirty || target.saving) return;
      if (expected && (target.profile !== expected.profile || target.table !== expected.table
        || (target.request?.kind === "record" ? target.request.target.id : target.id) !== expected.id)) return;
      setOpenedRecord((current) => ({ key, sequence: (current?.sequence ?? 0) + 1 }));
    });
  }

  const noBuffers = buffers.length === 0;
  useEffect(() => {
    if (!routeActive || reviewing || !noBuffers) return;
    return registerActions({ picker_toggle: () => setSearchOpen(!searchOpen, "tables") });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeActive, reviewing, noBuffers, searchOpen]);

  function handleNarrow(filter: ActiveRecordFilter) {
    if (!activeBuffer) return;
    setNarrowRequest((current) => ({ key: activeBuffer.key, filter, sequence: (current?.sequence ?? 0) + 1 }));
    setSearchOpen(false);
  }

  return (
    <div className="record-page">
      {reviewing && <CompanyReview updates={companyUpdates} close={() => setSearchParams(current => {
        const next = new URLSearchParams(current);
        next.delete("registry");
        return next;
      }, { replace: true })} />}
      {!reviewing && noBuffers && ws.buffersPending === 0 && (
        <div className="p-4">
          <Button data-record-search variant="outline" onClick={() => setSearchOpen(!searchOpen)} aria-expanded={searchOpen} aria-controls="record-search">
            <Search />
            {tr("nav-search")}
          </Button>
        </div>
      )}
      {searchOpen && <button type="button" className="record-search-backdrop" aria-label={tr("common-dismiss")} onClick={() => setSearchOpen(false)} />}
      <div id="record-search" className="record-search-panel" hidden={!searchOpen} onKeyDown={(event) => {
        if (actionIn(event.nativeEvent, "general") === "exit" && !event.defaultPrevented && !event.nativeEvent.isComposing && event.keyCode !== 229) {
          event.preventDefault();
          event.stopPropagation();
          setSearchOpen(false);
        }
      }}>
        {/* On phones the panel can cover the whole page, leaving no backdrop to tap. */}
        <div className="pointer-events-none sticky top-0 z-10 flex h-0 justify-end md:hidden">
          <Button type="button" variant="ghost" size="icon" className="pointer-events-auto -mt-1 -mr-1 [@media(pointer:coarse)]:size-11" aria-label={tr("common-dismiss")} title={tr("common-dismiss")} onClick={() => setSearchOpen(false)}>
            <X />
          </Button>
        </div>
        <RecordSearch
          key={JSON.stringify([catalogProfile, profile])}
          profile={profile}
          catalogProfile={catalogProfile}
          initialTable={activeBuffer?.table ?? ""}
          requestedMode={requestedSearchMode}
          open={searchOpen}
          onRecordOpened={handleRecordOpened}
          narrowTable={activeBuffer?.profile === profile ? activeBuffer.table : ""}
          onNarrow={handleNarrow}
          activeFilter={activeBuffer ? bufferFilters[activeBuffer.key] ?? null : null}
        />
      </div>
      <div className={reviewing ? "hidden" : "contents"}>
        <RecordTabs
          routeActive={routeActive && !reviewing}
          onOpenTablePicker={() => setSearchOpen(true, "tables")}
          renderEditor={(buffer, isActive, onReady, tabSwitcher) => (
            <RecordEditor
              buffer={buffer}
              isActive={isActive}
              onReady={onReady}
              tabSwitcher={tabSwitcher}
              searchOpen={searchOpen}
              openedRecord={openedRecord}
              onRecordOpened={target => handleRecordOpened("record", target)}
              narrowRequest={narrowRequest}
              onFilterChange={handleFilterChange}
              onFind={() => setSearchOpen(!searchOpen, "data")}
              onFindTables={() => setSearchOpen(!searchOpen, "tables")}
              onReviewCompanies={() => {
                companyUpdates.refresh();
                setSearchParams(current => {
                  const next = new URLSearchParams(current);
                  next.set("registry", "1");
                  return next;
                });
              }}
            />
          )}
        />
      </div>
    </div>
  );
}
