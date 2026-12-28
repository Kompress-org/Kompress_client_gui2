import { useRef, useState } from "react";
import { permitsTable } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateRefusal } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Advanced } from "../Advanced";
import { accountTarget, canAddTestInvoice, type Channel } from "./model";

const limitMB = 5;
type Receipt = { provider_document_id: string; message_id: string };

export function SandboxInbox({ channel, manager }: { channel: Channel; manager: boolean }) {
  const permissions = useAuth(state => state.permissions);
  const [file, setFile] = useState<File>();
  const [record, setRecord] = useState("");
  const [receipt, setReceipt] = useState<Receipt>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  if (!canAddTestInvoice(channel) || (!manager && (!permitsTable(permissions, channel.profile_name, "e_inbox", "import")
    || !permitsTable(permissions, channel.profile_name, "e_inbox", "read")))) return null;

  async function add() {
    setError(""); setReceipt(undefined); setBusy(true);
    try {
      if (file && file.size > limitMB * 1_000_000) throw new Error(tr("server-postman-test-size", { limit: limitMB }));
      const source = file ? { Xml: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer()) }
        : { IssuedRecord: Number(record) };
      if (!picker.current) return;
      const result = await invoke<Receipt>("einvoicing_sandbox_invoice", { account: accountTarget(channel), source });
      setReceipt(result); setRecord(""); setFile(undefined);
      if (picker.current) picker.current.value = "";
    } catch (cause) { setError(cause instanceof TypeError ? tr("postman-test-encoding") : translateRefusal(cause)); }
    finally { setBusy(false); }
  }

  return <details className="min-w-0 text-sm">
    <summary className="cursor-pointer font-medium">{tr("postman-add-test")}</summary>
    <div className="grid min-w-0 grid-cols-1 gap-2 py-2 [overflow-wrap:anywhere]">
      <p>{tr("postman-test-copy")}</p>
      <p>{tr("postman-test-recipient")}</p>
      <label className="grid min-w-0 gap-1">{tr("postman-test-xml", { limit: limitMB })}
        <Input type="file" accept=".xml,application/xml,text/xml" disabled={busy} ref={picker}
          onChange={event => { setFile(event.target.files?.[0]); setRecord(""); setReceipt(undefined); }} />
      </label>
      <label className="grid gap-1">{tr("postman-test-record")}
        <Input inputMode="numeric" disabled={busy} value={record} onChange={event => {
          setRecord(event.target.value); setFile(undefined); setReceipt(undefined);
          if (picker.current) picker.current.value = "";
        }} />
      </label>
      <Button className="justify-self-start" size="sm" onClick={add}
        disabled={busy || (!file && (!Number.isSafeInteger(Number(record)) || Number(record) <= 0))}>
        {tr(busy ? "postman-adding" : "postman-add-to-inbox")}
      </Button>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {receipt && <FeedbackAlert tone="success">
        {tr("postman-test-added")}
        <Advanced>{tr("postman-test-document", { id: receipt.provider_document_id, message: receipt.message_id })}</Advanced>
      </FeedbackAlert>}
      <p className="text-muted-foreground">{tr("postman-test-limit", { limit: 500 })}</p>
    </div>
  </details>;
}
