import { Code } from "@/shared/record-warnings/RecordWarnings";
import { CopyKind, CopyState, InboxView, ReceivedKind, type ReceivedDocument } from "../api";
import { ProviderApproval } from "../postman/model";

export const kindLabels: Record<ReceivedKind, string> = {
  [ReceivedKind.Unspecified]: "received-read-invoice", [ReceivedKind.Invoice]: "received-read-invoice",
  [ReceivedKind.CreditNote]: "received-read-credit-note", [ReceivedKind.SelfBilling]: "received-read-self-billing",
  [ReceivedKind.DebitNote]: "received-read-debit-note",
};

/** What a person has to know about a received document. Only the first that applies is shown, in the order of the views. */
export type RowState =
  /** With `changed` something in the own tables is not as it was at the decision. `left` counts what is linked when something is still open. */
  | { kind: "approved"; changed: boolean; left?: { done: number; total: number } }
  | { kind: "rejected"; changed: boolean }
  | { kind: "problem" }
  | { kind: "open"; done: number; total: number }
  /** Nothing is open, a person still has to decide. */
  | { kind: "ready"; linked: boolean }
  /** No year is chosen, so nobody can tell what is missing. */
  | { kind: "received" };

export const rowKey = ({ channel, id }: { channel: string; id: string }) => JSON.stringify([channel, id]);

/** Fetched and finished, but somebody deleted it from the received tables. The server gives no reason for it. */
export const isDeleted = (item: ReceivedDocument) => !item.not_fetched && item.settled && !item.import_error && !item.record_id;
/** Not fetched, not finished, refused by the received tables or deleted from them. */
export function hasProblem(item: ReceivedDocument) {
  return item.not_fetched || !item.settled || !!item.import_error || isDeleted(item);
}

/** What a person decided about the document. Whether iPoštár knows it already does not matter. */
export const decisionOf = ({ checklist }: Pick<ReceivedDocument, "checklist">) => checklist?.decision?.approval ?? ProviderApproval.Unspecified;
export const isApproved = (item: Pick<ReceivedDocument, "checklist">) => decisionOf(item) === ProviderApproval.Approved;
export const isRejected = (item: Pick<ReceivedDocument, "checklist">) => decisionOf(item) === ProviderApproval.Rejected;

export function rowState(item: ReceivedDocument, year: string): RowState {
  const { checklist } = item;
  const changed = !!checklist?.changed_since_decision;
  // Approving never needs the tables, but whoever looks at the list wants to know what is still missing there.
  if (isApproved(item)) return { kind: "approved", changed, ...year && checklist && checklist.done < checklist.total && { left: { done: checklist.done, total: checklist.total } } };
  if (isRejected(item)) return { kind: "rejected", changed: false };
  if (hasProblem(item)) return { kind: "problem" };
  if (!checklist || !year) return { kind: "received" };
  const { done, total } = checklist;
  return done < total ? { kind: "open", done, total } : { kind: "ready", linked: total > 0 };
}

/**
 * A credit note and a rejected invoice are not to be paid. The payment of an approved one is followed in the person's own tables, so
 * it is not called overdue here.
 */
export function isOverdue(item: ReceivedDocument, today: string) {
  return !!item.due_date && item.due_date < today && item.kind !== ReceivedKind.CreditNote && !isRejected(item) && !isApproved(item);
}

export const Label = { IbanChanged: "iban", SenderDiffers: "sender", Similar: "similar", NewSupplier: "supplier" } as const;
export type Label = typeof Label[keyof typeof Label];
/** The short labels of a row, the most serious first, each with the warnings that explain it. Any other note stands on the page. */
export function labels(item: ReceivedDocument) {
  const found = new Map<Label, ReceivedDocument["warnings"]>(Object.values(Label).map(label => [label, []]));
  for (const warning of item.warnings) {
    const code = warning.kind?.ProviderWarning?.code;
    if (code === Code.IbanChanged) found.get(Label.IbanChanged)!.push(warning);
    else if (code === Code.SenderMismatch) found.get(Label.SenderDiffers)!.push(warning);
    else if (code === Code.NewSupplier) found.get(Label.NewSupplier)!.push(warning);
    else if (warning.kind?.SimilarDocument) found.get(Label.Similar)!.push(warning);
  }
  return [...found].filter(([, warnings]) => warnings.length).map(([label, warnings]) => ({ label, warnings }));
}

/** Kept with us or still being copied. The server keeps trying and asks the postman when somebody wants it earlier. */
export function hasPdf({ copies }: Pick<ReceivedDocument, "copies">) {
  return copies.some(({ kind, state }) => kind === CopyKind.Pdf && (state === CopyState.Saved || state === CopyState.Waiting));
}

/** The page of one invoice. */
export function invoiceRoute({ channel, id }: { channel: string; id: string }) {
  return `/einvoicing/received?${new URLSearchParams({ channel, id })}`;
}

/** These views say what is missing in the tables of a year. */
export const needsYear = (view: InboxView) => view === InboxView.NotFinished || view === InboxView.ToApprove;
