import { translate as tr } from "@/i18n";
import { approvalLabels, ProviderApproval, ProviderEnvironment } from "../postman/model";
import { formatTemporal } from "@/shared/temporal/temporal";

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
export const View = { Current: 1, Changed: 2, Offline: 3, Forbidden: 4, Incomplete: 5, Unauthorized: 6, NotFound: 7, RateLimited: 8, LimitedHistory: 9 } as const;
export type View = typeof View[keyof typeof View];
export type Answer = { status: Status; reason_code: Reason | null; reason: string };
export type Decision = { approval: ProviderApproval; decided_by: string; decided_at: string; note: string };
export type Entry = {
  answer: Answer; created_at: string; delivery: Delivery; saved_decision: Decision | null;
  resolution: { finding: Finding; recorded_by: string; recorded_at: string } | null;
  retry_after_seconds: number | null;
};
export type AnswerSummary = { latest: Entry | null; answer_by: string; environment: ProviderEnvironment };
export type Answers = {
  summary: AnswerSummary; decision: Decision; history: Entry[]; allowed: Status[]; revision: string;
  state: View; history_read: HistoryRead; can_resolve: boolean; can_decide: boolean;
};

export const actions: Record<Status, string> = {
  [Status.Received]: "postman-answer-received", [Status.InProcess]: "postman-answer-process", [Status.Disputed]: "postman-dispute",
  [Status.Conditional]: "postman-answer-conditional", [Status.Rejected]: "postman-reject",
  [Status.Accepted]: "postman-accept", [Status.Paid]: "postman-answer-paid",
};
const statuses = { ...actions, [Status.Disputed]: "postman-answer-disputed", [Status.Rejected]: "postman-answer-rejected", [Status.Accepted]: "postman-answer-accepted" };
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
const limited = "postman-answer-limited";
const unauthorized = "postman-answer-unauthorized";
const missing = "postman-answer-missing";
export const notices: Record<View, string> = {
  [View.Current]: "", [View.LimitedHistory]: "", [View.Changed]: changed, [View.Offline]: "postman-answer-offline",
  [View.Forbidden]: forbidden, [View.Incomplete]: "postman-answer-incomplete",
  [View.Unauthorized]: unauthorized, [View.NotFound]: missing, [View.RateLimited]: limited,
};
export const results: Record<Delivery, string> = {
  [Delivery.Sent]: "postman-answer-sent", [Delivery.Queued]: "postman-answer-queued", [Delivery.Sandbox]: "postman-test-only",
  [Delivery.Failed]: "postman-answer-failed", [Delivery.NotSupported]: "postman-answer-unsupported",
  [Delivery.NotPeppol]: "postman-answer-not-peppol",
  [Delivery.Unavailable]: "postman-answer-unavailable",
  [Delivery.NotSent]: "postman-answer-not-sent", [Delivery.Unknown]: "postman-answer-unknown", [Delivery.Forbidden]: forbidden,
  [Delivery.Invalid]: "postman-answer-invalid", [Delivery.Conflict]: changed,
  [Delivery.BadRequest]: "postman-answer-bad-request",
  [Delivery.RateLimited]: limited, [Delivery.Unauthorized]: unauthorized, [Delivery.NotFound]: missing,
};

export function resultText(entry: Entry, environment: ProviderEnvironment) {
  const result = tr(results[entry.delivery]);
  return environment === ProviderEnvironment.Sandbox && entry.delivery !== Delivery.Sandbox
    ? [tr("postman-test-only"), result].join(" · ") : result;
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
  if (summary.answer_by && entry?.delivery !== Delivery.Queued && entry?.delivery !== Delivery.Unknown) {
    parts.push(tr("postman-answer-by", { date: formatTemporal(summary.answer_by) }));
  }
  return parts.join(" · ");
}

export function choices(allowed: Status[], canDecide = false) {
  const main: Status[] = [Status.Accepted, Status.Disputed, Status.Rejected];
  if (allowed.length === 1 && allowed[0] === Status.Paid) main.push(Status.Paid);
  return {
    main: main.filter(status => allowed.includes(status) || (canDecide && (status === Status.Accepted || status === Status.Rejected))),
    more: allowed.filter(status => !main.includes(status)),
  };
}

export function needsReason(status: Status) {
  return status === Status.Disputed || status === Status.Rejected || status === Status.Conditional;
}
export function ready(answer: Answer) {
  if (answer.reason_code === Reason.PartialPayment) return answer.status === Status.Paid && !!answer.reason.trim();
  return !needsReason(answer.status) || answer.reason_code !== null || !!answer.reason.trim();
}

export function combined(approval: ProviderApproval, status: Status) {
  return approval !== ProviderApproval.Unspecified && (status === Status.Accepted || status === Status.Rejected);
}

export type Submission = { answer: Answer; notifySupplier: boolean; approvalNote: string };

export function submission(approval: ProviderApproval, status: Status, notify: boolean, note: string,
  code: Reason | null, text: string): Submission {
  const decision = combined(approval, status);
  const notifySupplier = !decision || notify;
  const privateNote = decision && (!notifySupplier || status === Status.Accepted);
  // A note entered before ticking “tell the supplier” is never copied into a rejection message.
  const reason = privateNote ? "" : text.trim();
  const reason_code = privateNote ? null : code ?? (reason ? Reason.Other : null);
  return { answer: { status, reason_code, reason }, notifySupplier, approvalNote: privateNote ? note.trim() : "" };
}

export function rejected(view: Answers) {
  return view.decision.approval === ProviderApproval.Rejected ||
    view.history.some(entry => entry.answer.status === Status.Rejected &&
      (entry.delivery === Delivery.Sent || entry.delivery === Delivery.Sandbox || entry.delivery === Delivery.Queued));
}
