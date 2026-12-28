import type { Connection } from "@/modules/connect_tables/api";
import type { SourceState } from "@/modules/connect_tables/review/sourceState";
import type { SourceReview } from "@/modules/connect_tables/review/useSourceReviews";
import { Code } from "@/shared/record-warnings/RecordWarnings";
import { Delivery, Status, wentOut } from "../answers/model";
import { CopyKind, CopyState, InboxView, ReceivedKind, type Channel, type ReceivedDocument } from "../api";
import { ProviderApproval, ProviderCapability } from "../postman/model";

export const kindLabels: Record<ReceivedKind, string> = {
  [ReceivedKind.Unspecified]: "received-read-invoice", [ReceivedKind.Invoice]: "received-read-invoice",
  [ReceivedKind.CreditNote]: "received-read-credit-note", [ReceivedKind.SelfBilling]: "received-read-self-billing",
};

/** What a person has to know about a received document. Only the first that applies is shown. */
export type RowState =
  | { kind: "problem" }
  | { kind: "rejected" }
  | { kind: "approve" }
  /** `year` is another one the document belongs to or is already in. */
  | { kind: "import"; year: string }
  | { kind: "partial"; part: number; total: number }
  | { kind: "imported"; year: string }
  /** Nothing waits for the person here, or no connection takes the document into the person's own tables. */
  | { kind: "approved" }
  | { kind: "received" };

/** How far the document is in the person's own tables. */
export type Taken = { connection: Connection; state: SourceState };

export const rowKey = ({ channel, id }: { channel: string; id: string }) => JSON.stringify([channel, id]);

/** Not fetched, not finished or refused by the received tables. As the server's `INBOX_VIEW_PROBLEM`. */
export function hasProblem(item: ReceivedDocument) {
  return item.not_fetched || !item.settled || !!item.import_error;
}

/**
 * Rejected by the decision or by a message that went out or waits to. Without an approval at the account also by one that nobody could
 * deliver. As the server's `INBOX_VIEW_REJECTED`, which marks only documents with a record by a warning.
 */
export function isRejected({ provider_approval, answer_summary, warnings }: ReceivedDocument) {
  if (provider_approval === ProviderApproval.Rejected || warnings.some(warning => warning.kind?.RejectedDocument)) return true;
  const latest = answer_summary?.latest;
  return latest?.answer.status === Status.Rejected && (wentOut(latest)
    || provider_approval === ProviderApproval.Unspecified && (latest.delivery === Delivery.NotSupported || latest.delivery === Delivery.NotPeppol));
}

export function waitsForApproval(item: ReceivedDocument) {
  return !item.not_fetched && item.provider_approval === ProviderApproval.Pending && !isRejected(item);
}

/** Whether a view holds a document that waits for the import. */
export function holds(view: InboxView, item: ReceivedDocument) {
  switch (view) {
    case InboxView.All: case InboxView.ToImport: return true;
    case InboxView.ToApprove: return waitsForApproval(item);
    case InboxView.Rejected: return isRejected(item);
    case InboxView.Problem: return hasProblem(item);
  }
}

/** A connection that still waits for the document speaks first. Missing when none of them takes it. */
export function takenOf(item: ReceivedDocument, reviews: SourceReview[]): Taken | undefined {
  const found = reviews.flatMap(({ connection, states }): Taken[] => {
    const state = item.record_id ? states.get(item.record_id) : undefined;
    return state && state.kind !== "unavailable" ? [{ connection, state }] : [];
  });
  return found.find(({ state }) => state.kind === "waiting" || state.kind === "partial") ?? found[0];
}

export function rowState(item: ReceivedDocument, taken?: Taken): RowState {
  if (hasProblem(item)) return { kind: "problem" };
  if (isRejected(item)) return { kind: "rejected" };
  if (waitsForApproval(item)) return { kind: "approve" };
  switch (taken?.state.kind) {
    case "waiting": return { kind: "import", year: taken.state.year ?? "" };
    case "partial": return { kind: "partial", part: taken.state.part, total: taken.state.total };
    case "done": return { kind: "imported", year: "" };
    case "takenBy": return { kind: "imported", year: taken.state.year };
    case undefined: return { kind: item.provider_approval === ProviderApproval.Approved ? "approved" : "received" };
  }
}

/** Whether a year has the whole document in its own tables. */
export const isImported = (taken?: Taken) => taken?.state.kind === "done" || taken?.state.kind === "takenBy";

/**
 * A credit note and a rejected invoice are not to be paid. Whether the others are paid is not known here, so an imported one
 * is never called overdue. Its payment is followed in the person's own tables.
 */
export function isOverdue(item: ReceivedDocument, today: string, imported: boolean) {
  return !imported && !!item.due_date && item.due_date < today && item.kind !== ReceivedKind.CreditNote && !isRejected(item);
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

export const PdfAccess = { Saved: "saved", Ask: "ask", None: "none" } as const;
export type PdfAccess = typeof PdfAccess[keyof typeof PdfAccess];

/** A saved PDF opens without the postman. Otherwise it is asked, as long as it may have one. */
export function pdfAccess(item: ReceivedDocument, channel?: Channel): PdfAccess {
  if (item.not_fetched) return PdfAccess.None;
  const copy = item.copies.find(({ kind }) => kind === CopyKind.Pdf)?.state;
  if (copy === CopyState.Saved) return PdfAccess.Saved;
  if (copy === CopyState.Unavailable) return PdfAccess.None;
  return copy === CopyState.Waiting || channel?.capabilities?.includes(ProviderCapability.Pdf) ? PdfAccess.Ask : PdfAccess.None;
}

/** The year in whose tables the document is or belongs. Empty for the one the person works in. */
export function yearOf(taken?: Taken) {
  return taken && (taken.state.kind === "takenBy" || taken.state.kind === "waiting") && taken.state.year || "";
}

/** The page of one invoice. With `year` it is opened there without leaving the year the person works in. */
export function importRoute({ channel, id }: { channel: string; id: string }, year = "") {
  return `/einvoicing/import?${new URLSearchParams({ channel, id, ...year && { year } })}`;
}
