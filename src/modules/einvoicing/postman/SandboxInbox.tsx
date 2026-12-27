import { useRef, useState } from "react";
import { permitsTable } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Advanced } from "../Advanced";
import { accountTarget, canAddTestInvoice, type Channel } from "./model";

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
      if (file && file.size > 5_000_000) throw new Error("Choose a UBL file up to 5 MB.");
      const source = file ? { Xml: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer()) }
        : { IssuedRecord: Number(record) };
      if (!picker.current) return;
      const result = await invoke<Receipt>("einvoicing_sandbox_invoice", { account: accountTarget(channel), source });
      setReceipt(result); setRecord(""); setFile(undefined);
      if (picker.current) picker.current.value = "";
    } catch (cause) { setError(cause instanceof TypeError ? "Choose a UTF-8 XML file." : translateError(cause)); }
    finally { setBusy(false); }
  }

  return <details className="min-w-0 text-sm">
    <summary className="cursor-pointer font-medium">Add a test invoice</summary>
    <div className="grid min-w-0 grid-cols-1 gap-2 py-2 [overflow-wrap:anywhere]">
      <p>Only your sandbox inbox receives this copy. Nothing goes to the customer.</p>
      <p>Use your own Peppol ID as the recipient for a normal import. The sandbox skips billing checks.</p>
      <label className="grid min-w-0 gap-1">UBL invoice or credit note (XML, up to 5 MB)
        <Input type="file" accept=".xml,application/xml,text/xml" disabled={busy} ref={picker}
          onChange={event => { setFile(event.target.files?.[0]); setRecord(""); setReceipt(undefined); }} />
      </label>
      <label className="grid gap-1">Or use an issued record number
        <Input inputMode="numeric" disabled={busy} value={record} onChange={event => {
          setRecord(event.target.value); setFile(undefined); setReceipt(undefined);
          if (picker.current) picker.current.value = "";
        }} />
      </label>
      <Button className="justify-self-start" size="sm" onClick={add}
        disabled={busy || (!file && (!Number.isSafeInteger(Number(record)) || Number(record) <= 0))}>
        {busy ? "Adding…" : "Add to sandbox inbox"}
      </Button>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {receipt && <FeedbackAlert tone="success">
        Added. Go to Received and choose Receive now.
        <Advanced>Document {receipt.provider_document_id} · {receipt.message_id}</Advanced>
      </FeedbackAlert>}
      <p className="text-muted-foreground">Up to 500 test documents a day. The supplier’s electronic address identifies the sender.</p>
    </div>
  </details>;
}
