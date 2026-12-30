import { parseRecordCommandError } from "../lib/recordCommandError";
import { protectionApi } from "./api";
import { Cause, Outcome, relevant, sameRecord, type ProtectedRecord } from "./model";
import type { Prompt } from "./write";

export async function reviewProtection(prompt: Prompt) {
  let { record, columns } = prompt;
  let stale = prompt.stale;
  for (;;) {
    const status = await protectionApi.status(record);
    try {
      const review = await protectionApi.review(record, status.revision, columns);
      const reasons = relevant(review.reasons, columns);
      const invoice = reasons.find(reason => reason.cause === Cause.InvoiceIssued)?.owner;
      if (review.outcome === Outcome.CreateCopy && invoice && !sameRecord(record, invoice)) {
        // A line's code cannot be used to copy its invoice.
        record = invoice;
        columns = [];
        continue;
      }
      const rootDelete = prompt.kind === "delete" && !status.ownerLinkColumn && !reasons.some(reason => reason.owner);
      return { record, revision: status.revision, review, reasons, stale, rootDelete };
    } catch (error) {
      if (stale || parseRecordCommandError(error)?.kind !== "protection-stale") throw error;
      stale = true;
    }
  }
}

export const causeText: Record<Cause, string> = {
  [Cause.Unspecified]: "protection-unknown",
  [Cause.ManualLock]: "protection-manual",
  [Cause.Retired]: "protection-retired",
  [Cause.TakenByRecord]: "protection-taken",
  [Cause.FilledFromRecord]: "protection-filled",
  [Cause.ConnectedDocumentIssued]: "protection-connected",
  [Cause.SalesDocument]: "protection-sale",
  [Cause.DocumentIssued]: "protection-document",
  [Cause.InvoiceIssued]: "protection-invoice",
  [Cause.DeliveryPending]: "protection-delivery",
  [Cause.PeriodClosed]: "protection-period",
  [Cause.SingleEntryPeriodClosed]: "protection-single",
  [Cause.BankMatch]: "protection-match",
  [Cause.InventoryResult]: "protection-inventory",
  [Cause.ProfileApproved]: "protection-approved",
};

export type Reviewed = Awaited<ReturnType<typeof reviewProtection>>;
export type OpenRecord = (record: ProtectedRecord) => void;
