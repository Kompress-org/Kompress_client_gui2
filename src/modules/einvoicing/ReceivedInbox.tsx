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
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { useWorkspace } from "@/workspace/store";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { ChannelPicker } from "./ChannelPicker";
import { canExchange } from "./postman/setup";
import { einvoicingApi, XmlLinkMiss, type Channel, type ReceivedDocument } from "./api";
import { approvalLabels, ProviderApproval } from "./postman/model";

export function ReceivedInbox({ profile, channels }: { profile: string; channels: Channel[] }) {
  const [name, setName] = useState("");
  const channel = channels.find(item => item.name === name) ?? channels[0];
  return <div className="grid min-w-0 grid-cols-1 gap-3 [overflow-wrap:anywhere]">
    {channels.length > 1 && <ChannelPicker channels={channels} channel={channel.name} onChange={setName} />}
    <Inbox key={channel.name} profile={profile} channel={channel.name} disabled={!canExchange(channel)} />
  </div>;
}

function Inbox({ profile, channel, disabled }: {
  profile: string; channel: string; disabled: boolean;
}) {
  const navigate = useNavigate();
  const permissions = useAuth(state => state.permissions);
  const read = permitsTable(permissions, profile, "e_inbox", "read");
  const receive = !disabled && read && permitsTable(permissions, profile, "e_inbox", "import");
  const [entries, setEntries] = useState<ReceivedDocument[]>([]);
  const reviews = useReviewNames(profile, "received_invoices", read && entries.some(item => item.record_id));
  const [older, setOlder] = useState("0");
  const [xml, setXml] = useState<string>();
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
      if (fetchNew) {
        const result = await einvoicingApi.einvoicingReceive(profile, channel);
        if (sequence.current !== request) return;
        setMessage(tr("einvoicing-received-count", { count: result.documents.length })
          + (result.has_more ? " " + tr("postman-more") : ""));
        setError(result.failures.map(failure => tr("einvoicing-receive-failed", {
          id: failure.provider_document_id, error: translateError(failure.error),
        })).join("\n"));
      }
      const rows: ReceivedDocument[] = [];
      let cursor = before;
      do {
        const page = await einvoicingApi.einvoicingReceived(profile, channel, cursor);
        if (sequence.current !== request) return;
        rows.push(...page.documents);
        cursor = page.next_before_id;
      } while (cursor !== "0" && rows.length < keepRows);
      setEntries(current => before === "0" ? rows : [...current, ...rows]);
      setOlder(cursor);
    } catch (cause) {
      if (sequence.current === request) setError(previous => [previous, translateError(cause)].filter(Boolean).join("\n"));
    } finally { if (sequence.current === request) setBusy(false); }
  }, [profile, channel]);
  useEffect(() => {
    setEntries([]);
    setOlder("0");
    setXml(undefined);
    if (read) void refresh();
    return () => { sequence.current++; };
  }, [refresh, read]);

  async function importAgain(id: string) {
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

  async function openXml(id: string) {
    const request = ++sequence.current;
    setBusy(true);
    setError("");
    try {
      const detail = await einvoicingApi.receivedDetail({ profile_name: profile, channel, id });
      if (sequence.current === request) setXml(detail.xml);
    } catch (cause) {
      if (sequence.current === request) setError(translateError(cause));
    } finally { if (sequence.current === request) setBusy(false); }
  }

  function openRecord(id: string) {
    if (useWorkspace.getState().openExactRecord(profile, "received_invoices", id)) navigate("/record?view=form");
    else setError(tr("msg-cannot-open-the-selected-record"));
  }

  if (!read) return <FeedbackAlert>{tr("postman-no-access")}</FeedbackAlert>;
  return <section className="grid min-w-0 gap-3">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="mr-auto text-lg font-semibold">{tr("einvoicing-received")} · {channel}</h2>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => refresh()}><RefreshCw />{tr("gui-refresh")}</Button>
      {receive && <Button size="sm" disabled={busy} onClick={() => refresh("0", true)}>{tr("einvoicing-receive")}</Button>}
    </div>
    {message && <FeedbackAlert tone="success">{message}</FeedbackAlert>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {busy && <LoadingStatus label={tr("common-loading")} />}
    {!error && !busy && entries.length === 0 && <p className="text-sm text-muted-foreground">{tr("einvoicing-no-received")}</p>}
    {entries.length > 0 && <div className="divide-y rounded-lg border">
      {entries.map(item => <div key={item.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
        <div className="min-w-0 flex-1 basis-44 [overflow-wrap:anywhere]">
          <p className="font-semibold"><bdi>{item.document_id || item.provider_document_id}</bdi></p>
          <p className="text-muted-foreground"><bdi>{item.sender_participant_id}</bdi></p>
        </div>
        <span className="text-xs text-muted-foreground">{formatLocalDateTime(item.received_at)}</span>
        {!item.settled && <span className="text-warning-text">{tr("einvoicing-unsettled")}</span>}
        {item.provider_approval !== ProviderApproval.Unspecified &&
          <Badge variant="outline">{tr(approvalLabels[item.provider_approval] ?? "postman-unknown")}</Badge>}
        {receive && item.settled && !item.record_id && <Button size="sm" disabled={busy} onClick={() => importAgain(item.id)}>
          {tr("inbox-import-again")}
        </Button>}
        {item.record_id && <Button variant="link" size="sm" onClick={() => openRecord(item.record_id!)}>
          {tr("gui-open-record")} #{item.record_id}
        </Button>}
        {item.record_id && <ReviewButtons names={reviews} source={item.record_id} onOpen={navigate} />}
        <Button size="sm" variant="outline" disabled={busy} onClick={() => openXml(item.id)}>{tr("inbox-original")}</Button>
        {item.archive_id && <span>{tr("legal-archive-stored", { id: item.archive_id })}</span>}
        {item.warnings.length > 0 && <RecordWarnings profile={profile} warnings={item.warnings} />}
        {item.unfilled_links.map(link => <div key={JSON.stringify([link.table, link.row_id, link.link_column])} className="w-full text-warning-text">
          {tr(link.reason === XmlLinkMiss.Several ? "inbox-many-matches" : "inbox-no-match",
            { field: link.table + " #" + link.row_id + " · " + link.link_column })}
        </div>)}
        {item.import_error && <div className="w-full"><ErrorAlert>{translateError(item.import_error)}</ErrorAlert></div>}
      </div>)}
    </div>}
    {older !== "0" && <Button size="sm" variant="outline" className="justify-self-start" disabled={busy}
      onClick={() => refresh(older)}>{tr("gui-load-more")}</Button>}
    {xml !== undefined && <Dialog open onOpenChange={open => { if (!open) setXml(undefined); }}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader><DialogTitle>{tr("inbox-original")}</DialogTitle></DialogHeader>
        <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap break-all text-xs">{xml}</pre>
      </DialogContent>
    </Dialog>}
  </section>;
}
