import { useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { formatLocalDateTime, formatTemporal } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Advanced } from "../Advanced";
import { accountTarget, ProviderCapability, type Channel } from "./model";

type Participant = {
  peppol_id: string; registered: boolean | null; receives_invoices: boolean | null;
  name: string | null; country: string | null; registered_on: string | null; checked_at: string;
  access_point: string | null; peppol_certificate: string | null; host: string | null;
};

type LookupReply = { result: Participant } | { error: unknown };

export function LookupResult(reply: LookupReply) {
  if ("error" in reply) return <p className="whitespace-pre-line text-muted-foreground"><bdi>{translateError(reply.error)}</bdi></p>;
  const { result } = reply;
  if (result.registered === false) return <p className="text-red-700 dark:text-red-300">{tr("postman-not-registered")}</p>;
  if (result.receives_invoices === false) return <p className="text-red-700 dark:text-red-300">{tr("postman-cannot-receive")}</p>;
  if (result.registered !== true || result.receives_invoices !== true) return <p className="text-muted-foreground">{tr("postman-lookup-unknown")}</p>;
  return <p className="text-green-800 dark:text-green-300"><bdi>{result.access_point
    ? tr("postman-can-receive-via", { name: result.access_point }) : tr("postman-can-receive")}</bdi></p>;
}

export function ParticipantLookup({ channel, record }: { channel?: Channel; record?: string }) {
  const [id, setId] = useState("");
  const [reply, setReply] = useState<LookupReply>();
  const result = reply && "result" in reply ? reply.result : undefined;
  const [busy, setBusy] = useState(false);
  if (!channel?.account?.may_lookup_participant || !channel.capabilities?.includes(ProviderCapability.ParticipantLookup)) return null;
  const target = record === undefined ? { ParticipantId: id.trim() } : { IssuedRecord: Number(record) };
  const valid = record === undefined ? !!id.trim() : Number.isSafeInteger(Number(record)) && Number(record) > 0;
  async function lookup(current: Channel) {
    setBusy(true); setReply(undefined);
    try { setReply({ result: await invoke<Participant>("einvoicing_lookup", { account: accountTarget(current), target }) }); }
    catch (error) { setReply({ error }); }
    finally { setBusy(false); }
  }
  return <div className="flex min-w-0 flex-wrap items-end gap-2 text-sm [overflow-wrap:anywhere]">
    {record === undefined && <label className="grid min-w-0 gap-1">
      {tr("postman-lookup-id")}
      <Input className="h-8" value={id} placeholder={tr("postman-lookup-example", { id: "0245:2020123456" })} disabled={busy} onChange={event => {
        setId(event.target.value); setReply(undefined);
      }} />
    </label>}
    <Button size="sm" variant="outline" disabled={!valid || busy} onClick={() => lookup(channel)}>
      {tr(busy ? "postman-looking-up" : record === undefined ? "postman-lookup" : "postman-lookup-recipient")}
    </Button>
    {reply && <div role="status" className="min-w-0 basis-full">
      <LookupResult {...reply} />
      {result && <Advanced>
        <p><bdi>{[result.name, result.country, result.peppol_id].filter(Boolean).join(" · ")}</bdi></p>
        {result.registered_on && <p>{tr("postman-registered-on", { date: formatTemporal(result.registered_on) })}</p>}
        <span>{tr("postman-checked", { date: formatLocalDateTime(result.checked_at) })}</span>
        <span>{tr("postman-directory")}</span>
        {result.peppol_certificate && <span>{tr("postman-certificate", { name: result.peppol_certificate })}</span>}
        {result.host && <span>{tr("postman-host", { name: result.host })}</span>}
      </Advanced>}
    </div>}
  </div>;
}
