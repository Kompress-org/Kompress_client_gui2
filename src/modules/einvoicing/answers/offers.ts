import type { ReceivedDocument } from "../api";
import { ProviderApproval } from "../postman/model";
import { Delivery, Reason, Status, stoppedBefore, tellings, type Answers, type Entry, type Submission } from "./model";

/** What a person can do with a received document. Each one has its own dialog. */
export const Act = { Approve: "approve", Ask: "ask", Reject: "reject", Tell: "tell" } as const;
export type Act = typeof Act[keyof typeof Act];
type Document = Pick<ReceivedDocument, "answer_summary" | "provider_approval" | "sender_participant_id" | "kind">;

const { Received, InProcess, Disputed, Conditional, Rejected, Accepted, Paid } = Status;
/** Table 3 of the Peppol Invoice Response, as `may_follow` of the server. */
const following: Record<Status, Status[]> = {
  [Received]: [InProcess, Disputed, Conditional, Rejected, Accepted, Paid],
  [InProcess]: [Disputed, Conditional, Rejected, Accepted, Paid],
  [Disputed]: [Disputed, Conditional, Rejected, Accepted, Paid],
  [Conditional]: [Rejected, Accepted, Paid],
  [Accepted]: [Paid], [Rejected]: [], [Paid]: [],
};

export function wentOut(entry: Entry) {
  return entry.delivery === Delivery.Sent || entry.delivery === Delivery.Queued || entry.delivery === Delivery.Sandbox;
}

/** Whether the postman told us the present state. Until then our own data say what is likely. */
export function isCurrent(view: Answers | undefined): view is Answers {
  return !!view && !stoppedBefore(view);
}

export function approvalOf(item: Document, view?: Answers) {
  return isCurrent(view) ? view.decision.approval : item.provider_approval;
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

/** The buttons of a document in their order. What is not possible any more is left out. */
export function offers(item: Document, mayAnswer: boolean, view?: Answers): Act[] {
  if (!mayAnswer || !item.answer_summary) return [];
  const approval = approvalOf(item, view);
  const may = (status: Status) => cameThroughPeppol(item, view) && maySend(item, view, status);
  const decide = approval === ProviderApproval.Unspecified ? may(Rejected) : mayDecide(item, view);
  const found = {
    [Act.Approve]: decide,
    [Act.Ask]: may(Disputed),
    [Act.Reject]: decide,
    [Act.Tell]: tellings(may, approval, item.kind).length > 0,
  };
  const order: Record<ProviderApproval, Act[]> = {
    [ProviderApproval.Pending]: [Act.Approve, Act.Ask, Act.Reject, Act.Tell],
    [ProviderApproval.Approved]: [Act.Ask, Act.Tell, Act.Reject],
    [ProviderApproval.Rejected]: [Act.Approve],
    [ProviderApproval.Unspecified]: [Act.Ask, Act.Reject, Act.Tell],
  };
  return order[approval].filter(act => found[act]);
}

/** After a question the invoice waits until the supplier explains it, unless somebody decided meanwhile. */
export function waitsForSupplier(item: Document) {
  const latest = item.answer_summary?.latest;
  return !!latest && latest.answer.status === Disputed && wentOut(latest)
    && (item.provider_approval === ProviderApproval.Pending || item.provider_approval === ProviderApproval.Unspecified);
}
