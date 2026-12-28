import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { permitsTable } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateError, translateRefusal } from "@/i18n";
import { ReviewButtons } from "@/modules/connect_tables/review/ReviewButtons";
import { useSourceReviews } from "@/modules/connect_tables/review/useSourceReviews";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { useWorkspace } from "@/workspace/store";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { onRecordChanges } from "@/records/useRecordSync";
import { ChannelPicker, PostmanName, type HistoryFilter } from "./ChannelPicker";
import type { PostmanProblem } from "./postman/model";
import { ProblemNotice } from "./postman/ProblemNotice";
import { currentChannel } from "./postman/setup";
import { einvoicingApi, InboxView, type Channel, type ReceivedDocument } from "./api";
import { ReceivedLine } from "./received/ReceivedLine";

export function ReceivedInbox({ profile, active, channels, filter, onFilter, openPostman }: HistoryFilter & {
  profile: string; active: boolean; channels: Channel[]; openPostman: () => void;
}) {
  const current = currentChannel(channels);
  const navigate = useNavigate();
  const permissions = useAuth(state => state.permissions);
  const read = permitsTable(permissions, profile, "e_inbox", "read");
  const canImport = read && permitsTable(permissions, profile, "e_inbox", "import");
  const [entries, setEntries] = useState<ReceivedDocument[]>([]);
  // Allow can change the links without changing any of the inbox record IDs.
  const recordDataRevision = useWorkspace(state => state.recordDataRevision);
  const reviewIds = useMemo(() => active && read ? entries.flatMap(item => item.record_id ?? []) : [],
    [active, read, entries, recordDataRevision]);
  const reviews = useSourceReviews(profile, "received_invoices", reviewIds);
  const [older, setOlder] = useState("0");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState<PostmanProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  const receiving = useRef(false);

  const refresh = useCallback(async (before = "0", fetchNew = false, keepRows = 0) => {
    const request = ++sequence.current;
    setBusy(true);
    if (!keepRows) { setError(""); if (before === "0") setMessage(""); }
    try {
      let stopped: PostmanProblem | null = null;
      if (fetchNew && current) {
        receiving.current = true;
        const result = await einvoicingApi.einvoicingReceive(profile, current.name)
          .finally(() => { receiving.current = false; });
        if (sequence.current !== request) return;
        stopped = result.problem;
        if (!stopped || result.received_count) setMessage(tr("einvoicing-received-count", { count: result.received_count })
          + (result.has_more && !stopped ? " " + tr("postman-more") : ""));
        // A problem of one document only is already told by the notice above the list.
        const failures = stopped && !stopped.kind ? result.failures.slice(1) : result.failures;
        setError([result.warning_notice && translateError(result.warning_notice), ...failures.map(failure => tr("einvoicing-receive-failed", {
          id: failure.provider_document_id, error: translateError(failure.error),
        }))].filter(Boolean).join("\n"));
      }
      const rows: ReceivedDocument[] = [];
      let cursor = before;
      do {
        const page = await einvoicingApi.einvoicingReceived({ profile_name: profile, channel: filter, before_id: cursor,
          text: "", received_from: "", received_to: "", view: InboxView.All, review: null });
        if (sequence.current !== request) return;
        if (cursor === "0") setProblem(page.problem ?? stopped);
        rows.push(...page.documents);
        cursor = page.next_before_id;
      } while (cursor !== "0" && rows.length < keepRows);
      setEntries(current => before === "0" ? rows : [...current, ...rows]);
      setOlder(cursor);
    } catch (cause) {
      if (sequence.current === request) setError(previous => [previous, translateRefusal(cause)].filter(Boolean).join("\n"));
    } finally { if (sequence.current === request) setBusy(false); }
  }, [profile, current, filter]);
  useEffect(() => {
    setEntries([]);
    setOlder("0");
    setProblem(null);
    if (read) void refresh();
    return () => { sequence.current++; };
  }, [refresh, read]);
  // Invoices, and what the postman says about them, also arrive by themselves. Refresh reloads the list on its own.
  useEffect(() => {
    if (!read) return;
    return onRecordChanges((_activeProfile, rows) => {
      if (!receiving.current && (!rows || rows.has("e_inbox") || rows.has("received_invoices"))) void refresh("0", false, Math.max(entries.length, 1));
      return false;
    });
  }, [read, refresh, entries.length]);

  async function importAgain({ id, channel }: ReceivedDocument) {
    const request = ++sequence.current;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const updated = await einvoicingApi.importAgain({ profile_name: profile, channel, id });
      if (sequence.current !== request) return;
      // A successful retry can change the warnings on earlier pages too.
      if (updated.record_id) await refresh("0", false, entries.length);
      else setEntries(rows => rows.map(row => row.id === id ? updated : row));
    } catch (cause) {
      if (sequence.current === request) setError(translateRefusal(cause));
    } finally { if (sequence.current === request) setBusy(false); }
  }

  function openRecord(id: string) {
    if (useWorkspace.getState().openExactRecord(profile, "received_invoices", id)) navigate("/record?view=form");
    else setError(tr("msg-cannot-open-the-selected-record"));
  }

  if (!read) return <FeedbackAlert>{tr("postman-no-access")}</FeedbackAlert>;
  return <section className="grid min-w-0 grid-cols-1 gap-3 [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-lg font-semibold">{tr("einvoicing-received")}</h2>
      {current && <PostmanName name={current.name} channel={current} />}
      <ChannelPicker channels={channels} filter={filter} onFilter={onFilter} disabled={busy} />
      <RefreshButton className="ml-auto" loading={busy} onRefresh={() => refresh("0", canImport)} />
    </div>
    {problem && <ProblemNotice problem={problem} stopped="postman-receiving-stopped" openPostman={openPostman} />}
    {message && <FeedbackAlert tone="success">{message}</FeedbackAlert>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {busy && <LoadingStatus className={entries.length ? "sr-only" : undefined} label={tr("common-loading")} />}
    {!error && !problem && !busy && entries.length === 0 && <p className="text-sm text-muted-foreground">{tr("einvoicing-no-received")}</p>}
    {entries.length > 0 && <div className="@container min-w-0 rounded-lg border">
      <div className="grid min-w-0 grid-cols-2 gap-x-3 divide-y px-3 @4xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_fit-content(13rem)_max-content_minmax(0,1.25fr)_minmax(8.5rem,1.65fr)_auto_auto]">
        {entries.map(item => {
          const channel = channels.find(entry => entry.name === item.channel);
          const source = item.record_id;
          const again = canImport && !source && <Button size="sm" disabled={busy} onClick={() => importAgain(item)}>
            {tr(item.not_fetched ? "postman-fetch-again" : item.settled ? "inbox-import-again" : "postman-finish")}
          </Button>;
          return <ReceivedLine key={JSON.stringify([profile, item.channel, item.id])} profile={profile} item={item} channel={channel}
            review={source && reviews.some(({ states }) => states.has(source)) &&
              <ReviewButtons reviews={reviews} source={source} onOpen={navigate} />}
            retry={item.not_fetched && again} mayAnswer={canImport} update={view => setEntries(rows => rows.map(row =>
              row.id === item.id && row.channel === item.channel ? { ...row, answer_summary: view.summary } : row))}>
            {!item.not_fetched && again}
            {source && <Button variant="link" size="sm" onClick={() => openRecord(source)}>
              {tr("gui-open-record")} #{source}
            </Button>}
          </ReceivedLine>;
        })}
      </div>
    </div>}
    {older !== "0" && <Button size="sm" variant="outline" className="justify-self-start" disabled={busy}
      onClick={() => refresh(older)}>{tr("gui-load-more")}</Button>}
  </section>;
}
