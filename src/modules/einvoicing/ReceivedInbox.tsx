import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { permitsTable } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateError } from "@/i18n";
import { ReviewButtons } from "@/modules/connect_tables/review/ReviewButtons";
import { useSourceReviews } from "@/modules/connect_tables/review/useSourceReviews";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { InvoicePdf } from "./postman/InvoicePdf";
import { OriginalXml } from "./postman/OriginalXml";
import { useWorkspace } from "@/workspace/store";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { ChannelPicker, PostmanName, type HistoryFilter } from "./ChannelPicker";
import { currentChannel } from "./postman/setup";
import { DocumentSource, einvoicingApi, type Channel, type ReceivedDocument } from "./api";
import { ReceivedLine } from "./received/ReceivedLine";

export function ReceivedInbox({ profile, active, channels, filter, onFilter }: HistoryFilter & { profile: string; active: boolean; channels: Channel[] }) {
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
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);

  const refresh = useCallback(async (before = "0", fetchNew = false, keepRows = 0) => {
    const request = ++sequence.current;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (fetchNew && current) {
        const result = await einvoicingApi.einvoicingReceive(profile, current.name);
        if (sequence.current !== request) return;
        setMessage(tr("einvoicing-received-count", { count: result.documents.length })
          + (result.has_more ? " " + tr("postman-more") : ""));
        setError([result.warning_notice && translateError(result.warning_notice), ...result.failures.map(failure => tr("einvoicing-receive-failed", {
          id: failure.provider_document_id, error: translateError(failure.error),
        }))].filter(Boolean).join("\n"));
      }
      const rows: ReceivedDocument[] = [];
      let cursor = before;
      do {
        const page = await einvoicingApi.einvoicingReceived(profile, filter, cursor);
        if (sequence.current !== request) return;
        rows.push(...page.documents);
        cursor = page.next_before_id;
      } while (cursor !== "0" && rows.length < keepRows);
      setEntries(current => before === "0" ? rows : [...current, ...rows]);
      setOlder(cursor);
    } catch (cause) {
      if (sequence.current === request) setError(previous => [previous, translateError(cause)].filter(Boolean).join("\n"));
    } finally { if (sequence.current === request) setBusy(false); }
  }, [profile, current, filter]);
  useEffect(() => {
    setEntries([]);
    setOlder("0");
    if (read) void refresh();
    return () => { sequence.current++; };
  }, [refresh, read]);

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
      if (sequence.current === request) setError(translateError(cause));
    } finally { if (sequence.current === request) setBusy(false); }
  }

  function openRecord(id: string) {
    if (useWorkspace.getState().openExactRecord(profile, "received_invoices", id)) navigate("/record?view=form");
    else setError(tr("msg-cannot-open-the-selected-record"));
  }

  if (!read) return <FeedbackAlert>{tr("postman-no-access")}</FeedbackAlert>;
  return <section className="grid min-w-0 grid-cols-1 gap-3 [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="mr-auto text-lg font-semibold">{tr("einvoicing-received")}</h2>
      <ChannelPicker channels={channels} filter={filter} onFilter={onFilter} disabled={busy} />
      <Button variant="outline" size="sm" disabled={busy} onClick={() => refresh()}><RefreshCw />{tr("gui-refresh")}</Button>
      {current && canImport && <Button size="sm" className="h-auto min-h-8 max-w-full flex-wrap whitespace-normal py-1"
        disabled={busy} onClick={() => refresh("0", true)}>
        {tr("einvoicing-receive")} · <PostmanName name={current.name} channel={current} />
      </Button>}
    </div>
    {message && <FeedbackAlert tone="success">{message}</FeedbackAlert>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {busy && <LoadingStatus label={tr("common-loading")} />}
    {!error && !busy && entries.length === 0 && <p className="text-sm text-muted-foreground">{tr("einvoicing-no-received")}</p>}
    {entries.length > 0 && <div className="@container min-w-0 rounded-lg border">
      <div className="grid min-w-0 grid-cols-2 gap-x-3 divide-y px-3 @5xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_max-content_minmax(0,1.4fr)_minmax(0,1.4fr)_auto_auto]">
        {entries.map(item => {
          const channel = channels.find(entry => entry.name === item.channel);
          const source = item.record_id;
          return <ReceivedLine key={JSON.stringify([profile, item.channel, item.id])} profile={profile} item={item} channel={channel}
            showPostman={channels.length > 1}
            review={source && reviews.some(({ states }) => states.has(source)) &&
              <ReviewButtons reviews={reviews} source={source} onOpen={navigate} />}
            mayAnswer={canImport} update={view => setEntries(rows => rows.map(row =>
              row.id === item.id && row.channel === item.channel ? { ...row, answer_summary: view.summary, provider_approval: view.decision.approval } : row))}>
            {canImport && !item.record_id && <Button size="sm" disabled={busy} onClick={() => importAgain(item)}>
              {tr(item.settled ? "inbox-import-again" : "postman-finish")}
            </Button>}
            {source && <Button variant="link" size="sm" onClick={() => openRecord(source)}>
              {tr("gui-open-record")} #{source}
            </Button>}
            <InvoicePdf source={DocumentSource.Inbox} profile={profile} item={item} channel={channel} />
            <OriginalXml source={DocumentSource.Inbox} profile={profile} item={item} />
          </ReceivedLine>;
        })}
      </div>
    </div>}
    {older !== "0" && <Button size="sm" variant="outline" className="justify-self-start" disabled={busy}
      onClick={() => refresh(older)}>{tr("gui-load-more")}</Button>}
  </section>;
}
