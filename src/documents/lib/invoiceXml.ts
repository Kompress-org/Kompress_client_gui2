import type { Check, InvoiceTarget, Sent } from "../../modules/einvoicing/api.ts";
import { validCorrection } from "../../modules/einvoicing/correction.ts";
import { hasFindings, permitsXml } from "../../modules/einvoicing/validation.ts";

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

export function invoiceAvailability(check: Check | null, issued: boolean, maySend = true, confirmed?: Check) {
  const valid = !!check?.xml && (issued || !!check.review_sha256) && permitsXml(check);
  const issuable = !issued && valid;
  const sendable = maySend && valid && !!check?.can_send && !check.already_sent;
  const canConfirm = (issuable || sendable) && validCorrection(check.correction);
  const reviewed = check?.correction === null || (canConfirm && check === confirmed);
  return {
    canConfirm,
    canIssue: issuable && reviewed,
    canSend: sendable && reviewed,
    showProviderCheck: sendable && check.requires_provider_validation,
    localOnly: issuable && !check.can_send,
  };
}

export function invoiceDeliveryDetails(issued: boolean, check: Check | null, error: string | null) {
  // A later Check only runs locally and cannot reproduce the provider's findings.
  const findings = check && hasFindings(check)
    ? { issues: check.issues, provider_findings_omitted: check.provider_findings_omitted } : null;
  if (!findings && (issued || error === null)) return null;
  return { title: issued ? "documents-xml-delivery-details" : "documents-xml-send-result", error, findings };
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
  const { canIssue, canSend } = invoiceAvailability(check, false, true, confirmed);
  if (!check || !canIssue || (send && !canSend)) return { kind: "stale" };
  await issue({ channel: target.channel, review_sha256: check.review_sha256 });
  if (!send) return { kind: "issued" };
  try {
    return { kind: "submitted", response: await send(target) };
  } catch (cause) {
    return { kind: "send_error", cause };
  }
}
