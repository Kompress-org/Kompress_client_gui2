import { invoke } from "@/shared/api/transport";
import type { XmlMapping } from "./attachments";
import type { OfficialValidation } from "./local_validation/report";
import { RowFreezeState, type Severity } from "./validation";
import type { RecordDelivery } from "@/records/lib/lifecycle";
import type { DeliveryResolution, DeliveryStatus } from "./delivery";
import type { CellValue } from "@/modules/connect_tables/api";
import type { Channel, ChannelTest, DeliveryEvidence, DeliveryTracking, Protocol, Provider, ProviderApproval } from "./postman/model";
export { Protocol, type Channel, type ChannelTest, type Provider } from "./postman/model";
export { DeliveryStatus } from "./delivery";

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
export { RowFreezeState, Severity } from "./validation";
export type Issue = { severity: Severity; path: string; message: string };
/** Only one side is set for a row that was added or removed. */
export type SourceChange = { what: string; before: CellValue | null; after: CellValue | null; before_display: string; after_display: string };
export type SourceRecord = { profile: string; table: string; row: number; display: string };
export type Check = {
  freeze_state: typeof RowFreezeState[keyof typeof RowFreezeState]; delivery_state: RecordDelivery; delivery_reason: string;
  xml: string; xml_sha256: string; issues: Issue[]; due_date: string; can_send: boolean; already_sent: boolean;
  official_validation: OfficialValidation | null;
  requires_provider_validation: boolean; provider_findings_omitted: number;
  /** What changed in the record since the invoice was made from it. */
  source_changes: SourceChange[]; source_changes_sha256: string; source_record: SourceRecord | null;
};
export const DraftKind = { CreditNote: 1, Correction: 2 } as const;
export type DraftKind = typeof DraftKind[keyof typeof DraftKind];
export type Delivery = {
  draft_kinds: DraftKind[];
  id: string; channel: string; record_id: string; status: DeliveryStatus; http_status: number; response: string;
  document_sha256: string; created_at: string; provider_document_id: string;
  archive_id: string | null; retried: boolean; can_reconcile: boolean;
  protocol: Protocol; submission_origin: string; submission_key: string; tracking: DeliveryTracking | null;
  reconciliation: { previous_status: DeliveryStatus; evidence: string; decided_at: string; decided_by: string } | null;
};
export type Sent = { check: Check | null; delivery: Delivery | null; archive_id: string | null };
export type Preset = { name: string; description: string; blueprint_json: string };
export const XmlLinkMiss = { None: 1, Several: 2 } as const;
export type XmlLinkMiss = typeof XmlLinkMiss[keyof typeof XmlLinkMiss];
export type ReceivedDocument = {
  id: string; provider_document_id: string; document_id: string; sender_participant_id: string;
  received_at: string; provider_approval: ProviderApproval; settled: boolean; archive_id: string | null;
  record_id: string | null; import_error: string;
  unfilled_links: { table: string; row_id: string; link_column: string; reason: XmlLinkMiss }[];
};
/** One page of received documents; `next_before_id` 0 means there are no older ones. */
export type ReceivedPage = { documents: ReceivedDocument[]; next_before_id: string };
export type Received = { documents: ReceivedDocument[]; failures: { provider_document_id: string; error: string }[]; has_more: boolean };

export const einvoicingApi = {
  xmlMapping: (profile_name: string, name: string) => invoke<XmlMapping>("xml_get_mapping", { payload: { profile_name, name } }),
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
  /** An outdated invoice is sent only with the digest of the changes the person saw. */
  einvoicingSend: (profile_name: string, channel: string, record_id: number, xml_sha256: string, source_changes_sha256: string) =>
    invoke<Sent>("einvoicing_send", { payload: { profile_name, channel, record_id, xml_sha256, source_changes_sha256 } }),
  einvoicingDeliveries: (profile_name: string, channel: string, record_id = 0) =>
    invoke<{ deliveries: Delivery[] }>("einvoicing_list_deliveries", { payload: { profile_name, channel, record_id } }).then(r => r.deliveries),
  deliveryEvidence: (profileName: string, deliveryId: string) =>
    invoke<DeliveryEvidence>("einvoicing_get_delivery_evidence", { profileName, deliveryId }),
  reconcileDelivery: (profile_name: string, delivery: Delivery, resolution: DeliveryResolution, evidence: string, provider_document_id: string) =>
    invoke<Delivery>("einvoicing_reconcile_delivery", { payload: {
      profile_name, delivery_id: delivery.id, document_sha256: delivery.document_sha256,
      expected_status: delivery.status, resolution, evidence, provider_document_id,
    } }),
  einvoicingPresets: () => invoke<{ presets: Preset[] }>("einvoicing_list_presets", { payload: {} }).then(r => r.presets),
  einvoicingProviders: () => invoke<{ providers: Provider[] }>("einvoicing_list_providers", { payload: {} }).then(r => r.providers),
  einvoicingTestChannel: (profile_name: string, channel: string) => invoke<ChannelTest>("einvoicing_test_channel", { payload: { profile_name, channel } }),
  createDraft: (profileName: string, deliveryId: string, kind: DraftKind, operationId: string) =>
    invoke<{ record_id: string }>("einvoicing_create_draft", { profileName, deliveryId, kind, operationId }),
  einvoicingReceive: (profile_name: string, channel: string) => invoke<Received>("einvoicing_receive", { payload: { profile_name, channel } }),
  einvoicingReceived: (profileName: string, channel: string, beforeId = "0") =>
    invoke<ReceivedPage>("einvoicing_list_received", { profileName, channel, beforeId }),
  importAgain: (target: { profile_name: string; channel: string; id: string }) =>
    invoke<ReceivedDocument>("einvoicing_import_again", { target }),
  receivedDetail: (target: { profile_name: string; channel: string; id: string }) =>
    invoke<{ xml: string }>("einvoicing_get_received", { target }),
};
