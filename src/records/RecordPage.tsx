import { useCallback, useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useLocation, useSearchParams } from "react-router-dom";
import { Search, X } from "lucide-react";
import { translate as tr } from "@/i18n";
import { CompanyReview } from "@/records/components/CompanyReview";
import type { CompanyUpdates } from "@/records/useCompanyUpdates";
import { RecordEditor } from "@/records/RecordEditor";
import { RecordSearch, type SearchMode, type SearchOpenKind } from "@/records/components/RecordSearch";
import { RecordTabs } from "@/records/components/RecordTabs";
import type { ActiveRecordFilter } from "@/records/lib/recordEditorHelpers";
import { actionIn, registerActions, useKeymapModes } from "@/shared/keybindings/keybindings";
import { Button } from "@/shared/ui/button";
import TablesPage from "@/tables/TablesPage";
import { usePageMark } from "@/shared/utils/pageMarks";
import { recordBuffersSettled, useWorkspace } from "@/workspace/store";
import "@/records/styles/mobile-record.css";
import "@/records/panes/recordPanes.css";

type NarrowRequest = { key: string; filter: ActiveRecordFilter; sequence: number };

/** The page stays mounted while the user is elsewhere; `routeActive` is false then and nothing on it reacts to keys. */
export default function RecordPage({ routeActive = true, companyUpdates }: { routeActive?: boolean; companyUpdates: CompanyUpdates }) {
  usePageMark("record-shown", routeActive);
  const ws = useWorkspace(useShallow((state) => ({
    selectedProfile: state.selectedProfile,
    recordBuffers: state.recordBuffers,
    activeRecordBufferKey: state.activeRecordBufferKey,
  })));
  const reportReturn = useLocation().state?.reportReturn;
  const [searchParams, setSearchParams] = useSearchParams();
  const viewParam = searchParams.get("view");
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

  const setSearchOpen = useCallback((open: boolean, mode?: SearchMode) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (open) next.set("search", "1"); else next.delete("search");
      if (open && mode) next.set("search_mode", mode); else next.delete("search_mode");
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const handleRecordOpened = useCallback((kind: SearchOpenKind) => {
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
      setOpenedRecord((current) => ({ key, sequence: (current?.sequence ?? 0) + 1 }));
    });
  }, [setSearchParams]);

  const noBuffers = buffers.length === 0;
  useEffect(() => {
    if (!routeActive || reviewing || !noBuffers) return;
    return registerActions({ picker_toggle: () => setSearchOpen(!searchOpen, "tables") });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeActive, reviewing, noBuffers, searchOpen]);

  const activeKey = activeBuffer?.key;
  const handleNarrow = useCallback((filter: ActiveRecordFilter) => {
    if (activeKey === undefined) return;
    setNarrowRequest((current) => ({ key: activeKey, filter, sequence: (current?.sequence ?? 0) + 1 }));
    setSearchOpen(false);
  }, [activeKey, setSearchOpen]);
  const handleFind = useCallback(() => setSearchOpen(!searchOpen, "data"), [searchOpen, setSearchOpen]);
  const handleFindTables = useCallback(() => setSearchOpen(!searchOpen, "tables"), [searchOpen, setSearchOpen]);
  const openTablePicker = useCallback(() => setSearchOpen(true, "tables"), [setSearchOpen]);
  const refresh = companyUpdates.refresh;
  const handleReviewCompanies = useCallback(() => {
    refresh();
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      next.set("registry", "1");
      return next;
    });
  }, [refresh, setSearchParams]);

  return (
    <div className="record-page">
      {reviewing && <CompanyReview updates={companyUpdates} close={() => setSearchParams(current => {
        const next = new URLSearchParams(current);
        next.delete("registry");
        return next;
      }, { replace: true })} />}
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
          searchOpen={searchOpen}
          onOpenTablePicker={openTablePicker}
          emptyPage={
            <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-3 py-4 [scrollbar-gutter:stable] sm:px-6 sm:py-6 lg:px-8">
              <TablesPage actions={
                <Button data-record-search variant="outline" onClick={() => setSearchOpen(!searchOpen)} aria-expanded={searchOpen} aria-controls="record-search">
                  <Search />
                  {tr("nav-search")}
                </Button>
              } />
            </div>
          }
          renderEditor={(buffer, { isActive, isVisible, inSplit }, onReady, tabSwitcher) => (
            <RecordEditor
              buffer={buffer}
              isActive={isActive}
              isVisible={isVisible}
              inSplit={inSplit}
              onReady={onReady}
              tabSwitcher={tabSwitcher}
              reportReturn={reportReturn}
              viewParam={viewParam}
              searchOpen={searchOpen}
              openedRecord={openedRecord}
              narrowRequest={narrowRequest}
              onFilterChange={handleFilterChange}
              onFind={handleFind}
              onFindTables={handleFindTables}
              onReviewCompanies={handleReviewCompanies}
            />
          )}
        />
      </div>
    </div>
  );
}
