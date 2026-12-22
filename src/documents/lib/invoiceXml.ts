import type { Channel, Check, Delivery, InvoiceTarget, XmlMappingSummary } from "../../modules/einvoicing/api.ts";
import { transferConfirmed } from "../../modules/einvoicing/postman/model.ts";
import { SendingState, type InvoiceSending } from "../../modules/einvoicing/sending.ts";
import { validCorrection } from "../../modules/einvoicing/correction.ts";
import { hasFindings, permitsXml } from "../../modules/einvoicing/validation.ts";

export type InvoiceXmlReview = { channel: string; review_sha256: string };
export type InvoicePreview = { target: InvoiceTarget; check: Check };

export function invoiceRoot(dataJson: string): "Invoice" | "CreditNote" | undefined {
  let code: unknown;
  try { code = JSON.parse(dataJson)?.type; } catch { return; }
  switch (code) {
    case "381": case 381: return "CreditNote";
    case "380": case 380: case "384": case 384: return "Invoice";
  }
}

export function canCreateCreditNote(root: ReturnType<typeof invoiceRoot>, sending: InvoiceSending | null, delivery?: Delivery) {
  if (root !== "Invoice" || sending?.state !== SendingState.Sent) return false;
  return !sending.delivery_id || (!!delivery && delivery.id === sending.delivery_id
    && delivery.channel === sending.delivery_channel && transferConfirmed(delivery));
}

// Only suggest a route when the document and its mapping identify one channel.
// The server still validates the selected mapping and the resulting XML.
export function invoiceChannel(dataJson: string, table: string, channels: readonly Pick<Channel, "name" | "mapping" | "credit_note_mapping">[],
  mappings: readonly XmlMappingSummary[]) {
  const root = invoiceRoot(dataJson);
  if (!root || !table) return "";
  const matches = channels.filter(channel => mappings.some(mapping =>
    mapping.name === (root === "CreditNote" ? channel.credit_note_mapping : channel.mapping)
      && mapping.table_name === table && mapping.root_element === root));
  return matches.length === 1 ? matches[0].name : "";
}

export function invoiceTarget(profile: string, documentId: string, revision: number, channel: string): InvoiceTarget {
  return {
    profile_name: profile, channel,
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
  const sendable = issued && maySend && valid && !!check?.can_send && !check.already_sent;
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

export function invoiceDeliveryDetails(check: Check | null, error: string | null) {
  const findings = check && hasFindings(check)
    ? { issues: check.issues, provider_findings_omitted: check.provider_findings_omitted } : null;
  return findings ? { error, findings } : null;
}

export async function issueReviewedInvoice(
  target: InvoiceTarget,
  preview: InvoicePreview | null,
  issue: (review: InvoiceXmlReview) => Promise<void>,
  confirmed?: Check,
): Promise<"stale" | "issued"> {
  const check = currentInvoiceCheck(target, preview);
  if (!check || !invoiceAvailability(check, false, false, confirmed).canIssue) return "stale";
  await issue({ channel: target.channel, review_sha256: check.review_sha256 });
  return "issued";
}
