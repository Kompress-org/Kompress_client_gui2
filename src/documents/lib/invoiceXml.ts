import type { Check, InvoiceTarget, Sent } from "../../modules/einvoicing/api.ts";
import { validCorrection } from "../../modules/einvoicing/correction.ts";
import { permitsXml } from "../../modules/einvoicing/officialValidation.ts";

export type InvoiceXmlReview = { channel: string; review_sha256: string };
export type InvoicePreview = { target: InvoiceTarget; check: Check };

export function invoiceTarget(profile: string, documentId: string, revision: number, channel: string): InvoiceTarget {
  return {
    profile_name: profile, channel, record_id: 0,
    document_revision: { profile_name: profile, document_id: documentId, expected_version_number: revision },
  };
}

export function currentInvoiceCheck(target: InvoiceTarget, preview: InvoicePreview | null) {
  if (!preview || !target.channel || preview.target.channel !== target.channel
    || preview.target.profile_name !== target.profile_name
    || preview.target.document_revision.profile_name !== target.profile_name
    || preview.target.document_revision.document_id !== target.document_revision.document_id
    || preview.target.document_revision.expected_version_number !== target.document_revision.expected_version_number) return null;
  return preview.check;
}

export function invoiceAvailability(check: Check | null, issued: boolean, confirmed?: Check) {
  const valid = !!check?.xml && (issued || !!check.review_sha256) && permitsXml(check);
  const reviewed = check?.correction === null || (check === confirmed && validCorrection(check.correction));
  return {
    canIssue: !issued && valid && reviewed,
    canSend: valid && reviewed && !!check?.can_send && !check.already_sent,
    localOnly: valid && !issued && !check?.can_send,
  };
}

export type InvoiceResult =
  | { kind: "stale" }
  | { kind: "issued" }
  | { kind: "submitted"; response: Sent }
  | { kind: "send_error"; cause: unknown };

// Keep the exact revision through both operations. After issuance, only delivery can fail.
export async function issueReviewedInvoice(
  target: InvoiceTarget,
  preview: InvoicePreview | null,
  issue: (review: InvoiceXmlReview) => Promise<void>,
  send?: (issued: InvoiceTarget) => Promise<Sent>,
  confirmed?: Check,
): Promise<InvoiceResult> {
  const check = currentInvoiceCheck(target, preview);
  const { canIssue, canSend } = invoiceAvailability(check, false, confirmed);
  if (!check || !canIssue || (send && !canSend)) return { kind: "stale" };
  await issue({ channel: target.channel, review_sha256: check.review_sha256 });
  if (!send) return { kind: "issued" };
  try {
    return { kind: "submitted", response: await send(target) };
  } catch (cause) {
    return { kind: "send_error", cause };
  }
}
