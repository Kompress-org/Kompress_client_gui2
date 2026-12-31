import { parseRecordCommandError } from "../lib/recordCommandError.ts";
import type { protectionApi } from "./api";
import { Cause, Outcome, applies, sameRecord, type ProtectedRecord } from "./model.ts";
import type { Prompt } from "./questions.ts";

export async function reviewProtection(prompt: Prompt, api: Pick<typeof protectionApi, "status" | "review">, stale = false) {
  let { record, intent, owner } = prompt;
  const seen = new Set<string>();
  for (;;) {
    const status = await api.status(record);
    try {
      const other = status.unlock && !status.unlock.byYou ? status.unlock : null;
      const review = other ? { reasons: status.protections, confirmation: null } : await api.review(record, status.revision);
      const relevant = review.reasons.filter(reason => applies(reason, intent));
      if (!relevant.length && !other && owner) {
        record = owner;
        intent = { kind: "insert" };
        owner = undefined;
        continue;
      }
      // A calculated column can be what the lock refused.
      const reasons = !relevant.length && prompt.refused ? review.reasons : relevant;
      const outcome = other ? undefined : reasons[0]?.outcome;
      const issue = reasons.find(reason => reason.cause === Cause.InvoiceIssued);
      const invoice = issue?.source ?? issue?.owner;
      if (outcome === Outcome.CreateCopy && invoice && !sameRecord(record, invoice)) {
        const key = JSON.stringify(invoice);
        if (seen.has(key)) throw { i18n_key: "msg-cannot-open-the-selected-record" };
        seen.add(key);
        record = invoice;
        intent = { kind: "update", columns: [] };
        continue;
      }
      const hiddenInvoice = outcome === Outcome.CreateCopy && !invoice && status.state !== "sealed"
        && (status.inherited || !!issue?.columns.length);
      return { record, status: { ...status, protections: review.reasons }, revision: status.revision,
        review, outcome, reasons, stale, hiddenInvoice, other };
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
export type OpenRecord = (record: ProtectedRecord) => Promise<void>;
