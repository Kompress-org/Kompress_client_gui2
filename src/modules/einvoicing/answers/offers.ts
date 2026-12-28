import type { ReceivedDocument } from "../api";
import { ProviderApproval } from "../postman/model";
import { Delivery, isGone, isKeptHere, Reason, Status, stoppedBefore, wentOut, type Answers, type Submission } from "./model";

/** What a person can do with a received document. Each one has its own dialog. */
export const Act = { Approve: "approve", Reject: "reject" } as const;
export type Act = typeof Act[keyof typeof Act];
type Document = Pick<ReceivedDocument, "answer_summary" | "provider_approval" | "sender_participant_id">;

const { Received, InProcess, Disputed, Conditional, Rejected, Accepted, Paid } = Status;
/** Table 3 of the Peppol Invoice Response, as `may_follow` of the server. */
const following: Record<Status, Status[]> = {
  [Received]: [InProcess, Disputed, Conditional, Rejected, Accepted, Paid],
  [InProcess]: [Disputed, Conditional, Rejected, Accepted, Paid],
  [Disputed]: [Disputed, Conditional, Rejected, Accepted, Paid],
  [Conditional]: [Rejected, Accepted, Paid],
  [Accepted]: [Paid], [Rejected]: [], [Paid]: [],
};

/** Whether the postman told us the present state. Until then our own data say what is likely. */
export function isCurrent(view: Answers | undefined): view is Answers {
  return !!view && !stoppedBefore(view);
}

export function approvalOf(item: Document, view?: Answers) {
  return isCurrent(view) ? view.decision.approval : item.provider_approval;
}

/** Whether a decision is saved. At an account without approvals only the message says it, unless iPoštár lost the document. */
export function savesDecision(item: Document, view?: Answers) {
  return approvalOf(item, view) !== ProviderApproval.Unspecified || (isCurrent(view) && isGone(view));
}

/** Whether this answer can go to the supplier now, as far as it is known. The server decides. */
export function maySend(item: Document, view: Answers | undefined, status: Status) {
  if (isCurrent(view)) return view.allowed.includes(status);
  const latest = item.answer_summary?.latest;
  if (!latest) return true;
  if (latest.delivery === Delivery.Unknown) return latest.from_postman;
  if (!wentOut(latest)) return true;
  return following[latest.answer.status].includes(status) || (status === Paid && latest.answer.status === Paid && latest.answer.reason_code === Reason.PartialPayment);
}

/** Whether the request fits the state the postman told. */
export function permits(view: Answers | undefined, { answer: { status }, notifySupplier }: Submission) {
  return isCurrent(view) && (notifySupplier ? view.allowed.includes(status) : view.can_decide);
}

/** Only a document that came through Peppol can be answered there. A supplier who takes no answers is known after the first try and may take them later. */
export function cameThroughPeppol(item: Document, view?: Answers) {
  const entries = view?.history ?? [item.answer_summary?.latest];
  return !!item.sender_participant_id && !entries.some(entry => entry?.delivery === Delivery.NotPeppol);
}

function mayDecide(item: Document, view?: Answers) {
  if (isCurrent(view)) return view.can_decide;
  const latest = item.answer_summary?.latest;
  return !(latest?.delivery === Delivery.Unknown && !latest.from_postman);
}

/**
 * Our last message says `status`, but it did not get out. A supplier who takes no answers has to hear it another way. A decision kept
 * only with us can be told once iPoštár shows the document again.
 */
function failedToTell(item: Document, view: Answers | undefined, status: Status) {
  const last = (view?.history ?? [item.answer_summary?.latest]).findLast(entry => entry && !entry.from_postman);
  return last?.answer.status === status && !wentOut(last) && (!isKeptHere(last) || isCurrent(view)) && last.delivery !== Delivery.NotSupported;
}

/**
 * The buttons of a document in their order. What is not possible any more is left out. `asksResponse` marks an invoice whose sender
 * has to be answered. Accepting is always offered where otherwise nothing could do it, and a decision whose message failed can be told again.
 */
export function offers(item: Document, mayAnswer: boolean, view?: Answers, asksResponse = false): Act[] {
  if (!mayAnswer || !item.answer_summary) return [];
  const may = (status: Status) => cameThroughPeppol(item, view) && maySend(item, view, status);
  const untold = (status: Status) => may(status) && failedToTell(item, view, status);
  const decide = mayDecide(item, view);
  switch (approvalOf(item, view)) {
    case ProviderApproval.Pending: return decide ? [Act.Approve, Act.Reject] : [];
    case ProviderApproval.Approved: return !decide ? [] : asksResponse && may(Accepted) || untold(Accepted) ? [Act.Approve, Act.Reject] : [Act.Reject];
    case ProviderApproval.Rejected: return !decide ? [] : asksResponse && may(Rejected) || untold(Rejected) ? [Act.Reject, Act.Approve] : [Act.Approve];
    // Without an approval at the account the message is the whole decision.
    case ProviderApproval.Unspecified: return savesDecision(item, view) ? [Act.Approve, Act.Reject] : [...may(Accepted) ? [Act.Approve] : [], ...may(Rejected) ? [Act.Reject] : []];
  }
}
