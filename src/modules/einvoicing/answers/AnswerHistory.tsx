import { useId, useSyncExternalStore } from "react";
import { translate as tr } from "@/i18n";
import { formatLocalDateTime, formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import type { ReceivedDocument } from "../api";
import { ProviderApproval } from "../postman/model";
import { ProblemNotice } from "../postman/ProblemNotice";
import { Work } from "./exchange";
import {
  answerText, decisionText, Delivery, Finding, HistoryRead, isDecidedHere, isGone, isMessage, isPostmanDecision, matchesDecision, notices, openEntry, reasons, rejected,
  resultText, sideOf, summaryText, View,
  type Answers, type Decision,
} from "./model";
import { approvalOf } from "./offers";
import type { AnswersOf } from "./useAnswers";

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

/** Whether iPoštár does not know the present decision. */
function decidedHere({ decision, history }: Answers) {
  return history.some(entry => entry.saved_decision && isDecidedHere(entry) && sameDecision(entry.saved_decision, decision));
}

export function History({ view }: { view: Answers }) {
  const decided = view.state === View.DecisionNotSaved || view.state === View.DecisionUncertain;
  const notice = view.problem && !decided ? "postman-saved-answers"
    : view.history_read === HistoryRead.TemporaryFailure && view.state !== View.Unauthorized && !decided
      ? "postman-history-temporary" : isGone(view) ? "" : notices[view.state];
  return <div className="grid min-w-0 gap-2">
    {decided && <p role="status">{tr(notice)}</p>}
    {view.problem && <ProblemNotice problem={view.problem} />}
    <Approval decision={view.decision} here={decidedHere(view)} omitNote={view.history.some(entry =>
      matchesDecision(view.decision.approval, entry.answer.status) && entry.answer.reason === view.decision.note)} />
    {view.history_read === HistoryRead.Incomplete && <p className="text-muted-foreground">{tr("postman-history-incomplete")}</p>}
    {view.history_read === HistoryRead.Forbidden && <p>{tr("postman-history-forbidden")}</p>}
    {view.history_read === HistoryRead.NotOffered && <p>{tr("postman-history-not-offered")}</p>}
    {!decided && notice && <p role="status">{tr(notice)}</p>}
    {view.history.length > 0 && <ol className="divide-y border-y">
      {view.history.map((entry, index) => isPostmanDecision(entry) ? <li className="py-2" key={index}><Approval decision={entry.saved_decision!} /></li> : <li className="grid gap-1 py-2" key={index}>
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
    {rejected(view) && <p>{tr("postman-contact-directly")}</p>}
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

/** Who decided and when, once the postman told it. */
export function decidedBy(item: ReceivedDocument, view?: Answers) {
  if (!view || view.decision.approval !== approvalOf(item, view)) return "";
  const { decided_by, decided_at } = view.decision;
  return [decided_by, decided_at && formatLocalDateTime(decided_at, "minute")].filter(Boolean).join(" · ");
}

/** Why it was decided so, unless a message to the supplier says the same below. */
export function decisionNote(item: ReceivedDocument, view?: Answers) {
  const note = view && view.decision.approval === approvalOf(item, view) ? view.decision.note : "";
  return view?.history.some(entry => entry.answer.reason === note) ? "" : note;
}

/** The state of approval in one line. */
export function approvalLine(item: ReceivedDocument, view?: Answers) {
  const approval = approvalOf(item, view);
  const here = !!view && view.decision.approval === approval && decidedHere(view);
  return approval === ProviderApproval.Unspecified ? "" : [decisionText(approval, here), decidedBy(item, view)].filter(Boolean).join(" · ");
}

/**
 * The messages to the supplier so far. Without one there is nothing to tell, unless the sender requires an answer or an older decision
 * stands beside the present one. It opens by itself only when somebody has to find out how a message ended.
 */
export function AnswersSection({ item, answers, mayAnswer, asksResponse, record }: {
  item: ReceivedDocument; answers: AnswersOf; mayAnswer: boolean; asksResponse: boolean; record: (finding: Finding) => void;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const heading = useId();
  const { view, work, error, read } = answers;
  const summary = view?.summary ?? item.answer_summary;
  if (!summary) return null;
  // A decision alone is no message, wherever it was made.
  const latest = summary.latest && isMessage(summary.latest) ? summary.latest : view?.history.findLast(isMessage) ?? null;
  const answerBy = !latest && asksResponse ? summary.answer_by : "";
  const older = view?.history.findLast(({ saved_decision }) => saved_decision && !sameDecision(saved_decision, view.decision));
  const earlier = older?.saved_decision ? decisionText(older.saved_decision.approval, isDecidedHere(older)) : "";
  if (!latest && !answerBy && !earlier) return null;
  const unknown = latest?.delivery === Delivery.Unknown && !latest.from_postman;
  const side = sideOf(item);
  return <details key={String(unknown)} open={unknown} className="group min-w-0 rounded-md border text-sm [overflow-wrap:anywhere]">
    <summary className="cursor-pointer px-3 py-2">
      <span id={heading} className="font-medium">{tr(latest || answerBy ? "answer-section" : "answer-earlier", { side })}</span>
      <span className="text-muted-foreground"> · {latest ? summaryText({ ...summary, latest }, ProviderApproval.Unspecified)
        : answerBy ? <DatedText value={answerBy} date={formatTemporal(answerBy)} text={tr("answer-asked-by", { side, date: formatTemporal(answerBy) })} /> : earlier}</span>
    </summary>
    <div role="region" aria-labelledby={heading} className="grid min-w-0 gap-3 border-t p-3">
      {view && <History view={view} />}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {work && <LoadingStatus label={tr(work === Work.Sending ? "postman-contacting" : "answer-checking")} />}
      <fieldset disabled={!!work} className="grid min-w-0 gap-3 empty:hidden">
        {view && mayAnswer && <FindingPanel view={view} record={record} />}
      </fieldset>
      <RefreshButton className="justify-self-start" disabled={!!work} onRefresh={read} />
    </div>
  </details>;
}
