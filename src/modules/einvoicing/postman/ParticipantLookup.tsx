import { useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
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

function answer(value: boolean | null) {
  return tr(value == null ? "postman-lookup-unknown" : value ? "common-yes" : "common-no");
}

export function ParticipantLookup({ channel, record }: { channel?: Channel; record?: string }) {
  const [id, setId] = useState("");
  const [result, setResult] = useState<Participant>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!channel?.capabilities?.includes(ProviderCapability.ParticipantLookup)) return null;
  const target = record === undefined ? { ParticipantId: id.trim() } : { IssuedRecord: Number(record) };
  const valid = record === undefined ? !!id.trim() : Number.isSafeInteger(Number(record)) && Number(record) > 0;
  async function lookup(current: Channel) {
    setBusy(true); setResult(undefined); setError("");
    try { setResult(await invoke<Participant>("einvoicing_lookup", { account: accountTarget(current), target })); }
    catch (cause) { setError(translateError(cause)); }
    finally { setBusy(false); }
  }
  return <div className="flex min-w-0 flex-wrap items-end gap-2 text-sm [overflow-wrap:anywhere]">
    {record === undefined && <label className="grid min-w-0 gap-1">
      {tr("postman-lookup-id")}
      <Input value={id} placeholder={tr("postman-lookup-example", { id: "0245:2020123456" })} disabled={busy} onChange={event => {
        setId(event.target.value); setResult(undefined); setError("");
      }} />
    </label>}
    <Button variant="outline" disabled={!valid || busy} onClick={() => lookup(channel)}>
      {tr(busy ? "postman-looking-up" : record === undefined ? "postman-lookup" : "postman-lookup-recipient")}
    </Button>
    {error && <ErrorAlert className="basis-full">{error}</ErrorAlert>}
    {result && <FeedbackAlert className="min-w-0 basis-full" tone={result.receives_invoices && result.registered ? "success" : "warning"}>
      <p><bdi>{[result.name, result.country, result.peppol_id].filter(Boolean).join(" · ")}</bdi></p>
      <p>{tr("postman-registered", { answer: answer(result.registered) })}</p>
      <p>{tr("postman-receives", { answer: answer(result.receives_invoices) })}</p>
      {result.access_point && <p><bdi>{tr("postman-access-point", { name: result.access_point })}</bdi></p>}
      {result.registered_on && <p>{tr("postman-registered-on", { date: formatTemporal(result.registered_on) })}</p>}
      <Advanced>
        <span>{tr("postman-checked", { date: formatLocalDateTime(result.checked_at) })}</span>
        <span>{tr("postman-directory")}</span>
        {result.peppol_certificate && <span>{tr("postman-certificate", { name: result.peppol_certificate })}</span>}
        {result.host && <span>{tr("postman-host", { name: result.host })}</span>}
      </Advanced>
    </FeedbackAlert>}
  </div>;
}
