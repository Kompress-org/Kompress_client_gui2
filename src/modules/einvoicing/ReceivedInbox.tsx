import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { permitsTable } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, useTranslation } from "@/i18n";
import { todayDateString } from "@/records/lib/behaviour";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Placeholder } from "@/shared/layout/Placeholder";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { cn } from "@/shared/utils/utils";
import { useWorkspace } from "@/workspace/store";
import { usePageWay } from "@/workspace/way/usePageWay";
import { PostmanName, type HistoryFilter } from "./ChannelPicker";
import { ProviderEnvironment } from "./postman/model";
import { ProblemNotice } from "./postman/ProblemNotice";
import { currentChannel } from "./postman/setup";
import { InboxView, type Channel } from "./api";
import { BulkBar, SavingResult, useSaveFiles } from "./received/BulkActions";
import { FilterBar } from "./received/FilterBar";
import { emptyFilter, hasFilter, openInbox, shownView, useInbox, viewCount } from "./received/inbox";
import { MappingButton } from "./received/mapping/MappingButton";
import { ReceivedLine } from "./received/ReceivedLine";
import { needsYear, rowKey } from "./received/state";
import { useReceivedList } from "./received/useReceivedList";
import { receivedWay } from "./received/way";

const views = [
  { view: InboxView.NotFinished, label: "received-view-open", empty: "received-empty-open" },
  { view: InboxView.ToApprove, label: "received-view-approve", empty: "received-empty-approve" },
  { view: InboxView.Approved, label: "received-view-approved", empty: "received-empty-approved" },
  { view: InboxView.Rejected, label: "received-view-rejected", empty: "received-empty-rejected" },
  { view: InboxView.Problem, label: "received-view-problem", empty: "received-empty-problem" },
  { view: InboxView.All, label: "received-view-all", empty: "einvoicing-no-received" },
];
const columns = ["received-column-supplier", "received-column-dates", "received-column-amount", "received-column-state"];

export function ReceivedInbox({ scope, profile, active, channels, filter: channel, onFilter, openPostman }: HistoryFilter & {
  scope: string; profile: string; active: boolean; channels: Channel[]; openPostman: () => void;
}) {
  useState(() => openInbox(scope, profile));
  const current = currentChannel(channels);
  const navigate = useNavigate();
  const permissions = useAuth(state => state.permissions);
  const today = todayDateString(useAuth(state => state.timezone));
  const read = permitsTable(permissions, profile, "e_inbox", "read");
  const canImport = read && permitsTable(permissions, profile, "e_inbox", "import");
  const { filter, view: chosenView } = useInbox();
  const { language } = useTranslation();
  usePageWay(useMemo(() => active ? receivedWay() : undefined, [active, language]));

  // The shared profile is no year.
  const year = useWorkspace(state => state.selectedProfile === profile ? "" : state.selectedProfile);
  const list = useReceivedList({ profile, read, channel, current, year });
  const { entries, counts, problem } = list;
  useEffect(() => useInbox.setState({ channel }), [channel]);

  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const files = useSaveFiles(profile);
  const root = useRef<HTMLElement>(null);
  const viewport = () => root.current?.closest("[data-slot=page-viewport]");
  const view = chosenView === undefined ? undefined : shownView(chosenView, year);
  const chosen = entries.filter(item => selected.has(rowKey(item)));
  const filtered = hasFilter(channel, filter);
  useEffect(() => setSelected(new Set()), [view, channel, filter]);

  useLayoutEffect(() => {
    const { place } = useInbox.getState();
    if (!list.loaded || !active || !place) return;
    viewport()?.scrollTo({ top: place.top });
    useInbox.setState({ place: undefined });
  }, [list.loaded, active]);

  function leave(route: string) {
    useInbox.setState({ place: { rows: entries.length, top: viewport()?.scrollTop ?? 0 } });
    navigate(route);
  }
  async function saveSelected() {
    const results = await files.save(chosen);
    // What could not be saved stays selected for another try.
    if (results) setSelected(new Set(results.filter(({ errors }) => errors.length).map(({ item }) => rowKey(item))));
  }
  function clearFilter() {
    onFilter("");
    useInbox.setState({ filter: emptyFilter });
  }

  if (!read) return <FeedbackAlert>{tr("postman-no-access")}</FeedbackAlert>;
  const allSelected = chosen.length === entries.length;
  const total = view === undefined ? undefined : viewCount(view, counts);
  return <section ref={root} aria-label={tr("einvoicing-received")} className="grid min-w-0 grid-cols-1 gap-4 text-sm [overflow-wrap:anywhere]">
    {current && current.account?.environment !== ProviderEnvironment.Production && <PostmanName name={current.name} channel={current} />}
    <FilterBar channels={channels} filter={channel} onFilter={onFilter}>
      <RefreshButton loading={list.receiving} onRefresh={() => list.refresh(canImport)} />
      <MappingButton year={year} channel={channel || current?.name || ""} open={leave} />
    </FilterBar>
    {problem && <ProblemNotice problem={problem} stopped="postman-receiving-stopped" openPostman={openPostman}>{tr("received-only-new-missing")}</ProblemNotice>}
    {list.message && <FeedbackAlert tone="success">{list.message}</FeedbackAlert>}
    {[list.listError, list.error, files.error].filter(Boolean).map((error, index) => <ErrorAlert key={index}>{error}</ErrorAlert>)}
    {files.saving && <LoadingStatus label={files.progress} />}
    {files.saved && <SavingResult {...files.saved} dismiss={files.dismiss} />}
    {view === undefined ? !list.listError && <LoadingStatus label={tr("common-loading")} />
      : <Tabs value={String(view)} onValueChange={value => useInbox.setState({ view: Number(value) as InboxView })} className="min-w-0 gap-3">
        <TabsList aria-label={tr("received-views")} className="max-w-full flex-wrap justify-start group-data-[orientation=horizontal]/tabs:h-auto">
          {views.filter(item => year || !needsYear(item.view)).map(item => <TabsTrigger key={item.view} value={String(item.view)} className="h-auto min-h-7">
            {tr(item.label)}<span className="text-xs tabular-nums">{viewCount(item.view, counts)}</span>
          </TabsTrigger>)}
        </TabsList>
        <TabsContent value={String(view)} aria-busy={list.reading} className={cn("grid min-w-0 grid-cols-1 gap-3", list.outdated && "opacity-60")}>
          {entries.length === 0 ? <Placeholder bordered>
            {list.outdated ? <LoadingStatus label={tr("common-loading")} /> : <div className="grid justify-items-start gap-3">
              <p>{tr(filtered ? "received-empty-match" : list.noLinks ? "received-empty-no-links" : views.find(item => item.view === view)!.empty, { year })}</p>
              {filtered && <Button size="sm" variant="outline" onClick={clearFilter}>{tr("received-clear-filter")}</Button>}
            </div>}
          </Placeholder> : <div className="@container min-w-0 rounded-lg border">
            <ul className="grid min-w-0 grid-cols-1 divide-y @4xl:grid-cols-[auto_minmax(0,1fr)_max-content_max-content_fit-content(13.5rem)_max-content]">
              <li className="col-span-full grid min-h-12 min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 rounded-t-lg bg-muted px-3 py-2 @4xl:grid-cols-subgrid">
                <Checkbox checked={allSelected ? true : chosen.length ? "indeterminate" : false} aria-label={tr("received-select-all")}
                  onCheckedChange={() => setSelected(new Set(allSelected ? [] : entries.map(rowKey)))} />
                {chosen.length > 0 ? <div className="@4xl:col-start-2 @4xl:col-end-[-1]">
                  <BulkBar count={chosen.length} busy={files.saving} clear={() => setSelected(new Set())} save={() => void saveSelected()} />
                </div> : <>
                  <span aria-hidden className="text-muted-foreground @4xl:hidden">{tr("received-select-all")}</span>
                  {columns.map((column, index) => <span key={column} className={cn("hidden font-medium @4xl:block", index === 2 && "text-right", index === 3 && "pl-3")}>{tr(column)}</span>)}
                </>}
              </li>
              {entries.map(item => {
                const key = rowKey(item);
                return <ReceivedLine key={key} profile={profile} year={year} item={item} today={today} selected={selected.has(key)} open={leave}
                  select={value => setSelected(previous => { const next = new Set(previous); if (value) next.add(key); else next.delete(key); return next; })} />;
              })}
            </ul>
          </div>}
          {entries.length > 0 && <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
            {total !== undefined && <span className="tabular-nums">{tr("received-shown", { shown: entries.length, total: Math.max(total, entries.length) })}</span>}
            {list.older !== "0" && <Button size="sm" variant="outline" disabled={list.reading} onClick={list.more}>{tr("gui-load-more")}</Button>}
          </div>}
        </TabsContent>
      </Tabs>}
  </section>;
}
