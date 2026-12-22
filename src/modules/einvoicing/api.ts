import type { InvoiceCorrection } from "./correction";
import { invoke } from "@/shared/api/transport";
import type { OfficialValidation } from "./local_validation/report";
import type { Severity } from "./validation";
import type { DeliveryResolution, DeliveryStatus } from "./delivery";
import type { InvoiceRevision, InvoiceSending, SendingState } from "./sending";
import type { DocumentSnapshot } from "@/documents/lib/documentSnapshot";
import type { Channel, ChannelTest, DeliveryEvidence, DeliveryTracking, Protocol, Provider } from "./postman/model";
export { Protocol, type Channel, type ChannelTest, type Provider } from "./postman/model";
export { DeliveryStatus } from "./delivery";
import type { ReceivedDecision, ReceivedDetail, ReceivedDocument, ReceivedHistoryPage, ReceivedJournal, ReceivedJournalPreview,
  ReceivedReview, ReceivedTarget } from "./receivedInvoice";

export type XmlMappingSummary = { name: string; table_name: string; root_element: string };
/** As `XmlImportOutcome` of xml.proto. */
export const XmlImportOutcome = { Exact: 1, Partial: 2, Rejected: 3 } as const;
/** As `XmlImportProblemKind` of xml.proto. */
export const XmlImportProblemKind = { Unmapped: 1, Differs: 2 } as const;
export type XmlImportProblem = { path: string; value: string; kind: number; expected: string };
/** A document kept by an import; `problems` lists the first of `problem_count`. */
export type XmlImport = {
  id: number; mapping_name: string; table_name: string; outcome: number; record_id: number | null;
  problems: XmlImportProblem[]; problem_count: number; error: string; needs_revision: boolean; imported_at: string; revised_at: string;
};
export type ImportedXmlRecord = { record_id: number; tables: { table_name: string; inserted_ids: number[] }[] };
/** `record` is null when the document was rejected; the document is kept either way. */
export type XmlImported = { import: XmlImport | null; record: ImportedXmlRecord | null };
/** One page of kept documents; `next_before_id` 0 means there are no older ones. */
export type XmlImportPage = { imports: XmlImport[]; next_before_id: number };
export type Format = { name: string; root_element: string };
export { Severity } from "./validation";
export type Issue = { severity: Severity; path: string; message: string };
export type InvoiceTarget = {
  profile_name: string;
  channel: string;
  record_id: 0;
  document_revision: { profile_name: string; document_id: string; expected_version_number: number };
};
export type Check = {
  xml: string; issues: Issue[]; due_date: string; can_send: boolean; already_sent: boolean; review_sha256: string;
  correction: InvoiceCorrection | null;
  official_validation: OfficialValidation | null; issued_official_validation: OfficialValidation | null;
  requires_provider_validation: boolean; provider_findings_omitted: number;
  /** For a draft: the state it would have once issued. 0 for a standalone record. */
  sending_state: SendingState | 0;
};
/** `next` is null when no more invoices need action. */
export type NeedingActionPage = { invoices: { sending: InvoiceSending; document: DocumentSnapshot }[]; next: InvoiceRevision | null };
export type Delivery = {
  id: string; channel: string; record_id: string; status: DeliveryStatus; http_status: number; response: string;
  document_sha256: string; created_at: string; provider_document_id: string;
  document_revision: InvoiceTarget["document_revision"] | null;
  archive_requested: boolean; archive_id: string | null; retried: boolean; can_reconcile: boolean;
  protocol: Protocol; submission_origin: string; submission_key: string; tracking: DeliveryTracking | null;
  reconciliation: { previous_status: DeliveryStatus; evidence: string; decided_at: string; decided_by: string; contradicted: boolean } | null;
};
export type Sent = { check: Check | null; delivery: Delivery | null; archive_id: string | null };
export type Preset = { name: string; description: string; blueprint_json: string };
/** One page of received documents; `next_before_id` 0 means there are no older ones. */
export type ReceivedPage = { documents: ReceivedDocument[]; next_before_id: string };
export type Received = { documents: ReceivedDocument[]; failures: { provider_document_id: string; error: string }[]; has_more: boolean };

type DeliveryListener = (profile: string, channel: string) => void;
const deliveryListeners = new Set<DeliveryListener>();

export function onDeliveryChange(listener: DeliveryListener) {
  deliveryListeners.add(listener);
  return () => { deliveryListeners.delete(listener); };
}

function deliveryChanged(profile: string, channel: string) {
  for (const listener of deliveryListeners) listener(profile, channel);
}

export const einvoicingApi = {
  xmlMappings: (profile_name: string) => invoke<{ mappings: XmlMappingSummary[] }>("xml_list_mappings", { payload: { profile_name } }).then(r => r.mappings),
  xmlExport: (profile_name: string, mapping_name: string, record_id: number) => invoke<{ xml: string }>("xml_export", { payload: { profile_name, mapping_name, record_id } }).then(r => r.xml),
  xmlImport: (profile_name: string, mapping_name: string, xml: string) => invoke<XmlImported>("xml_import", { payload: { profile_name, mapping_name, xml } }),
  xmlImports: (profile_name: string, table_name: string, needs_revision: boolean, before_id = 0) =>
    invoke<XmlImportPage>("xml_list_imports", { payload: { profile_name, table_name, needs_revision, page_size: 0, before_id } }),
  xmlImportXml: (profile_name: string, id: number) =>
    invoke<{ import: XmlImport | null; xml: string }>("xml_get_import", { payload: { profile_name, id } }).then(r => r.xml),
  xmlReviseImport: (profile_name: string, id: number) => invoke<XmlImport>("xml_revise_import", { payload: { profile_name, id } }),
  einvoicingFormats: () => invoke<{ formats: Format[] }>("einvoicing_list_formats", { payload: {} }).then(r => r.formats),
  einvoicingChannels: (profile_name: string) => invoke<{ channels: Channel[] }>("einvoicing_list_channels", { payload: { profile_name } }).then(r => r.channels),
  /** Header and credential values left empty keep the stored secret. */
  einvoicingPutChannel: (channel: Channel) => invoke<Channel>("einvoicing_put_channel", { payload: { channel } }),
  einvoicingDeleteChannel: (profile_name: string, name: string) => invoke<void>("einvoicing_delete_channel", { payload: { profile_name, name } }),
  einvoicingCheck: (profile_name: string, channel: string, record_id: number) => invoke<Check>("einvoicing_check", { payload: { profile_name, channel, record_id } }),
  einvoicingSend: (profile_name: string, channel: string, record_id: number, resend: boolean, archive: boolean, correction_review_sha256: string) =>
    invoke<Sent>("einvoicing_send", { payload: { profile_name, channel, record_id, resend, archive, correction_review_sha256 } }),
  checkRevision: (target: InvoiceTarget) => invoke<Check>("einvoicing_check", { payload: target }),
  sendRevision: (target: InvoiceTarget, archive: boolean) =>
    invoke<Sent>("einvoicing_send", { payload: { ...target, resend: false, archive, correction_review_sha256: "" } })
      .finally(() => deliveryChanged(target.profile_name, target.channel)),
  einvoicingDeliveries: (profile_name: string, channel: string, record_id = 0) =>
    invoke<{ deliveries: Delivery[] }>("einvoicing_list_deliveries", { payload: { profile_name, channel, record_id } }).then(r => r.deliveries),
  invoiceSendings: (profileName: string, documentRevisions: InvoiceRevision[]) =>
    invoke<{ sendings: InvoiceSending[] }>("einvoicing_list_invoice_sendings", { profileName, documentRevisions }).then(r => r.sendings),
  /** `pageSize` 0 uses the server's default. */
  invoicesNeedingAction: (profileName: string, sourceTableName: string | null, after: InvoiceRevision | null, pageSize = 0) =>
    invoke<NeedingActionPage>("einvoicing_list_invoices_needing_action", { profileName, sourceTableName, after, pageSize }),
  syncDelivery: (profileName: string, deliveryId: string) =>
    invoke<Delivery>("einvoicing_sync_delivery", { profileName, deliveryId }).then(delivery => {
      deliveryChanged(profileName, delivery.channel);
      return delivery;
    }),
  deliveryEvidence: (profileName: string, deliveryId: string) =>
    invoke<DeliveryEvidence>("einvoicing_get_delivery_evidence", { profileName, deliveryId }),
  archiveDelivery: (profileName: string, deliveryId: string) =>
    invoke<{ archive_id: string; already_archived: boolean }>("einvoicing_archive_delivery", { profileName, deliveryId }),
  reconcileDelivery: (profile_name: string, delivery: Delivery, resolution: DeliveryResolution, evidence: string, provider_document_id: string) =>
    invoke<Delivery>("einvoicing_reconcile_delivery", { payload: {
      profile_name, delivery_id: delivery.id, document_sha256: delivery.document_sha256,
      expected_status: delivery.status, resolution, evidence, provider_document_id,
    } }).finally(() => deliveryChanged(profile_name, delivery.channel)),
  einvoicingPresets: () => invoke<{ presets: Preset[] }>("einvoicing_list_presets", { payload: {} }).then(r => r.presets),
  einvoicingProviders: () => invoke<{ providers: Provider[] }>("einvoicing_list_providers", { payload: {} }).then(r => r.providers),
  einvoicingTestChannel: (profile_name: string, channel: string) => invoke<ChannelTest>("einvoicing_test_channel", { payload: { profile_name, channel } }),
  einvoicingReceive: (profile_name: string, channel: string, archive: boolean) => invoke<Received>("einvoicing_receive", { payload: { profile_name, channel, archive } }),
  einvoicingReceived: (profileName: string, channel: string, beforeId = "0") =>
    invoke<ReceivedPage>("einvoicing_list_received", { profileName, channel, beforeId }),
  receivedDetail: (target: ReceivedTarget) =>
    invoke<ReceivedDetail>("einvoicing_get_received", { target }),
  receivedHistory: (target: ReceivedTarget, beforeRevision = "0") =>
    invoke<ReceivedHistoryPage>("einvoicing_list_received_history", { target, beforeRevision }),
  recheckReceived: (target: ReceivedReview) =>
    invoke<ReceivedDocument>("einvoicing_recheck_received", { target }),
  withdrawReceived: (target: ReceivedReview, reason: string) =>
    invoke<ReceivedDocument>("einvoicing_withdraw_received_decision", { target, reason }),
  closeReceived: (target: ReceivedReview, reason: string, confirmNoImpact: boolean) =>
    invoke<ReceivedDocument>("einvoicing_close_received_without_posting", { target, reason, confirmNoImpact }),
  decideReceived: (target: ReceivedReview, decision: ReceivedDecision, reason: string,
    acknowledgeVatRounding: boolean, acknowledgeCalculationWarning: boolean,
    acknowledgePaymentChange: boolean, replacesPaymentCorrectionId: string | null) =>
    invoke<ReceivedDocument>("einvoicing_decide_received", { target, decision, reason,
      acknowledgeVatRounding, acknowledgeCalculationWarning, acknowledgePaymentChange, replacesPaymentCorrectionId }),
  previewReceivedJournal: (target: ReceivedReview, journal: ReceivedJournal) =>
    invoke<ReceivedJournalPreview>("einvoicing_preview_received_journal", { target, journal }),
  createReceivedJournal: (target: ReceivedReview, journal: ReceivedJournal,
    acknowledgeVatRounding: boolean, acknowledgeCalculationWarning: boolean) =>
    invoke<ReceivedDocument>("einvoicing_create_received_journal", { target, journal,
      acknowledgeVatRounding, acknowledgeCalculationWarning }),
};
