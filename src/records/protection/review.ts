import { parseRecordCommandError } from "../lib/recordCommandError.ts";
import type { protectionApi } from "./api";
import { Cause, Outcome, relevant, sameRecord, type ProtectedRecord } from "./model.ts";
import type { Prompt } from "./write";

export async function reviewProtection(prompt: Prompt, api: Pick<typeof protectionApi, "status" | "review">) {
  let { record, columns } = prompt;
  let newLine = prompt.kind === "insert";
  let stale = prompt.stale;
  const seen = new Set<string>();
  for (;;) {
    const status = await api.status(record);
    try {
      let review = await api.review(record, status.revision, columns, newLine);
      // The write may have reached a protected calculation outside the submitted fields.
      if (prompt.refused && columns.length && review.outcome === Outcome.Open) {
        const confirmable = review.reasons.filter(reason => reason.outcome === Outcome.EditOnce).flatMap(reason => reason.columns);
        columns = confirmable.length ? [...new Set([...columns, ...confirmable])] : [];
        review = await api.review(record, status.revision, columns, newLine);
      }
      const reasons = relevant(review.reasons, columns, newLine);
      const issue = reasons.find(reason => reason.cause === Cause.InvoiceIssued);
      const invoice = issue?.source ?? issue?.owner;
      if (review.outcome === Outcome.CreateCopy && invoice && !sameRecord(record, invoice)) {
        const key = JSON.stringify(invoice);
        if (seen.has(key)) throw { i18n_key: "msg-cannot-open-the-selected-record" };
        seen.add(key);
        record = invoice;
        columns = [];
        newLine = false;
        continue;
      }
      // A column on a posting can point to an undisclosed invoice in another table.
      const hiddenInvoice = review.outcome === Outcome.CreateCopy && !invoice && status.state !== "sealed"
        && (status.inherited || !!issue?.columns.length);
      const rootDelete = prompt.kind === "delete" && !status.ownerLinkColumn && !reasons.some(reason => reason.owner);
      return { record, revision: status.revision, review, reasons, stale, rootDelete, hiddenInvoice };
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
