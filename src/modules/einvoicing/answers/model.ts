import { ProviderApproval, ProviderEnvironment } from "../postman/model";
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
  state: View; history_read: HistoryRead; can_resolve: boolean;
};

export const actions: Record<Status, string> = {
  [Status.Received]: "Received", [Status.InProcess]: "In process", [Status.Disputed]: "Dispute",
  [Status.Conditional]: "Conditionally accepted", [Status.Rejected]: "Reject",
  [Status.Accepted]: "Accept", [Status.Paid]: "Paid",
};
const statuses = { ...actions, [Status.Disputed]: "Disputed", [Status.Rejected]: "Rejected", [Status.Accepted]: "Accepted" };
export function answerText(answer: Answer) {
  return answer.reason_code === Reason.PartialPayment ? "Partially paid" : statuses[answer.status];
}
export const reasons: Record<Reason, string> = {
  [Reason.NoIssue]: "No problem", [Reason.Reference]: "Missing or incorrect reference",
  [Reason.LegalInformation]: "Incorrect legal information", [Reason.UnknownRecipient]: "Unknown recipient",
  [Reason.Quality]: "Unsatisfactory quality", [Reason.Delivery]: "Delivery problem", [Reason.Price]: "Incorrect price",
  [Reason.Quantity]: "Incorrect quantity", [Reason.Items]: "Wrong items", [Reason.PaymentTerms]: "Incorrect payment terms",
  [Reason.PartialPayment]: "Partial payment", [Reason.UnrecognizedTransaction]: "Unrecognized transaction",
  [Reason.FinanceTerms]: "Incorrect financing terms", [Reason.Other]: "Other",
};
const forbidden = "This key does not have permission at iPoštár. Ask the account owner for access.";
const changed = "The invoice changed. Review it again before answering.";
const limited = "Too many requests. Please wait and refresh.";
const unauthorized = "Ask the account owner to reconnect this postman.";
const missing = "The postman could not find this invoice.";
export const notices: Record<View, string> = {
  [View.Current]: "", [View.LimitedHistory]: "", [View.Changed]: changed, [View.Offline]: "The postman is unavailable. Showing saved answers.",
  [View.Forbidden]: forbidden, [View.Incomplete]: "The postman could not confirm the approval state.",
  [View.Unauthorized]: unauthorized, [View.NotFound]: missing, [View.RateLimited]: limited,
};
export const results: Record<Delivery, string> = {
  [Delivery.Sent]: "Sent", [Delivery.Queued]: "Waiting for iPoštár to try again", [Delivery.Sandbox]: "Test only",
  [Delivery.Failed]: "Sending failed", [Delivery.NotSupported]: "This supplier cannot receive answers through Peppol. Contact them another way.",
  [Delivery.NotPeppol]: "This invoice did not arrive through Peppol. Contact the supplier another way.",
  [Delivery.Unavailable]: "Not sent. iPoštár could not check whether the supplier accepts answers.",
  [Delivery.NotSent]: "Not sent", [Delivery.Unknown]: "Sending result unknown", [Delivery.Forbidden]: forbidden,
  [Delivery.Invalid]: "Not sent. The answer did not pass Peppol validation.", [Delivery.Conflict]: changed,
  [Delivery.BadRequest]: "Not sent. Check the answer, reason and whether the invoice arrived through Peppol.",
  [Delivery.RateLimited]: limited, [Delivery.Unauthorized]: unauthorized, [Delivery.NotFound]: missing,
};

export function resultText(entry: Entry, environment: ProviderEnvironment) {
  return (environment === ProviderEnvironment.Sandbox && entry.delivery !== Delivery.Sandbox ? "Test only · " : "")
    + results[entry.delivery];
}

export function summaryText(summary: AnswerSummary, approval: ProviderApproval) {
  const entry = summary.latest;
  const decision = approval === ProviderApproval.Approved ? "Approved at iPoštár"
    : approval === ProviderApproval.Rejected ? "Rejected at iPoštár" : "";
  const parts: string[] = [];
  if (decision && (!entry || entry.delivery !== Delivery.Sent ||
    entry.answer.status !== (approval === ProviderApproval.Approved ? Status.Accepted : Status.Rejected))) parts.push(decision);
  if (entry) parts.push(answerText(entry.answer), resultText(entry, summary.environment));
  if (!entry && summary.environment === ProviderEnvironment.Sandbox) parts.push("Test only");
  if (summary.answer_by && entry?.delivery !== Delivery.Queued && entry?.delivery !== Delivery.Unknown) {
    parts.push("Answer by " + formatTemporal(summary.answer_by));
  }
  return parts.join(" · ");
}

export function choices(allowed: Status[]) {
  const main: Status[] = [Status.Accepted, Status.Disputed, Status.Rejected];
  if (allowed.length === 1 && allowed[0] === Status.Paid) main.push(Status.Paid);
  return { main: main.filter(status => allowed.includes(status)), more: allowed.filter(status => !main.includes(status)) };
}

export function needsReason(status: Status) {
  return status === Status.Disputed || status === Status.Rejected || status === Status.Conditional;
}
export function ready(answer: Answer) {
  if (answer.reason_code === Reason.PartialPayment) return answer.status === Status.Paid && !!answer.reason.trim();
  return !needsReason(answer.status) || answer.reason_code !== null;
}

export function combined(approval: ProviderApproval, status: Status) {
  return approval !== ProviderApproval.Unspecified && (status === Status.Accepted || status === Status.Rejected);
}

export function rejected(view: Answers) {
  return view.decision.approval === ProviderApproval.Rejected ||
    view.history.some(entry => entry.answer.status === Status.Rejected &&
      (entry.delivery === Delivery.Sent || entry.delivery === Delivery.Sandbox || entry.delivery === Delivery.Queued));
}
