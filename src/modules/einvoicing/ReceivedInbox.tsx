import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { permitsTable } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateError } from "@/i18n";
import { ReviewButtons, useReviewNames } from "@/modules/connect_tables/review/ReviewButtons";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { RecordWarnings } from "@/shared/record-warnings/RecordWarnings";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { InvoicePdf } from "./postman/InvoicePdf";
import { OriginalXml } from "./postman/OriginalXml";
import { useWorkspace } from "@/workspace/store";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { ChannelPicker, PostmanName, type HistoryFilter } from "./ChannelPicker";
import { currentChannel } from "./postman/setup";
import { DocumentSource, einvoicingApi, XmlLinkMiss, type Channel, type ReceivedDocument } from "./api";
import { AnswerDialog } from "./answers/AnswerDialog";
import { ProviderCapability } from "./postman/model";

export function ReceivedInbox({ profile, channels, filter, onFilter }: HistoryFilter & { profile: string; channels: Channel[] }) {
  const current = currentChannel(channels);
  const navigate = useNavigate();
  const permissions = useAuth(state => state.permissions);
  const read = permitsTable(permissions, profile, "e_inbox", "read");
  const canImport = read && permitsTable(permissions, profile, "e_inbox", "import");
  const [entries, setEntries] = useState<ReceivedDocument[]>([]);
  const reviews = useReviewNames(profile, "received_invoices", read && entries.some(item => item.record_id));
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
        setError([result.warning_notice, ...result.failures.map(failure => tr("einvoicing-receive-failed", {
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
    {entries.length > 0 && <div className="divide-y rounded-lg border">
      {entries.map(item => <div key={item.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
        <div className="min-w-0 flex-1 basis-44 [overflow-wrap:anywhere]">
          <PostmanName name={item.channel} channel={channels.find(entry => entry.name === item.channel)} />
          <p className="font-semibold"><bdi>{item.document_id || item.provider_document_id}</bdi></p>
          <p className="text-muted-foreground"><bdi>{item.sender_participant_id}</bdi></p>
        </div>
        <span className="text-xs text-muted-foreground">{formatLocalDateTime(item.received_at)}</span>
        {!item.settled && <span className="text-warning-text">{tr("einvoicing-unsettled")}</span>}
        {item.answer_summary && channels.find(entry => entry.name === item.channel)?.capabilities?.includes(ProviderCapability.InvoiceAnswers) &&
          <AnswerDialog profile={profile} item={item} mayAnswer={canImport} update={view => setEntries(rows => rows.map(row =>
            row.id === item.id && row.channel === item.channel ? { ...row, answer_summary: view.summary, provider_approval: view.decision.approval } : row))} />}
        {canImport && !item.record_id && <Button size="sm" disabled={busy} onClick={() => importAgain(item)}>
          {tr(item.settled ? "inbox-import-again" : "postman-finish")}
        </Button>}
        {item.record_id && <Button variant="link" size="sm" onClick={() => openRecord(item.record_id!)}>
          {tr("gui-open-record")} #{item.record_id}
        </Button>}
        {item.record_id && <ReviewButtons names={reviews} source={item.record_id} onOpen={navigate} />}
        <InvoicePdf source={DocumentSource.Inbox} profile={profile} item={item} channel={channels.find(entry => entry.name === item.channel)} />
        <OriginalXml source={DocumentSource.Inbox} profile={profile} item={item} />
        {item.archive_id && <span>{tr("legal-archive-stored", { id: item.archive_id })}</span>}
        {item.warnings.length > 0 && <RecordWarnings compact profile={profile} warnings={item.warnings} />}
        {item.unfilled_links.map(link => <div key={JSON.stringify([link.table, link.row_id, link.link_column])} className="w-full text-warning-text">
          {tr(link.reason === XmlLinkMiss.Several ? "inbox-many-matches" : "inbox-no-match",
            { field: link.table + " #" + link.row_id + " · " + link.link_column })}
        </div>)}
        {item.import_error && <div className="w-full"><ErrorAlert>{translateError(item.import_error)}</ErrorAlert></div>}
      </div>)}
    </div>}
    {older !== "0" && <Button size="sm" variant="outline" className="justify-self-start" disabled={busy}
      onClick={() => refresh(older)}>{tr("gui-load-more")}</Button>}
  </section>;
}
