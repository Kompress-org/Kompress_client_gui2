import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { permitsTable } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateError } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { useWorkspace } from "@/workspace/store";
import { einvoicingApi, type ReceivedDocument } from "./api";
import { approvalLabels, ProviderApproval } from "./postman/model";

export function ReceivedInbox({ profile, channel, disabled, archiveEnabled }: {
  profile: string; channel: string; disabled: boolean; archiveEnabled: boolean;
}) {
  const navigate = useNavigate();
  const permissions = useAuth(state => state.permissions);
  const read = permitsTable(permissions, profile, "e_inbox", "read");
  const receive = !disabled && read && permitsTable(permissions, profile, "e_inbox", "import");
  const [archive, setArchive] = useState(false);
  const [entries, setEntries] = useState<ReceivedDocument[]>([]);
  const [older, setOlder] = useState("0");
  const [xml, setXml] = useState<string>();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);

  const refresh = useCallback(async (before = "0", receiveWithArchive?: boolean) => {
    const request = ++sequence.current;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (receiveWithArchive !== undefined) {
        const result = await einvoicingApi.einvoicingReceive(profile, channel, receiveWithArchive);
        if (sequence.current !== request) return;
        setMessage(tr("einvoicing-received-count", { count: String(result.documents.length) })
          + (result.has_more ? " " + tr("postman-more") : ""));
        setError(result.failures.map(failure => tr("einvoicing-receive-failed", {
          id: failure.provider_document_id, error: translateError(failure.error),
        })).join("\n"));
      }
      const page = await einvoicingApi.einvoicingReceived(profile, channel, before);
      if (sequence.current !== request) return;
      setEntries(current => before === "0" ? page.documents : [...current, ...page.documents]);
      setOlder(page.next_before_id);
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
    if (useWorkspace.getState().openExactRecord(profile, "inbox_invoices", id)) navigate("/record?view=form");
    else setError(tr("msg-cannot-open-the-selected-record"));
  }

  if (!read) return null;
  return <section className="grid min-w-0 gap-3">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="mr-auto text-lg font-semibold">{tr("einvoicing-received")} · {channel}</h2>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => refresh()}><RefreshCw />{tr("gui-refresh")}</Button>
      {receive && archiveEnabled && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={archive}
        disabled={busy} onChange={event => setArchive(event.target.checked)} />{tr("einvoicing-archive")}</label>}
      {receive && <Button size="sm" disabled={busy} onClick={() => refresh("0", archiveEnabled && archive)}>{tr("einvoicing-receive")}</Button>}
    </div>
    {message && <FeedbackAlert tone="success">{message}</FeedbackAlert>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {busy && <p role="status">{tr("common-loading")}</p>}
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
        {item.record_id && <Button variant="link" size="sm" onClick={() => openRecord(item.record_id!)}>
          {tr("gui-open-record")} #{item.record_id}
        </Button>}
        <Button size="sm" variant="outline" disabled={busy} onClick={() => openXml(item.id)}>{tr("inbox-original")}</Button>
        {item.archive_id && <span>{tr("legal-archive-stored", { id: item.archive_id })}</span>}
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
