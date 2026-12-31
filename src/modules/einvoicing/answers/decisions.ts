import { translate as tr } from "@/i18n";
import type { ReceivedDocument } from "../api";
import { ProviderApproval } from "../postman/model";
import type { AccountChange } from "./accounts";
import { codeOf, Delivery, DoubtfulIban, isGone, openEntry, Reason, requestText, sentences, Status, subjectText, wentOut, type Answer, type Answers, type Subject, type Words } from "./model";
import { cameThroughPeppol, isCurrent, maySend } from "./offers";

/** What is saved with us first. `tellSupplier` goes out once with it, and only when the person wants it. */
export type Deciding = { approval: typeof ProviderApproval.Approved | typeof ProviderApproval.Rejected; note: string; tellSupplier: Answer | null;
  /** The bank accounts the person said they verified. Only this settles a changed account, the note is for people. */
  verifiedIbans: string[] };
/** What a dialog would save now and, in words, what is still missing for it. */
export type Prepared = { request: Deciding; missing?: string };

/** Why an approval needs the tick about the account: it changed, or our own invoices could not be read to compare it. */
export type Doubt = { account: AccountChange | null; uncompared: boolean };
const doubtful = (item: ReceivedDocument, { account, uncompared }: Doubt) => account?.ibans ?? (uncompared ? item.ibans : undefined);
/** The tick is kept with the decision as its note, for people to read. */
export function approvalNote(item: ReceivedDocument, doubt: Doubt) {
  const ibans = doubtful(item, doubt);
  return ibans ? tr(doubt.account ? "answer-iban-note" : "answer-iban-checked-note", { iban: ibans.join(", ") }) : "";
}

/** Why a decision can not be told to the supplier. The decision itself never depends on it. */
export const Silence = { Possible: "", AlreadyAccepted: "accepted", NotPeppol: "peppol", AlreadyAnswered: "answered", Gone: "gone", Unknown: "unknown", NotHere: "not here", NoAnswers: "none" } as const;
export type Silence = typeof Silence[keyof typeof Silence];
const silenceTexts = {
  [Silence.AlreadyAccepted]: "answer-reject-accepted", [Silence.NotPeppol]: "answer-end-not-peppol", [Silence.AlreadyAnswered]: "answer-only-decision",
  [Silence.Gone]: "answer-gone", [Silence.Unknown]: "answer-last-unknown", [Silence.NotHere]: "answer-not-here", [Silence.NoAnswers]: "answer-not-offered",
};
export const silenceText = (silence: Exclude<Silence, "">, words: Words) => tr(silenceTexts[silence], words);

/** Read from what the postman said last, and until it answers from our own data. Nobody waits for it. */
function silenceOf(item: ReceivedDocument, view: Answers | undefined, status: Status): Silence {
  if (isCurrent(view) && isGone(view)) return Silence.Gone;
  // Without the document nobody knows yet whether the postman passes answers on.
  if (!view && !item.answer_summary) return item.not_fetched || !item.settled ? Silence.NotHere : Silence.NoAnswers;
  if (!cameThroughPeppol(item, view)) return Silence.NotPeppol;
  if (maySend(item, view, status)) return Silence.Possible;
  // An open message holds every other one until somebody finds out how it ended.
  const latest = view ? openEntry(view) : item.answer_summary?.latest;
  if (latest?.delivery === Delivery.Unknown && !latest.from_postman) return Silence.Unknown;
  const said = (view?.history ?? [item.answer_summary?.latest]).flatMap(entry => entry && wentOut(entry) ? entry.answer.status : []);
  // Nobody was ever told and still nobody may be. iPoštár deleted the content and keeps only the row.
  if (isCurrent(view) && !view.allowed.length && !said.length) return Silence.Gone;
  return status === Status.Rejected && (said.includes(Status.Accepted) || said.includes(Status.Paid)) ? Silence.AlreadyAccepted : Silence.AlreadyAnswered;
}

export type Approving = { tell: boolean; verified: boolean };
/** Approving tells nobody unless the person wants it, also when the supplier asks for an answer. An account in doubt needs its tick. */
export function prepareApproval(item: ReceivedDocument, view: Answers | undefined, doubt: Doubt,
  { tell, verified }: Approving): Prepared & { silence: Silence; told: boolean; seen: boolean } {
  const silence = silenceOf(item, view, Status.Accepted);
  const told = !silence && tell;
  const ibans = doubtful(item, doubt);
  return {
    silence, told,
    // iPoštár may pass the note about the checked account on together with the message.
    seen: told && !!ibans,
    request: { approval: ProviderApproval.Approved, note: approvalNote(item, doubt), tellSupplier: told ? { status: Status.Accepted, reason_code: null, reason: "" } : null, verifiedIbans: ibans ?? [] },
    missing: ibans && !verified ? tr("answer-missing-verified") : undefined,
  };
}

export type Rejecting = { tell: boolean; subject?: Subject; text: string };
/** Rejecting tells the supplier only when the person wants it. `words` are what the supplier reads, and they stay with the decision either way. */
export function prepareRejection(item: ReceivedDocument, view: Answers | undefined, account: AccountChange | null, input: Rejecting) {
  const silence = silenceOf(item, view, Status.Rejected);
  const told = !silence && input.tell;
  const subject = input.subject ?? (account ? DoubtfulIban : null);
  // The code already says every other reason, the doubtful account goes as a sentence.
  const doubt = subject === DoubtfulIban ? subjectText(subject) : "";
  const reason = subject && subject !== DoubtfulIban && subject !== Reason.Other ? subjectText(subject) : "";
  const message = sentences(doubt, input.text, told ? requestText(item.kind, subject) : "");
  const words = subject || input.text.trim() ? sentences(reason, message) : "";
  const request: Deciding = { approval: ProviderApproval.Rejected, note: words,
    tellSupplier: told ? { status: Status.Rejected, reason_code: subject && codeOf(subject), reason: message } : null, verifiedIbans: [] };
  const missing = !told ? undefined : !subject ? tr("answer-missing-reason")
    : subject === Reason.Other && !input.text.trim() ? tr("answer-missing-message") : undefined;
  return { silence, told, subject, words, request, missing };
}
