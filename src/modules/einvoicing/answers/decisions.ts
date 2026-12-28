import { translate as tr } from "@/i18n";
import type { ReceivedDocument } from "../api";
import { ProviderApproval } from "../postman/model";
import type { AccountChange } from "./accounts";
import {
  codeOf, defaultWanted, Delivery, DoubtfulIban, finishedMessage, openEntry, ready, Reason, Status, submission, Telling, tellingStatus, type Answers, type Subject, type Submission, type Wanted,
} from "./model";
import { approvalOf, cameThroughPeppol, isCurrent, maySend, wentOut } from "./offers";
import type { Details } from "./useInvoiceFacts";

/** What a dialog would send now and, in words, what is still missing for it. */
export type Prepared = { request: Submission; missing?: string };

/** The tick about the account is kept with the decision as its note. */
export function approvalNote(account: AccountChange | null, note: string) {
  return [account && tr("answer-iban-note", { iban: account.ibans.join(", ") }), note.trim()].filter(Boolean).join("\n");
}

export type Approving = { tell?: boolean; note: string; verified: boolean };
/** Approving tells nobody unless the person or the kind of invoice asks for it. A changed account needs its tick. */
export function prepareApproval(item: ReceivedDocument, view: Answers | undefined, { account, details }: { account: AccountChange | null; details: Details | null },
  { tell, note, verified }: Approving): Prepared & { silence: Silence; canTell: boolean; told: boolean } {
  const approval = approvalOf(item, view);
  const silence = silenceOf(item, view, Status.Accepted);
  const canTell = !silence && maySend(item, view, Status.Accepted);
  const told = canTell && (tell ?? !!details?.asksResponse);
  return {
    silence, canTell, told, request: submission(approval, Status.Accepted, told, approvalNote(account, note), null, ""),
    missing: account && !verified ? tr("answer-missing-verified") : undefined,
  };
}

/** Why a decision can not be told to the supplier. */
export const Silence = { Possible: "", AlreadyAccepted: "accepted", NotPeppol: "peppol", AlreadyAnswered: "answered" } as const;
export type Silence = typeof Silence[keyof typeof Silence];
function silenceOf(item: ReceivedDocument, view: Answers | undefined, status: Status): Silence {
  if (!cameThroughPeppol(item, view)) return Silence.NotPeppol;
  // An open message holds everything until somebody finds out how it ended.
  if (maySend(item, view, status) || (isCurrent(view) && openEntry(view)?.delivery === Delivery.Unknown)) return Silence.Possible;
  const said = (view?.history ?? [item.answer_summary?.latest]).flatMap(entry => entry && wentOut(entry) ? entry.answer.status : []);
  return status === Status.Rejected && (said.includes(Status.Accepted) || said.includes(Status.Paid)) ? Silence.AlreadyAccepted : Silence.AlreadyAnswered;
}

export type Rejecting = { tell: boolean; note: string; subject?: Subject; wanted?: Wanted; text: string };
/** Rejecting tells the supplier unless the person says no. What was typed for us never gets into the message. */
export function prepareRejection(item: ReceivedDocument, view: Answers | undefined, account: AccountChange | null, input: Rejecting) {
  const approval = approvalOf(item, view);
  const silence = silenceOf(item, view, Status.Rejected);
  // Without an approval at the account there is nothing to save, only the message.
  const decides = approval !== ProviderApproval.Unspecified;
  const told = !decides || (silence === Silence.Possible && input.tell);
  const subject = input.subject ?? (account ? DoubtfulIban : null);
  const wanted = input.wanted ?? defaultWanted(item.kind, subject);
  const message = finishedMessage(subject, input.text, wanted);
  const request = submission(approval, Status.Rejected, told, input.note, subject && codeOf(subject), message);
  const missing = !told ? undefined : !subject ? tr("answer-missing-reason")
    : subject === Reason.Other && !input.text.trim() ? tr("answer-missing-message") : undefined;
  return { silence, decides, told, subject, wanted, message, request, missing };
}

export function prepareQuestion(item: ReceivedDocument, view: Answers | undefined, subject: Subject, question: string): Prepared & { message: string } {
  const message = finishedMessage(subject, question);
  return {
    message, request: submission(approvalOf(item, view), Status.Disputed, true, "", codeOf(subject), message),
    missing: question.trim() ? undefined : tr("answer-missing-question"),
  };
}

export type Informing = { subject?: Subject; text: string };
export function prepareMessage(item: ReceivedDocument, view: Answers | undefined, telling: Telling | undefined, { subject, text }: Informing): Prepared & { message: string } {
  const approval = approvalOf(item, view);
  const conditional = telling === Telling.Conditional;
  const code = telling === Telling.PartlyPaid ? Reason.PartialPayment : conditional && subject ? codeOf(subject) : null;
  const message = conditional && subject ? finishedMessage(subject, text) : text.trim();
  const request = submission(approval, telling ? tellingStatus[telling] : Status.Received, true, text, code, message);
  const missing = conditional && !subject ? tr("answer-missing-reason")
    : (conditional || telling === Telling.PartlyPaid) && !text.trim() ? tr("answer-missing-message") : undefined;
  return { message, request, missing: missing ?? (ready(request.answer) ? undefined : tr("answer-missing-message")) };
}

/** What a person can paste into an e-mail when Peppol does not reach the supplier. */
export function handoverText(statement: string, reason: string, message: string) {
  return [statement, reason && `${tr("postman-answer-reason")}: ${reason}.`, message].filter(Boolean).join(" ");
}
