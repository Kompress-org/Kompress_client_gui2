import { useId, useSyncExternalStore } from "react";
import { translate as tr } from "@/i18n";
import { formatLocalDateTime, formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import type { ReceivedDocument } from "../api";
import { ProviderApproval } from "../postman/model";
import { ProblemNotice } from "../postman/ProblemNotice";
import { Work } from "./exchange";
import { decisionOf, isApproved, isRejected } from "../received/state";
import {
  answerText, decisionText, Delivery, Finding, HistoryRead, isDecidedHere, isGone, isMessage, notices, openEntry, reasons, resultText, sideOf, Status, summaryText, View, wentOut, wordsOf,
  type Answers, type Decision,
} from "./model";
import { Undelivered } from "./Undelivered";
import type { AnswersOf } from "./useAnswers";
import type { InvoiceFacts } from "./useInvoiceFacts";

function DatedText({ text, date, value }: { text: string; date: string; value: string }) {
  const offset = text.indexOf(date);
  if (offset < 0) return <>{text}</>;
  return <>{text.slice(0, offset)}<time className="whitespace-nowrap" dateTime={value}>{date}</time>{text.slice(offset + date.length)}</>;
}

/** `here` marks a decision that iPoštár does not know. */
export function Approval({ decision, here = false, omitNote }: { decision: Decision; here?: boolean; omitNote?: boolean }) {
  if (decision.approval === ProviderApproval.Unspecified) return null;
  const date = decision.decided_at && formatLocalDateTime(decision.decided_at, "minute");
  return <div className="grid gap-1">
    <p>{decisionText(decision.approval, here)}</p>
    {decision.decided_by && <p><bdi>{tr("postman-decided-by", { name: decision.decided_by })}</bdi></p>}
    {date && <p><DatedText text={tr("postman-decided-at", { date })} date={date} value={decision.decided_at} /></p>}
    {!omitNote && decision.note && <p className="whitespace-pre-wrap"><bdi>{decision.note}</bdi></p>}
  </div>;
}

function sameDecision(a: Decision, b: Decision) {
  return a.approval === b.approval && a.decided_by === b.decided_by && a.decided_at === b.decided_at && a.note === b.note;
}

/** The messages and decisions so far. The `present` decision stands on the page itself. */
export function History({ view, present }: { view: Answers; present?: Decision | null }) {
  const history = view.history.filter(({ decision_only, saved_decision }) => !(decision_only && saved_decision && present && sameDecision(saved_decision, present)));
  const notice = view.problem ? "postman-saved-answers"
    : view.history_read === HistoryRead.TemporaryFailure && view.state !== View.Unauthorized ? "postman-history-temporary" : isGone(view) ? "" : notices[view.state];
  return <div className="grid min-w-0 gap-2">
    {view.problem && <ProblemNotice problem={view.problem} />}
    {view.history_read === HistoryRead.Incomplete && <p className="text-muted-foreground">{tr("postman-history-incomplete")}</p>}
    {view.history_read === HistoryRead.Forbidden && <p>{tr("postman-history-forbidden")}</p>}
    {view.history_read === HistoryRead.NotOffered && <p>{tr("postman-history-not-offered")}</p>}
    {notice && <p role="status">{tr(notice)}</p>}
    {history.length > 0 && <ol className="divide-y border-y">
      {history.map((entry, index) => !isMessage(entry) && entry.saved_decision ? <li className="py-2" key={index}><Approval decision={entry.saved_decision} here={isDecidedHere(entry)} /></li> : <li className="grid gap-1 py-2" key={index}>
        <div className="flex flex-wrap justify-between gap-x-3">
          <strong>{answerText(entry.answer)}</strong>
          <time className="whitespace-nowrap text-muted-foreground" dateTime={entry.created_at}>{formatLocalDateTime(entry.created_at, "minute")}</time>
        </div>
        <p>{resultText(entry, view.summary.environment)}</p>
        {entry.from_postman && <p className="text-muted-foreground">{tr("postman-answer-listed")}</p>}
        {entry.answer.reason_code && <p>{tr(reasons[entry.answer.reason_code])}</p>}
        {entry.answer.reason && <p className="whitespace-pre-wrap"><bdi>{entry.answer.reason}</bdi></p>}
        {entry.saved_decision && !sameDecision(entry.saved_decision, view.decision) && <Approval decision={entry.saved_decision} here={isDecidedHere(entry)} omitNote={entry.saved_decision.note === entry.answer.reason} />}
        {entry.resolution && <p><bdi><DatedText value={entry.resolution.recorded_at}
          date={formatLocalDateTime(entry.resolution.recorded_at, "minute")}
          text={tr(entry.resolution.finding === Finding.Sent ? "postman-found-sent" : "postman-found-not-sent", {
            name: entry.resolution.recorded_by, date: formatLocalDateTime(entry.resolution.recorded_at, "minute"),
          })} /></bdi></p>}
      </li>)}
    </ol>}
  </div>;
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

const decidedBy = ({ decided_by, decided_at }: Pick<Decision, "decided_by" | "decided_at">) =>
  [decided_by, decided_at && formatLocalDateTime(decided_at, "minute")].filter(Boolean).join(" · ");
/** The present decision in one line, with who made it and when. */
export function decisionLine(item: ReceivedDocument) {
  const decision = item.checklist?.decision;
  if (!decision || decision.approval !== ProviderApproval.Approved && decision.approval !== ProviderApproval.Rejected) return "";
  return [tr(isRejected(item) ? "answer-decision-rejected" : "answer-decision-approved", wordsOf(item)), decidedBy(decision)].filter(Boolean).join(" ");
}

/** What is decided already, also by a colleague while the dialog is open. `approval` is what the dialog would save, so another one stands out. */
export function PresentDecision({ item, approval }: { item: ReceivedDocument; approval: ProviderApproval }) {
  const line = decisionLine(item), note = item.checklist?.decision?.note;
  if (!line) return null;
  const words = <><p className="font-medium"><bdi>{line}</bdi></p>{note && <p className="whitespace-pre-wrap"><bdi>{note}</bdi></p>}</>;
  return decisionOf(item) === approval ? <div className="grid gap-1">{words}</div> : <FeedbackAlert tone="warning" descriptionClassName="grid gap-1">{words}</FeedbackAlert>;
}

/**
 * The messages to the supplier so far. Without one there is nothing to tell, unless the sender requires an answer or an older decision
 * stands beside the present one. It opens by itself only when the supplier does not know what the person wanted to tell.
 */
export function AnswersSection({ item, answers, facts, mayAnswer, record }: {
  item: ReceivedDocument; answers: AnswersOf; facts: Pick<InvoiceFacts, "account" | "details">; mayAnswer: boolean; record: (finding: Finding) => void;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const heading = useId();
  const { view, work, error, read } = answers;
  const summary = view?.summary ?? item.answer_summary;
  if (!summary) return null;
  const messages = view?.history.filter(isMessage) ?? [];
  const latest = summary.latest && isMessage(summary.latest) ? summary.latest : messages.at(-1) ?? null;
  const answerBy = !latest && facts.details?.asksResponse ? summary.answer_by : "";
  const decisions = view?.history.filter(entry => !isMessage(entry) && entry.saved_decision) ?? [];
  if (!latest && !answerBy && decisions.length < 2) return null;
  const unknown = latest?.delivery === Delivery.Unknown && !latest.from_postman;
  // Nobody has to hear about a decision that does not count any more.
  const outdated = isRejected(item) ? latest?.answer.status === Status.Accepted : isApproved(item) && latest?.answer.status === Status.Rejected;
  const undelivered = latest && !unknown && !outdated && !latest.from_postman && !latest.resolution && !wentOut(latest) ? latest : undefined;
  const side = sideOf(item);
  return <details key={String(unknown || !!undelivered)} open={unknown || !!undelivered} className="group min-w-0 rounded-lg border text-sm [overflow-wrap:anywhere]">
    <summary className="cursor-pointer px-4 py-2.5">
      <span id={heading} className="font-medium">{tr(latest || answerBy ? "answer-section" : "answer-earlier", { side })}</span>
      <span className="text-muted-foreground">{latest ? ` · ${undelivered ? answerText(latest.answer) : summaryText(latest, summary.environment)}`
        : answerBy && <> · <DatedText value={answerBy} date={formatTemporal(answerBy)} text={tr("answer-asked-by", { side, date: formatTemporal(answerBy) })} /></>}</span>
    </summary>
    <div role="region" aria-labelledby={heading} className="grid min-w-0 gap-3 border-t px-4 py-3">
      {undelivered && <Undelivered item={item} entry={undelivered} facts={facts} />}
      {view && <History view={view} present={item.checklist?.decision} />}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {work && <LoadingStatus label={tr(work === Work.Sending ? "postman-contacting" : "answer-checking")} />}
      <fieldset disabled={!!work} className="grid min-w-0 gap-3 empty:hidden">
        {view && mayAnswer && <FindingPanel view={view} record={record} />}
      </fieldset>
      <RefreshButton className="justify-self-start" disabled={!!work} onRefresh={read} />
    </div>
  </details>;
}
