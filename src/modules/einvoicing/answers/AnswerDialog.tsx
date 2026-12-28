import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronRight } from "lucide-react";
import { translate as tr, translateRefusal } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { RecordWarnings } from "@/shared/record-warnings/RecordWarnings";
import { formatLocalDateTime, formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Textarea } from "@/shared/ui/textarea";
import { amountOf } from "@/shared/utils/money";
import type { ReceivedDocument } from "../api";
import { approvalLabels, ProviderApproval, ProviderEnvironment } from "../postman/model";
import { ProblemNotice } from "../postman/ProblemNotice";
import {
  actions, answerText, choices, combined, Delivery, Finding, HistoryRead, matchesDecision, needsReason, notices, openEntry, ready, Reason, reasons,
  rejected, resultText, Status, stoppedBefore, submission, summaryText, View, type Submission, type Answers, type Decision,
} from "./model";

function DatedText({ text, date, value }: { text: string; date: string; value: string }) {
  const offset = text.indexOf(date);
  if (offset < 0) return <>{text}</>;
  return <>{text.slice(0, offset)}<time className="whitespace-nowrap" dateTime={value}>{date}</time>{text.slice(offset + date.length)}</>;
}

function Approval({ decision, omitNote }: { decision: Decision; omitNote?: boolean }) {
  if (decision.approval === ProviderApproval.Unspecified) return null;
  const date = decision.decided_at && formatLocalDateTime(decision.decided_at, "minute");
  return <div className="grid gap-1">
    <p>{tr(approvalLabels[decision.approval])}</p>
    {decision.decided_by && <p><bdi>{tr("postman-decided-by", { name: decision.decided_by })}</bdi></p>}
    {date && <p><DatedText text={tr("postman-decided-at", { date })} date={date} value={decision.decided_at} /></p>}
    {!omitNote && decision.note && <p className="whitespace-pre-wrap"><bdi>{decision.note}</bdi></p>}
  </div>;
}

function sameDecision(a: Decision, b: Decision) {
  return a.approval === b.approval && a.decided_by === b.decided_by && a.decided_at === b.decided_at && a.note === b.note;
}

export function History({ view }: { view: Answers }) {
  const decided = view.state === View.DecisionNotSaved || view.state === View.DecisionUncertain;
  const notice = view.problem && !decided ? "postman-saved-answers"
    : view.history_read === HistoryRead.TemporaryFailure && view.state !== View.Unauthorized && !decided
      ? "postman-history-temporary" : notices[view.state];
  return <div className="grid min-w-0 gap-2">
    {decided && <p role="status">{tr(notice)}</p>}
    {view.problem && <ProblemNotice problem={view.problem} />}
    <Approval decision={view.decision} omitNote={view.history.some(entry =>
      matchesDecision(view.decision.approval, entry.answer.status) && entry.answer.reason === view.decision.note)} />
    {view.history_read === HistoryRead.Incomplete && <p className="text-muted-foreground">{tr("postman-history-incomplete")}</p>}
    {view.history_read === HistoryRead.Forbidden && <p>{tr("postman-history-forbidden")}</p>}
    {view.history_read === HistoryRead.NotOffered && <p>{tr("postman-history-not-offered")}</p>}
    {!decided && notice && <p role="status">{tr(notice)}</p>}
    {view.history.length > 0 && <ol className="divide-y border-y">
      {view.history.map((entry, index) => <li className="grid gap-1 py-2" key={index}>
        <div className="flex flex-wrap justify-between gap-x-3">
          <strong>{answerText(entry.answer)}</strong>
          <time className="whitespace-nowrap text-muted-foreground" dateTime={entry.created_at}>{formatLocalDateTime(entry.created_at, "minute")}</time>
        </div>
        <p>{resultText(entry, view.summary.environment)}</p>
        {entry.from_postman && <p className="text-muted-foreground">{tr("postman-answer-listed")}</p>}
        {entry.answer.reason_code && <p>{tr(reasons[entry.answer.reason_code])}</p>}
        {entry.answer.reason && <p className="whitespace-pre-wrap"><bdi>{entry.answer.reason}</bdi></p>}
        {entry.saved_decision && !sameDecision(entry.saved_decision, view.decision) && <Approval decision={entry.saved_decision} omitNote={entry.saved_decision.note === entry.answer.reason} />}
        {entry.resolution && <p><bdi><DatedText value={entry.resolution.recorded_at}
          date={formatLocalDateTime(entry.resolution.recorded_at, "minute")}
          text={tr(entry.resolution.finding === Finding.Sent ? "postman-found-sent" : "postman-found-not-sent", {
            name: entry.resolution.recorded_by, date: formatLocalDateTime(entry.resolution.recorded_at, "minute"),
          })} /></bdi></p>}
      </li>)}
    </ol>}
    {rejected(view) && <p>{tr("postman-contact-directly")}</p>}
  </div>;
}

const descriptions: Record<Status, string> = {
  [Status.Received]: "postman-preview-received",
  [Status.InProcess]: "postman-preview-process",
  [Status.Disputed]: "postman-preview-disputed",
  [Status.Conditional]: "postman-preview-conditional",
  [Status.Rejected]: "postman-preview-rejected",
  [Status.Accepted]: "postman-preview-accepted",
  [Status.Paid]: "postman-preview-paid",
};

export function Confirmation({ view, status, cancel, send }: {
  view: Answers; status: Status; cancel: () => void; send: (request: Submission) => void;
}) {
  const [code, setCode] = useState<Reason | null>(null);
  const [text, setText] = useState("");
  const [notify, setNotify] = useState(false);
  const [note, setNote] = useState("");
  const approval = combined(view.decision.approval, status);
  const canNotify = view.allowed.includes(status);
  const request = submission(view.decision.approval, status, canNotify && notify, note, code, text);
  const { answer, notifySupplier } = request;
  const test = notifySupplier && view.summary.environment === ProviderEnvironment.Sandbox;
  const partial = code === Reason.PartialPayment;
  const implicitOther = !code && !!text.trim();
  const action = tr(partial ? "postman-answer-partial" : actions[status]);
  return <section className="grid min-w-0 grid-cols-1 gap-3">
    <h3 className="font-semibold">{tr(test ? "postman-test-answer" : "postman-confirm-answer", { action })}</h3>
    {approval && <>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={notify && canNotify} disabled={!canNotify}
          onChange={event => setNotify(event.target.checked)} />
        {tr("postman-tell-supplier")}
      </label>
      {!canNotify && <p>{tr("postman-decision-only")}</p>}
      {(!notifySupplier || status === Status.Accepted) && <label className="grid gap-1">
        {tr("postman-approval-note")}
        <Textarea value={note} onChange={event => setNote(event.target.value)} />
      </label>}
    </>}
    {notifySupplier && <p>{tr(partial ? "postman-preview-partial" : descriptions[status])}</p>}
    {notifySupplier && !(approval && status === Status.Accepted) && <>
      {needsReason(status) && <p>{tr("postman-reason-or-text")}</p>}
      <label className="grid gap-1">{tr(needsReason(status) ? "postman-answer-reason" : "postman-optional-reason")}
        <select className="min-w-0 rounded-md border bg-background p-2" value={code ?? ""}
          onChange={event => setCode(Object.values(Reason).find(value => String(value) === event.target.value) ?? null)}>
          <option value="">{tr(implicitOther ? "postman-implicit-other" : needsReason(status) ? "postman-choose-reason" : "postman-no-reason")}</option>
          {Object.values(Reason).filter(value => value !== Reason.PartialPayment || status === Status.Paid)
            .map(value => <option key={value} value={value}>{tr(reasons[value])}</option>)}
        </select>
      </label>
      <label className="grid gap-1">{tr(partial ? "postman-describe-partial" : "postman-optional-message")}
        <Textarea value={text} onChange={event => setText(event.target.value)} />
      </label>
    </>}
    {approval && notifySupplier && <p>{tr(status === Status.Accepted ? "postman-also-approve" : "postman-also-reject")}</p>}
    {status === Status.Paid && <p>{tr("postman-no-payment")}</p>}
    <p>{tr(!notifySupplier ? "postman-private-decision" : test ? "postman-test-warning" : "postman-irreversible")}</p>
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="outline" onClick={cancel}>{tr("common-cancel")}</Button>
      <Button className="h-auto max-w-full whitespace-normal" disabled={notifySupplier ? !canNotify || !ready(answer) : !view.can_decide} onClick={() => send(request)}>
        {tr(!notifySupplier ? "postman-save-decision" : test ? "postman-send-test-answer" : "postman-send-answer", { action })}
      </Button>
    </div>
  </section>;
}

/** The answer so far. It opens the dialog with the history and the answers allowed next. */
export function AnswerButton({ item, onOpen }: { item: ReceivedDocument; onOpen: () => void }) {
  const summary = item.answer_summary;
  const label = summary && summaryText(summary, item.provider_approval) || tr("postman-answers");
  const date = summary?.answer_by && formatTemporal(summary.answer_by);
  return <Button size="sm" variant="link" onClick={onOpen}
    className="h-auto min-w-0 max-w-full justify-start whitespace-normal px-0 text-left font-normal text-foreground">
    <span>{summary && date ? <DatedText text={label} date={date} value={summary.answer_by} /> : label}</span><ChevronRight />
  </Button>;
}

export function FindingPanel({ view, record }: { view: Answers; record: (finding: Finding) => void }) {
  const entry = openEntry(view);
  if (!entry) return null;
  return <div className="grid gap-2">
    <p>{tr(entry.delivery === Delivery.Queued ? "postman-confirm-queued" : "postman-confirm-finding", {
      answer: answerText(entry.answer), date: formatLocalDateTime(entry.created_at, "minute"),
    })}</p>
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => record(Finding.Sent)}>{tr("postman-was-sent")}</Button>
      <Button variant="outline" onClick={() => record(Finding.NotSent)}>{tr("postman-was-not-sent")}</Button>
    </div>
  </div>;
}

type Operation = Submission | { finding: Finding };
/** `first` is the answer the person already chose in the list. It still has to be confirmed here. */
export function AnswerDialog({ profile, item, mayAnswer, first, update, onClose }: {
  profile: string; item: ReceivedDocument; mayAnswer: boolean; first?: Status;
  update: (view: Answers) => void; onClose: () => void;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const [view, setView] = useState<Answers>();
  const [choice, setChoice] = useState<Status>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState("");
  const sequence = useRef(0);
  const pending = useRef(false);
  useEffect(() => {
    void load(undefined, first);
    return () => { sequence.current++; pending.current = false; };
  }, []);
  const target = { profile_name: profile, channel: item.channel, id: item.id };

  async function load(operation?: Operation, chosen?: Status) {
    if (pending.current) return;
    const request = ++sequence.current;
    pending.current = true;
    setBusy(true);
    setOutcome("");
    setError("");
    setChoice(undefined);
    const read = () => invoke<Answers>("einvoicing_get_answers", { target });
    try {
      let result: Answers;
      if (operation && view) {
        try {
          const command = "answer" in operation ? "einvoicing_send_answer" : "einvoicing_resolve_answer";
          result = await invoke<Answers>(command, { target, revision: view.revision, ...operation });
          if (sequence.current === request && "answer" in operation) {
            if (stoppedBefore(result)) setOutcome(operation.notifySupplier ? "postman-answer-not-sent" : "postman-decision-not-saved");
            else if (!operation.notifySupplier && (result.state === View.Current || result.state === View.LimitedHistory)) {
              setOutcome("postman-saved-private");
            }
          }
        } catch (cause) {
          if (sequence.current !== request) return;
          setError(translateRefusal(cause));
          // Never replay a write, even if the desktop lost the server's reply.
          result = await read();
        }
      } else result = await read();
      if (sequence.current !== request) return;
      setView(result);
      if (chosen && choices(result.allowed, result.can_decide).main.includes(chosen)) setChoice(chosen);
      update(result);
    } catch (cause) {
      if (sequence.current === request) {
        setError(translateRefusal(cause));
        setView(previous => previous && { ...previous, allowed: [], can_resolve: false, can_decide: false });
      }
    } finally {
      if (sequence.current === request) { pending.current = false; setBusy(false); }
    }
  }

  const warnings = item.warnings.filter(warning => !warning.kind?.RejectedDocument);
  const { main, more } = choices(view?.allowed ?? [], view?.can_decide);
  function button(status: Status) {
    return <Button key={status} variant={status === Status.Accepted ? "default" : "outline"}
      size="sm" onClick={() => setChoice(status)}>{tr(actions[status])}</Button>;
  }
  return <Dialog open onOpenChange={visible => { if (!visible && !busy) onClose(); }}>
    <DialogContent className="min-w-0 grid-cols-1 text-sm [overflow-wrap:anywhere] sm:max-w-xl" showCloseButton={!busy}>
      <DialogHeader>
        <DialogTitle><bdi>{tr("postman-invoice-caption", {
          number: item.document_id || tr("postman-no-number"), supplier: item.supplier_name || tr("postman-no-supplier"),
        })}</bdi></DialogTitle>
        <DialogDescription><bdi>{[
          item.total && tr("postman-money", { amount: amountOf(item.total), currency: item.total.currency }),
          item.channel, view?.summary.environment === ProviderEnvironment.Sandbox && tr("postman-test-only"),
        ].filter(Boolean).join(" · ")}</bdi></DialogDescription>
      </DialogHeader>
      {item.ibans.map(iban => <p key={iban} className="font-medium"><bdi>{tr("received-iban", { iban })}</bdi></p>)}
      {warnings.length > 0 && <RecordWarnings profile={profile} warnings={warnings} />}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {busy && <p role="status">{tr("postman-contacting")}</p>}
      {outcome && !choice && <p role="status">{tr(outcome)}</p>}
      {view && <History view={view} />}
      <fieldset disabled={busy} className="grid min-w-0 gap-3">
        {view && mayAnswer && <FindingPanel view={view} record={finding => load({ finding })} />}
        {view && mayAnswer && (choice
          ? <Confirmation view={view} status={choice} cancel={() => setChoice(undefined)} send={request => load(request)} />
          : <div className="flex flex-wrap gap-2">
              {main.map(button)}
              {more.length > 0 && <details className="self-center">
                <summary className="cursor-pointer">{tr("postman-more-answers")}</summary>
                <div className="mt-2 flex flex-wrap gap-2">{more.map(button)}</div>
              </details>}
            </div>)}
        {!choice && <RefreshButton className="justify-self-end" disabled={busy} onRefresh={() => load()} />}
      </fieldset>
    </DialogContent>
  </Dialog>;
}
