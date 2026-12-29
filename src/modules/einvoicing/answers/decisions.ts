import { translate as tr } from "@/i18n";
import type { ReceivedDocument } from "../api";
import type { AccountChange } from "./accounts";
import {
  codeOf, Delivery, DoubtfulIban, isGone, openEntry, Reason, requestText, sentences, Status, subjectText, submission, wentOut, type Answers, type Subject, type Submission, type Words,
} from "./model";
import { cameThroughPeppol, isCurrent, maySend, savesDecision } from "./offers";
import type { Details } from "./useInvoiceFacts";

/** What a dialog would send now and, in words, what is still missing for it. */
export type Prepared = { request: Submission; missing?: string };

/** The tick about the account is kept with the decision as its note. */
export const approvalNote = (account: AccountChange | null) => account ? tr("answer-iban-note", { iban: account.ibans.join(", ") }) : "";

export type Approving = { tell?: boolean; verified: boolean };
/**
 * Approving tells nobody unless the person or the kind of invoice asks for it, or the account has no approval and the message is all
 * there is. A changed account needs its tick.
 */
export function prepareApproval(item: ReceivedDocument, view: Answers | undefined, { account, details }: { account: AccountChange | null; details: Details | null },
  { tell, verified }: Approving): Prepared & { silence: Silence; decides: boolean; canTell: boolean; told: boolean; seen: boolean } {
  const silence = silenceOf(item, view, Status.Accepted);
  const canTell = !silence && maySend(item, view, Status.Accepted);
  const decides = savesDecision(item, view);
  const told = !decides || (canTell && (tell ?? !!details?.asksResponse));
  return {
    silence, decides, canTell, told,
    // iPoštár may pass the note about the checked account on together with the message.
    seen: told && decides && !!account,
    request: submission(decides, Status.Accepted, told, approvalNote(account), null, ""),
    missing: account && !verified ? tr("answer-missing-verified") : undefined,
  };
}

/** Why a decision can not be told to the supplier. */
export const Silence = { Possible: "", AlreadyAccepted: "accepted", NotPeppol: "peppol", AlreadyAnswered: "answered", Gone: "gone" } as const;
export type Silence = typeof Silence[keyof typeof Silence];
const silenceTexts = {
  [Silence.AlreadyAccepted]: "answer-reject-accepted", [Silence.NotPeppol]: "answer-end-not-peppol", [Silence.AlreadyAnswered]: "answer-only-decision",
  [Silence.Gone]: "answer-gone",
};
export function silenceText(silence: Exclude<Silence, "">, decides: boolean, words: Words) {
  return tr(!decides && silence === Silence.AlreadyAnswered ? "answer-nothing-left" : silenceTexts[silence], words);
}
function silenceOf(item: ReceivedDocument, view: Answers | undefined, status: Status): Silence {
  if (isCurrent(view) && isGone(view)) return Silence.Gone;
  if (!cameThroughPeppol(item, view)) return Silence.NotPeppol;
  // An open message holds everything until somebody finds out how it ended.
  if (maySend(item, view, status) || (isCurrent(view) && openEntry(view)?.delivery === Delivery.Unknown)) return Silence.Possible;
  const said = (view?.history ?? [item.answer_summary?.latest]).flatMap(entry => entry && wentOut(entry) ? entry.answer.status : []);
  // Nobody was ever told and still nobody may be, although it can be decided. iPoštár deleted the content and keeps only the row.
  if (isCurrent(view) && view.can_decide && !view.allowed.length && !said.length) return Silence.Gone;
  return status === Status.Rejected && (said.includes(Status.Accepted) || said.includes(Status.Paid)) ? Silence.AlreadyAccepted : Silence.AlreadyAnswered;
}

export type Rejecting = { tell: boolean; subject?: Subject; text: string };
/**
 * Rejecting tells the supplier unless the person says no. `words` are what the supplier reads. A rejection nobody is told about keeps
 * the reason and the text with the decision instead.
 */
export function prepareRejection(item: ReceivedDocument, view: Answers | undefined, account: AccountChange | null, input: Rejecting) {
  const silence = silenceOf(item, view, Status.Rejected);
  const decides = savesDecision(item, view);
  const told = !decides || (silence === Silence.Possible && input.tell);
  const subject = input.subject ?? (account ? DoubtfulIban : null);
  // The code already says every other reason, the doubtful account goes as a sentence.
  const doubt = subject === DoubtfulIban ? subjectText(subject) : "";
  const reason = subject && subject !== DoubtfulIban && subject !== Reason.Other ? subjectText(subject) : "";
  const message = sentences(doubt, input.text, told ? requestText(item.kind, subject) : "");
  const words = subject || input.text.trim() ? sentences(reason, message) : "";
  const request = submission(decides, Status.Rejected, told, words, subject && codeOf(subject), message);
  const missing = !told ? undefined : !subject ? tr("answer-missing-reason")
    : subject === Reason.Other && !input.text.trim() ? tr("answer-missing-message") : undefined;
  return { silence, decides, told, subject, words, request, missing };
}
