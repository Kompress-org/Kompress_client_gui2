import type { ReceivedDocument } from "../api";
import { ProviderApproval } from "../postman/model";
import { decisionOf, isApproved } from "../received/state";
import type { AccountChange } from "./accounts";
import { Delivery, isKeptHere, Reason, Status, stoppedBefore, wentOut, type Answers } from "./model";

/** What a person can do with a received document. Each one has its own dialog. */
export const Act = { Approve: "approve", Reject: "reject" } as const;
export type Act = typeof Act[keyof typeof Act];
type Document = Pick<ReceivedDocument, "answer_summary" | "checklist" | "sender_participant_id">;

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

/** Whether this answer can go to the supplier now, as far as it is known. The server decides. */
export function maySend(item: Document, view: Answers | undefined, status: Status) {
  if (isCurrent(view)) return view.allowed.includes(status);
  const latest = item.answer_summary?.latest;
  if (!latest) return true;
  if (latest.delivery === Delivery.Unknown) return latest.from_postman;
  if (!wentOut(latest)) return true;
  return following[latest.answer.status].includes(status) || (status === Paid && latest.answer.status === Paid && latest.answer.reason_code === Reason.PartialPayment);
}

/** Only a document that came through Peppol can be answered there. A supplier who takes no answers is known after the first try and may take them later. */
export function cameThroughPeppol(item: Document, view?: Answers) {
  const entries = view?.history ?? [item.answer_summary?.latest];
  return !!item.sender_participant_id && !entries.some(entry => entry?.delivery === Delivery.NotPeppol);
}

/**
 * Our last message says `status`, but it did not get out. A supplier who takes no answers has to hear it another way. A decision kept
 * only with us can be told once iPoštár shows the document again.
 */
function failedToTell(item: Document, view: Answers | undefined, status: Status) {
  const last = [...(view?.history ?? [item.answer_summary?.latest])].reverse().find(entry => entry && !entry.from_postman && !entry.decision_only);
  return last?.answer.status === status && !wentOut(last) && (!isKeptHere(last) || isCurrent(view)) && last.delivery !== Delivery.NotSupported;
}

/** An approval whose links are gone since, or whose changed account nobody verified, can be made once more. */
export const mayApproveAgain = (item: Document, account: AccountChange | null) => isApproved(item) && (!!item.checklist?.changed_since_decision || !!account?.ibans.length);

/**
 * The buttons of a document in their order. A decision can always be made and changed, whatever iPoštár says. The first button of a decided
 * one only tells the supplier, when the sender has to be answered or the earlier message failed. With `again` it can be
 * approved once more.
 */
export function offers(item: Document, view?: Answers, asksResponse = false, again = false): Act[] {
  const tells = (status: Status) => cameThroughPeppol(item, view) && maySend(item, view, status) && (asksResponse || failedToTell(item, view, status));
  switch (decisionOf(item)) {
    case ProviderApproval.Approved: return again || tells(Accepted) ? [Act.Approve, Act.Reject] : [Act.Reject];
    case ProviderApproval.Rejected: return tells(Rejected) ? [Act.Reject, Act.Approve] : [Act.Approve];
    default: return [Act.Approve, Act.Reject];
  }
}
