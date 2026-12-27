import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronRight } from "lucide-react";
import { translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { RecordWarnings } from "@/shared/record-warnings/RecordWarnings";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { Textarea } from "@/shared/ui/textarea";
import { amountOf } from "@/shared/utils/money";
import type { ReceivedDocument } from "../api";
import { ProviderApproval, ProviderEnvironment } from "../postman/model";
import {
  actions, answerText, choices, combined, Finding, HistoryRead, needsReason, notices, ready, Reason, reasons,
  rejected, resultText, Status, summaryText, View, type Answer, type Answers, type Decision,
} from "./model";

function Approval({ decision }: { decision: Decision }) {
  if (decision.approval === ProviderApproval.Unspecified) return null;
  return <div className="grid gap-1">
    <p>{decision.approval === ProviderApproval.Pending ? "Awaiting a decision at iPoštár"
      : decision.approval === ProviderApproval.Approved ? "Approved at iPoštár" : "Rejected at iPoštár"}
      {decision.decided_by && <> by <bdi>{decision.decided_by}</bdi></>}
      {decision.decided_at && <> · {formatLocalDateTime(decision.decided_at, "minute")}</>}</p>
    {decision.note && <p className="whitespace-pre-wrap"><bdi>{decision.note}</bdi></p>}
  </div>;
}

function sameDecision(a: Decision, b: Decision) {
  return a.approval === b.approval && a.decided_by === b.decided_by && a.decided_at === b.decided_at && a.note === b.note;
}

export function History({ view }: { view: Answers }) {
  return <div className="grid min-w-0 gap-2">
    <Approval decision={view.decision} />
    {view.history_read === HistoryRead.Incomplete && <p>iPoštár's history could not be read</p>}
    {view.history_read === HistoryRead.Forbidden && <p>This key does not have permission to read iPoštár’s history.</p>}
    {view.history_read === HistoryRead.NotOffered && <p>iPoštár does not offer a history for this invoice. Showing saved answers.</p>}
    {view.history_read === HistoryRead.TemporaryFailure && view.state !== View.Unauthorized
      ? <p role="status">iPoštár could not be checked. Please wait and try again.</p>
      : notices[view.state] && <p role="status">{notices[view.state]}</p>}
    {view.history.length > 0 && <ol className="divide-y border-y">
      {view.history.map((entry, index) => <li className="grid gap-1 py-2" key={index}>
        <div className="flex flex-wrap justify-between gap-x-3">
          <strong>{answerText(entry.answer)}</strong>
          <time className="text-muted-foreground" dateTime={entry.created_at}>{formatLocalDateTime(entry.created_at, "minute")}</time>
        </div>
        <p>{resultText(entry, view.summary.environment)}</p>
        {entry.retry_after_seconds != null && <p>Wait {entry.retry_after_seconds} seconds before trying again.</p>}
        {entry.answer.reason_code && <p>{reasons[entry.answer.reason_code]}</p>}
        {entry.answer.reason && <p className="whitespace-pre-wrap"><bdi>{entry.answer.reason}</bdi></p>}
        {entry.saved_decision && !sameDecision(entry.saved_decision, view.decision) && <Approval decision={entry.saved_decision} />}
        {entry.resolution && <p>Checked on iPoštár’s website by <bdi>{entry.resolution.recorded_by}</bdi> · {formatLocalDateTime(entry.resolution.recorded_at, "minute")}
          {" · "}{entry.resolution.finding === Finding.Sent ? "It was sent" : "It was not sent"}</p>}
      </li>)}
    </ol>}
    {rejected(view) && <p>Please also contact the supplier directly.</p>}
  </div>;
}

const descriptions: Record<Status, string> = {
  [Status.Received]: "We received this invoice for processing.",
  [Status.InProcess]: "We are processing this invoice.",
  [Status.Disputed]: "We need an answer from the supplier before we can continue.",
  [Status.Conditional]: "We accept this invoice on the stated conditions.",
  [Status.Rejected]: "We reject this invoice and will not process it further.",
  [Status.Accepted]: "We approve this invoice for payment when due.",
  [Status.Paid]: "We have initiated full payment.",
};

export function Confirmation({ view, status, cancel, send }: {
  view: Answers; status: Status; cancel: () => void; send: (answer: Answer) => void;
}) {
  const [code, setCode] = useState<Reason | null>(null);
  const [text, setText] = useState("");
  const both = combined(view.decision.approval, status);
  const test = view.summary.environment === ProviderEnvironment.Sandbox;
  const partial = code === Reason.PartialPayment;
  const implicitOther = !needsReason(status) && !code && !!text.trim();
  const answer = { status, reason_code: implicitOther ? Reason.Other : code, reason: text.trim() };
  return <section className="grid gap-3">
    <h3 className="font-semibold">{test ? "Test answer" : "Answer to the supplier"}</h3>
    <p>{partial ? "We have initiated a partial payment. More will follow." : descriptions[status]}</p>
    {!(both && status === Status.Accepted) && <>
      <label className="grid gap-1">{needsReason(status) ? "Reason" : "Reason (optional)"}
        <select className="min-w-0 rounded-md border bg-background p-2" value={code ?? ""}
          onChange={event => setCode(Object.values(Reason).find(value => String(value) === event.target.value) ?? null)}>
          <option value="">{needsReason(status) ? "Choose a reason" : implicitOther ? "Other (from message)" : "No reason"}</option>
          {Object.values(Reason).filter(value => value !== Reason.PartialPayment || status === Status.Paid)
            .map(value => <option key={value} value={value}>{reasons[value]}</option>)}
        </select>
      </label>
      <label className="grid gap-1">{partial ? "Describe the partial payment" : "Message to the supplier (optional)"}
        <Textarea value={text} onChange={event => setText(event.target.value)} />
      </label>
    </>}
    {both && <p>This also {status === Status.Accepted ? "approves" : "rejects"} the invoice at iPoštár.</p>}
    {status === Status.Paid && <p>This does not make a payment.</p>}
    <p>{test ? "Test only. Nothing goes to the supplier." : "Once sent, this answer cannot be taken back."}</p>
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="outline" onClick={cancel}>Cancel</Button>
      <Button disabled={!ready(answer)} onClick={() => send(answer)}>{test ? "Send test answer" : "Send answer"}</Button>
    </div>
  </section>;
}

type Operation = { answer: Answer } | { finding: Finding };
export function AnswerDialog({ profile, item, mayAnswer, update }: {
  profile: string; item: ReceivedDocument; mayAnswer: boolean; update: (view: Answers) => void;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<Answers>();
  const [choice, setChoice] = useState<Status>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  const pending = useRef(false);
  useEffect(() => () => { sequence.current++; }, []);
  const target = { profile_name: profile, channel: item.channel, id: item.id };

  async function load(operation?: Operation) {
    if (pending.current) return;
    const request = ++sequence.current;
    pending.current = true;
    setBusy(true);
    setError("");
    setChoice(undefined);
    const read = () => invoke<Answers>("einvoicing_get_answers", { target });
    try {
      let result: Answers;
      if (operation && view) {
        try {
          const command = "answer" in operation ? "einvoicing_send_answer" : "einvoicing_resolve_answer";
          result = await invoke<Answers>(command, { target, revision: view.revision, ...operation });
        } catch (cause) {
          if (sequence.current !== request) return;
          setError(translateError(cause));
          // Never replay a write, even if the desktop lost the server's reply.
          result = await read();
        }
      } else result = await read();
      if (sequence.current !== request) return;
      setView(result);
      update(result);
    } catch (cause) {
      if (sequence.current === request) {
        setError(translateError(cause));
        setView(previous => previous && { ...previous, allowed: [], can_resolve: false });
      }
    } finally {
      if (sequence.current === request) { pending.current = false; setBusy(false); }
    }
  }

  const warnings = item.warnings.filter(warning => !warning.kind?.RejectedDocument);
  const { main, more } = choices(view?.allowed ?? []);
  function button(status: Status) {
    return <Button key={status} variant={status === Status.Accepted ? "default" : "outline"}
      size="sm" onClick={() => setChoice(status)}>{actions[status]}</Button>;
  }
  return <Dialog open={open} onOpenChange={visible => {
    if (busy) return;
    setOpen(visible);
    if (visible) void load();
  }}>
    <DialogTrigger asChild>
      <Button size="sm" variant="link" className="h-auto min-w-0 justify-start whitespace-normal px-0 text-left font-normal text-foreground">
        <span>{item.answer_summary && summaryText(item.answer_summary, item.provider_approval) || "Answers"}</span><ChevronRight />
      </Button>
    </DialogTrigger>
    <DialogContent className="min-w-0 text-sm [overflow-wrap:anywhere] sm:max-w-xl" showCloseButton={!busy}>
      <DialogHeader>
        <DialogTitle>Invoice <bdi>{item.document_id || "Number unavailable"}</bdi> · <bdi>{item.supplier_name || "Supplier unavailable"}</bdi></DialogTitle>
        <DialogDescription>{item.total && <>{amountOf(item.total)} {item.total.currency} · </>}<bdi>{item.channel}</bdi>
          {view?.summary.environment === ProviderEnvironment.Sandbox && " · Test only"}</DialogDescription>
      </DialogHeader>
      {warnings.length > 0 && <RecordWarnings profile={profile} warnings={warnings} />}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {busy && <p role="status">Contacting the postman…</p>}
      {view && <History view={view} />}
      <fieldset disabled={busy} className="grid min-w-0 gap-3">
        {view && mayAnswer && view.can_resolve && <div className="grid gap-2">
          <p>Check this answer on iPoštár’s website. Record what you found without sending it again.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => load({ finding: Finding.Sent })}>It was sent</Button>
            <Button variant="outline" onClick={() => load({ finding: Finding.NotSent })}>It was not sent</Button>
          </div>
        </div>}
        {view && mayAnswer && (choice
          ? <Confirmation view={view} status={choice} cancel={() => setChoice(undefined)} send={answer => load({ answer })} />
          : <div className="flex flex-wrap gap-2">
              {main.map(button)}
              {more.length > 0 && <details className="self-center">
                <summary className="cursor-pointer">More answers</summary>
                <div className="mt-2 flex flex-wrap gap-2">{more.map(button)}</div>
              </details>}
            </div>)}
        {!choice && <Button variant="ghost" size="sm" className="justify-self-end" onClick={() => load()}>Refresh answers</Button>}
      </fieldset>
    </DialogContent>
  </Dialog>;
}
