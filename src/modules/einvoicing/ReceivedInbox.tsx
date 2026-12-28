import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { permitsTable } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateRefusal } from "@/i18n";
import type { Connection } from "@/modules/connect_tables/api";
import { useReviewSetup, useReviewStates } from "@/modules/connect_tables/review/useSourceReviews";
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
import { PostmanName, type HistoryFilter } from "./ChannelPicker";
import { ProviderEnvironment } from "./postman/model";
import { ProblemNotice } from "./postman/ProblemNotice";
import { saveOriginal, StoredFile } from "./postman/saveOriginal";
import { currentChannel } from "./postman/setup";
import { RowDialog } from "./answers/AnswerDialogs";
import type { Answers } from "./answers/model";
import type { Act } from "./answers/offers";
import { einvoicingApi, InboxView, type Channel, type ReceivedDocument, type ReviewScope } from "./api";
import { ApproveDialog, BulkBar, SavingResult, useSaveFiles } from "./received/BulkActions";
import { FilterBar } from "./received/FilterBar";
import { emptyFilter, hasFilter, openInbox, shownView, useInbox, viewCount } from "./received/inbox";
import { ownRecord } from "./received/OwnRecord";
import { documentName, ReceivedLine } from "./received/ReceivedLine";
import { storedName } from "./received/saving";
import { offersAnswers, rowKey, takenOf } from "./received/state";
import { useReceivedList } from "./received/useReceivedList";

const views = [
  { view: InboxView.ToImport, label: "received-view-import", empty: "received-empty-import" },
  { view: InboxView.ToApprove, label: "received-view-approve", empty: "received-empty-approve" },
  { view: InboxView.Rejected, label: "received-view-rejected", empty: "received-empty-rejected" },
  { view: InboxView.Problem, label: "received-view-problem", empty: "received-empty-problem" },
  { view: InboxView.All, label: "received-view-all", empty: "einvoicing-no-received" },
];
const columns = ["received-column-supplier", "received-column-dates", "received-column-amount", "received-column-state"];

type Opened = { item: ReceivedDocument; act: Act };

/** What was read about the rows last stays until the newer states are here, so that a refresh does not take them away. */
function useRowReviews(connections: Connection[], ids: string[]) {
  const read = useReviewStates(connections, ids);
  const last = useRef({ read, ids: new Set<string>() });
  if (read.length && last.current.read !== read) last.current = { read, ids: new Set(ids) };
  const reviews = connections.flatMap(({ profile, name }) =>
    last.current.read.find(({ connection }) => connection.profile === profile && connection.name === name) ?? []);
  return { reviews, isUnread: (id: string) => reviews.length < connections.length || connections.length > 0 && !last.current.ids.has(id) };
}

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
  const { filter, view: chosenView, connection: chosenName } = useInbox();

  const setup = useReviewSetup(profile, "received_invoices", read);
  const connection = setup.connections.find(({ name }) => name === chosenName) ?? setup.connections[0];
  const connections = useMemo(() => connection ? [connection, ...setup.connections.filter(item => item !== connection)] : [], [connection, setup.connections]);
  const review = useMemo<ReviewScope | null>(() => connection ? { profile: connection.profile, connection: connection.name } : null,
    [connection?.profile, connection?.name]);
  const list = useReceivedList({ profile, read, channel, current, review, pending: setup.pending });
  const { entries, counts, problem, reload } = list;
  useEffect(() => useInbox.setState({ channel, review }), [channel, review]);

  // Allow can change the links without changing any of the inbox record IDs.
  const recordDataRevision = useWorkspace(state => state.recordDataRevision);
  const reviewIds = useMemo(() => active && read ? entries.flatMap(item => item.record_id ?? []) : [],
    [active, read, entries, recordDataRevision]);
  const { reviews, isUnread } = useRowReviews(connections, reviewIds);

  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [opened, setOpened] = useState<Opened>();
  const [answered, setAnswered] = useState("");
  const [approving, setApproving] = useState(false);
  const [busy, setBusy] = useState(false);
  const channelOf = (item: ReceivedDocument) => channels.find(entry => entry.name === item.channel);
  const files = useSaveFiles(profile, channelOf);
  const root = useRef<HTMLElement>(null);
  const viewport = () => root.current?.closest("[data-slot=page-viewport]");
  const view = chosenView === undefined ? undefined : shownView(chosenView, review);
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
  function openInboxRecord(id: string) {
    if (useWorkspace.getState().openExactRecord(profile, "received_invoices", id)) leave("/record?view=form");
    else list.setError(tr("msg-cannot-open-the-selected-record"));
  }
  function update(item: ReceivedDocument, answers: Answers) {
    list.update({ ...item, answer_summary: answers.summary, provider_approval: answers.decision.approval || item.provider_approval });
  }
  async function importAgain({ channel, id }: ReceivedDocument) {
    setBusy(true);
    list.setError("");
    try {
      list.update(await einvoicingApi.importAgain({ profile_name: profile, channel, id }));
      // A successful retry can change the warnings on other rows too.
      await reload();
    } catch (cause) { list.setError(translateRefusal(cause)); }
    finally { setBusy(false); }
  }
  async function saveXml(item: ReceivedDocument) {
    list.setError("");
    try {
      await saveOriginal(StoredFile.Inbox, { profile_name: profile, channel: item.channel, id: item.id }, storedName(item, StoredFile.Inbox));
    } catch (cause) { list.setError(translateRefusal(cause)); }
  }
  async function startApproving() {
    setBusy(true);
    // A warning may have come after the rows were read.
    await reload();
    setBusy(false);
    setApproving(true);
  }
  function keepSelected<Result extends { item: ReceivedDocument }>(results: Result[], failed: (result: Result) => boolean) {
    setSelected(new Set(results.filter(failed).map(({ item }) => rowKey(item))));
  }
  function clearFilter() {
    onFilter("");
    useInbox.setState({ filter: emptyFilter });
  }

  if (!read) return <FeedbackAlert>{tr("postman-no-access")}</FeedbackAlert>;
  const working = busy || files.saving;
  const allSelected = chosen.length === entries.length;
  const total = view === undefined ? undefined : viewCount(view, counts);
  const live = opened && (entries.find(item => rowKey(item) === rowKey(opened.item)) ?? opened.item);
  return <section ref={root} className="grid min-w-0 grid-cols-1 gap-4 text-sm [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center gap-3">
      <h2 className="text-lg font-semibold">{tr("einvoicing-received")}</h2>
      {current && current.account?.environment !== ProviderEnvironment.Production && <PostmanName name={current.name} channel={current} />}
      <RefreshButton className="ml-auto" loading={list.receiving} onRefresh={() => { setAnswered(""); return list.refresh(canImport); }} />
    </div>
    <FilterBar channels={channels} filter={channel} onFilter={onFilter} connections={setup.connections} connection={connection?.name ?? ""} />
    {problem && <ProblemNotice problem={problem} stopped="postman-receiving-stopped" openPostman={openPostman}>{tr("received-only-new-missing")}</ProblemNotice>}
    {[list.message, answered].filter(Boolean).map((message, index) => <FeedbackAlert key={index} tone="success">{message}</FeedbackAlert>)}
    {[list.listError, list.error, files.error].filter(Boolean).map((error, index) => <ErrorAlert key={index}>{error}</ErrorAlert>)}
    {files.saving && <LoadingStatus label={files.progress} />}
    {files.saved && <SavingResult {...files.saved} dismiss={files.dismiss} />}
    {view === undefined ? !list.listError && <LoadingStatus label={tr("common-loading")} />
      : <Tabs value={String(view)} onValueChange={value => useInbox.setState({ view: Number(value) as InboxView })} className="min-w-0 gap-3">
        <TabsList aria-label={tr("received-views")} className="max-w-full flex-wrap justify-start group-data-[orientation=horizontal]/tabs:h-auto">
          {views.filter(item => item.view !== InboxView.ToImport || review).map(item => <TabsTrigger key={item.view} value={String(item.view)} className="h-auto min-h-7">
            {tr(item.label)}<span className="text-xs tabular-nums">{viewCount(item.view, counts)}</span>
          </TabsTrigger>)}
        </TabsList>
        <TabsContent value={String(view)} aria-busy={list.reading} className={cn("grid min-w-0 grid-cols-1 gap-3", list.outdated && "opacity-60")}>
          {entries.length === 0 ? <Placeholder bordered>
            {list.outdated ? <LoadingStatus label={tr("common-loading")} /> : <div className="grid justify-items-start gap-3">
              <p>{tr(filtered ? "received-empty-match" : views.find(item => item.view === view)!.empty)}</p>
              {filtered && <Button size="sm" variant="outline" onClick={clearFilter}>{tr("received-clear-filter")}</Button>}
            </div>}
          </Placeholder> : <div className="@container min-w-0 rounded-lg border">
            <ul className="grid min-w-0 grid-cols-1 divide-y @4xl:grid-cols-[auto_minmax(0,1fr)_max-content_max-content_fit-content(12rem)_max-content_fit-content(14rem)_auto]">
              <li className="col-span-full grid min-h-12 min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 rounded-t-lg bg-muted px-3 py-2 @4xl:grid-cols-subgrid">
                <Checkbox checked={allSelected ? true : chosen.length ? "indeterminate" : false} aria-label={tr("received-select-all")}
                  onCheckedChange={() => setSelected(new Set(allSelected ? [] : entries.map(rowKey)))} />
                {chosen.length > 0 ? <div className="@4xl:col-start-2 @4xl:col-end-[-1]">
                  <BulkBar count={chosen.length} mayAnswer={canImport && chosen.some(item => offersAnswers(item, channelOf(item)))} busy={working} approve={startApproving} clear={() => setSelected(new Set())}
                    save={async () => { const results = await files.save(chosen); if (results) keepSelected(results, ({ errors }) => errors.length > 0); }} />
                </div> : columns.map((column, index) => <span key={column} className={cn("font-medium", index > 0 && "hidden @4xl:block", index === 2 && "text-right")}>{tr(column)}</span>)}
              </li>
              {entries.map(item => {
                const key = rowKey(item);
                const source = item.record_id;
                return <ReceivedLine key={key} profile={profile} item={item} channel={channelOf(item)} taken={takenOf(item, reviews)}
                  reviewing={!!source && isUnread(source)} view={view} today={today} selected={selected.has(key)} mayAnswer={canImport} busy={working}
                  select={value => setSelected(previous => { const next = new Set(previous); if (value) next.add(key); else next.delete(key); return next; })}
                  actions={{
                    open: leave, importAgain: () => importAgain(item), saveXml: () => saveXml(item),
                    decide: act => { setAnswered(""); setOpened({ item, act }); },
                  }} details={source && <Button variant="link" size="sm" onClick={() => openInboxRecord(source)}>{tr("gui-open-record")} #{source}</Button>} />;
              })}
            </ul>
          </div>}
          {entries.length > 0 && <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
            {total !== undefined && <span className="tabular-nums">{tr("received-shown", { shown: entries.length, total: Math.max(total, entries.length) })}</span>}
            {list.older !== "0" && <Button size="sm" variant="outline" disabled={list.reading} onClick={list.more}>{tr("gui-load-more")}</Button>}
          </div>}
        </TabsContent>
      </Tabs>}
    {opened && live && <RowDialog key={rowKey(live)} profile={profile} item={live} act={opened.act} record={ownRecord(takenOf(live, reviews))}
      update={answers => update(live, answers)} done={text => { setAnswered(`${documentName(live)} · ${text}`); setOpened(undefined); void reload(); }}
      onClose={() => { setOpened(undefined); void reload(); }} />}
    {approving && <ApproveDialog profile={profile} items={chosen} channelOf={channelOf} update={update}
      onDone={results => { keepSelected(results, ({ error }) => !!error); void reload(); }} onClose={() => setApproving(false)} />}
  </section>;
}
