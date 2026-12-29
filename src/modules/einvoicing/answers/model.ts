import { translate as tr } from "@/i18n";
import { approvalLabels, ProviderApproval, ProviderEnvironment, type PostmanProblem } from "../postman/model";
import { ReceivedKind, type ReceivedDocument } from "../api";
import { formatLocalDateTime } from "@/shared/temporal/temporal";

export const Status = { Received: 1, InProcess: 2, Disputed: 3, Conditional: 4, Rejected: 5, Accepted: 6, Paid: 7 } as const;
export type Status = typeof Status[keyof typeof Status];
export const Reason = {
  NoIssue: 1, Reference: 2, LegalInformation: 3, UnknownRecipient: 4, Quality: 5, Delivery: 6, Price: 7,
  Quantity: 8, Items: 9, PaymentTerms: 10, PartialPayment: 11, UnrecognizedTransaction: 12, FinanceTerms: 13, Other: 14,
} as const;
export type Reason = typeof Reason[keyof typeof Reason];
export const Delivery = {
  Sent: 1, Queued: 2, Sandbox: 3, Failed: 4, NotSupported: 5, NotPeppol: 6, Unavailable: 7, NotSent: 8,
  Unknown: 9, Forbidden: 10, Invalid: 11, Conflict: 12, BadRequest: 13, RateLimited: 14, Unauthorized: 15, NotFound: 16,
} as const;
export type Delivery = typeof Delivery[keyof typeof Delivery];
export const HistoryRead = { Unspecified: 0, Complete: 1, Incomplete: 2, Forbidden: 3, NotOffered: 4, TemporaryFailure: 5 } as const;
export type HistoryRead = typeof HistoryRead[keyof typeof HistoryRead];
export const Finding = { Sent: 1, NotSent: 2 } as const;
export type Finding = typeof Finding[keyof typeof Finding];
export const View = { Current: 1, Changed: 2, Offline: 3, Forbidden: 4, Incomplete: 5, Unauthorized: 6, NotFound: 7, RateLimited: 8, LimitedHistory: 9,
  DecisionNotSaved: 10, DecisionUncertain: 11 } as const;
export type View = typeof View[keyof typeof View];
export type Answer = { status: Status; reason_code: Reason | null; reason: string };
export type Decision = { approval: ProviderApproval; decided_by: string; decided_at: string; note: string };
export type Entry = {
  answer: Answer; created_at: string; delivery: Delivery; saved_decision: Decision | null;
  resolution: { finding: Finding; recorded_by: string; recorded_at: string } | null;
  retry_after_seconds: number | null;
  /** Known only from iPoštár's own list, such as one sent from its website. */
  from_postman: boolean;
};
export type AnswerSummary = { latest: Entry | null; answer_by: string; environment: ProviderEnvironment };
export type Answers = {
  summary: AnswerSummary; decision: Decision; history: Entry[]; allowed: Status[]; revision: string;
  state: View; history_read: HistoryRead; can_resolve: boolean; can_decide: boolean;
  /** Why the postman could not be asked or refused the decision. */
  problem: PostmanProblem | null;
};

const statuses: Record<Status, string> = {
  [Status.Received]: "postman-answer-received", [Status.InProcess]: "postman-answer-process", [Status.Disputed]: "postman-answer-disputed",
  [Status.Conditional]: "postman-answer-conditional", [Status.Rejected]: "postman-answer-rejected",
  [Status.Accepted]: "postman-answer-accepted", [Status.Paid]: "postman-answer-paid",
};
export function answerText(answer: Answer) {
  return tr(answer.reason_code === Reason.PartialPayment ? "postman-answer-partial" : statuses[answer.status]);
}
export const reasons: Record<Reason, string> = {
  [Reason.NoIssue]: "postman-reason-none", [Reason.Reference]: "postman-reason-reference",
  [Reason.LegalInformation]: "postman-reason-legal", [Reason.UnknownRecipient]: "postman-reason-recipient",
  [Reason.Quality]: "postman-reason-quality", [Reason.Delivery]: "postman-reason-delivery", [Reason.Price]: "postman-reason-price",
  [Reason.Quantity]: "postman-reason-quantity", [Reason.Items]: "postman-reason-items", [Reason.PaymentTerms]: "postman-reason-payment",
  [Reason.PartialPayment]: "postman-reason-partial", [Reason.UnrecognizedTransaction]: "postman-reason-transaction",
  [Reason.FinanceTerms]: "postman-reason-finance", [Reason.Other]: "postman-reason-other",
};
const forbidden = "postman-answer-forbidden";
const changed = "postman-answer-changed";
const unauthorized = "postman-answer-unauthorized";
const missing = "postman-answer-missing";
export const notices: Record<View, string> = {
  [View.Current]: "", [View.LimitedHistory]: "", [View.Changed]: changed, [View.Offline]: "postman-answer-offline",
  [View.Forbidden]: forbidden, [View.Incomplete]: "postman-answer-incomplete",
  [View.Unauthorized]: unauthorized, [View.NotFound]: missing, [View.RateLimited]: "postman-history-temporary",
  [View.DecisionNotSaved]: "postman-decision-not-saved", [View.DecisionUncertain]: "postman-decision-uncertain",
};
export const results: Record<Delivery, string> = {
  [Delivery.Sent]: "postman-answer-sent", [Delivery.Queued]: "postman-answer-queued", [Delivery.Sandbox]: "postman-test-only",
  [Delivery.Failed]: "postman-answer-failed", [Delivery.NotSupported]: "postman-answer-unsupported",
  [Delivery.NotPeppol]: "postman-answer-not-peppol",
  [Delivery.Unavailable]: "postman-answer-unavailable",
  [Delivery.NotSent]: "postman-answer-not-sent", [Delivery.Unknown]: "postman-answer-unknown", [Delivery.Forbidden]: forbidden,
  [Delivery.Invalid]: "postman-answer-invalid", [Delivery.Conflict]: changed,
  [Delivery.BadRequest]: "postman-answer-bad-request",
  [Delivery.RateLimited]: "postman-answer-limited", [Delivery.Unauthorized]: unauthorized, [Delivery.NotFound]: missing,
};

export function resultText(entry: Entry, environment: ProviderEnvironment) {
  return [
    environment === ProviderEnvironment.Sandbox && entry.delivery !== Delivery.Sandbox && tr("postman-test-only"),
    tr(isKeptHere(entry) ? "answer-kept-here" : results[entry.delivery]), waitText(entry),
  ].filter(Boolean).join(" · ");
}

/** The end of the pause in whole minutes, so an old entry stays true. */
function waitText(entry: Entry) {
  if (entry.retry_after_seconds == null) return "";
  const minute = 60_000;
  const until = Math.ceil((Date.parse(entry.created_at) + entry.retry_after_seconds * 1000) / minute) * minute;
  return tr("postman-answer-wait", { date: formatLocalDateTime(until, "minute") });
}

/** The supplier has it or will get it. */
export function wentOut({ delivery }: Entry) {
  return delivery === Delivery.Sent || delivery === Delivery.Queued || delivery === Delivery.Sandbox;
}

/** The answer a person can close by hand: an uncertain one, or else the newest still waiting at iPoštár. */
export function openEntry(view: Answers) {
  if (!view.can_resolve) return undefined;
  const newest = view.history.filter(entry => !entry.from_postman).reverse();
  return newest.find(entry => entry.delivery === Delivery.Unknown) ?? newest.find(entry => entry.delivery === Delivery.Queued);
}

/** iPoštár does not have the document any more, or the key may not see it. A decision is kept only with us then. */
export const isGone = (view: Answers) => view.state === View.NotFound && view.can_decide;
/** Such a decision stands in the history, although it is no message to the supplier. */
export const isKeptHere = (entry: Entry) => entry.delivery === Delivery.NotFound && !!entry.saved_decision;
/** A decision made at iPoštár that ours outweighs. It is no message that failed. */
export const isPostmanDecision = (entry: Entry) => entry.from_postman && entry.delivery === Delivery.NotSent && !!entry.saved_decision;
export const isMessage = (entry: Entry) => !isKeptHere(entry) && !isPostmanDecision(entry);
/**
 * Only we know the decision of this entry. At an account without approvals its message can go out all the same. The server gives such a
 * decision the time of the entry, one saved at iPoštár has the time iPoštár told.
 */
export const isDecidedHere = (entry: Entry) => isKeptHere(entry) || !entry.from_postman && entry.saved_decision?.decided_at === entry.created_at;

export function decisionText(approval: ProviderApproval, here: boolean) {
  if (here && approval === ProviderApproval.Approved) return tr("answer-approved-here");
  if (here && approval === ProviderApproval.Rejected) return tr("answer-rejected-here");
  return tr(approvalLabels[approval]);
}

/** The postman could not be asked first, so nothing the person confirmed was sent or saved. */
export function stoppedBefore(view: Answers) {
  return view.state === View.Offline || view.state === View.Forbidden || view.state === View.Incomplete
    || view.state === View.Unauthorized || view.state === View.NotFound && !isGone(view) || view.state === View.RateLimited;
}

export function matchesDecision(approval: ProviderApproval, status: Status) {
  return (approval === ProviderApproval.Approved && status === Status.Accepted)
    || (approval === ProviderApproval.Rejected && status === Status.Rejected);
}

export function summaryText(summary: AnswerSummary, approval: ProviderApproval) {
  const entry = summary.latest;
  const decided = approval === ProviderApproval.Approved || approval === ProviderApproval.Rejected;
  const parts: string[] = [];
  const same = entry && matchesDecision(approval, entry.answer.status);
  if (decided && (!same || entry?.delivery !== Delivery.Sent)) parts.push(tr(approvalLabels[approval]));
  if (entry) {
    if (!same || entry.delivery === Delivery.Sent) parts.push(answerText(entry.answer));
    parts.push(resultText(entry, summary.environment));
  }
  if (!entry && summary.environment === ProviderEnvironment.Sandbox) parts.push(tr("postman-test-only"));
  return parts.join(" · ");
}

/** What a rejection is about. Peppol has no code for a doubtful account, so that one goes as Other with a text. */
export const DoubtfulIban = "iban";
export type Subject = Exclude<Reason, typeof Reason.NoIssue | typeof Reason.PartialPayment | typeof Reason.FinanceTerms> | typeof DoubtfulIban;
/** The reasons iPoštár's own page offers. Any other one can still come from an older answer. */
export const subjects: Subject[] = [
  Reason.Reference, Reason.Price, Reason.Quantity, Reason.Items, Reason.Delivery, Reason.Quality, Reason.PaymentTerms,
  Reason.LegalInformation, Reason.UnknownRecipient, Reason.UnrecognizedTransaction, DoubtfulIban, Reason.Other,
];
export const subjectText = (subject: Subject) => tr(subject === DoubtfulIban ? "answer-reason-iban" : reasons[subject]);
export const codeOf = (subject: Subject) => subject === DoubtfulIban ? Reason.Other : subject;

/** What a rejection asks the supplier for. iPoštár takes no code for it, so it is the last sentence of the message. */
export function requestText(kind: ReceivedKind, subject: Subject | null) {
  // Nobody issues a credit note for a credit note.
  if (kind === ReceivedKind.CreditNote) return tr("answer-wanted-document");
  // Whoever did not buy anything does not want a corrected invoice.
  return tr(subject === Reason.UnknownRecipient || subject === Reason.UnrecognizedTransaction ? "answer-wanted-credit" : "answer-wanted-corrected");
}

/** Several sentences in one piece. */
export function sentences(...parts: string[]) {
  return parts.map(part => part.trim()).filter(Boolean).map(part => /[.!?…]$/.test(part) ? part : `${part}.`).join(" ");
}

export type Submission = { answer: Answer; notifySupplier: boolean; approvalNote: string };

/** Without a decision to save the message always goes. */
export function submission(decides: boolean, status: Status, notify: boolean, note: string, code: Reason | null, text: string): Submission {
  const notifySupplier = !decides || notify;
  const privateNote = decides && (!notifySupplier || status === Status.Accepted);
  // A note entered before ticking “tell the supplier” is never copied into a rejection message.
  const reason = privateNote ? "" : text.trim();
  const reason_code = privateNote ? null : code;
  return { answer: { status, reason_code, reason }, notifySupplier, approvalNote: privateNote ? note.trim() : "" };
}

export function rejected(view: Answers) {
  return view.decision.approval === ProviderApproval.Rejected ||
    view.history.some(entry => entry.answer.status === Status.Rejected &&
      (entry.delivery === Delivery.Sent || entry.delivery === Delivery.Sandbox || entry.delivery === Delivery.Queued));
}

/** On a self-billed document we are the supplier. */
export type Side = "supplier" | "customer";
export const sideOf = ({ kind }: Pick<ReceivedDocument, "kind">): Side => kind === ReceivedKind.SelfBilling ? "customer" : "supplier";
/** What a text needs to speak of the document and of the other company. */
export type Words = { side: Side; kind: "invoice" | "credit" };
export const wordsOf = (item: Pick<ReceivedDocument, "kind">): Words => ({ side: sideOf(item), kind: item.kind === ReceivedKind.CreditNote ? "credit" : "invoice" });
export const noteLimit = 300;
