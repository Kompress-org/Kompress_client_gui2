import { invoke } from "@/shared/api/transport";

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
/** As `Protocol` of einvoicing.proto. */
export const Protocol = { HttpPost: 1, SapiSk: 2 } as const;
/** The credentials each protocol signs in with, as the server requires them. */
export const protocolCredentials: Record<number, string[]> = { [Protocol.HttpPost]: [], [Protocol.SapiSk]: ["client_id", "client_secret"] };
export type Channel = {
  profile_name: string; name: string; format: string; mapping: string; endpoint: string; headers: Record<string, string>;
  protocol: number; credentials: Record<string, string>; participant_id: string; inbound_mapping: string;
};
/** As `Severity` of einvoicing.proto. */
export const Severity = { Error: 1, Warning: 2 } as const;
export type Issue = { severity: number; path: string; message: string };
export type InvoiceTarget = {
  profile_name: string;
  channel: string;
  record_id: 0;
  document_revision: { profile_name: string; document_id: string; expected_version_number: number };
};
export type Check = { xml: string; issues: Issue[]; due_date: string; can_send: boolean; already_sent: boolean; review_sha256: string };
/** As `DeliveryStatus` of einvoicing.proto. */
export const DeliveryStatus = { Accepted: 1, Rejected: 2, Failed: 3, Unconfirmed: 4, Pending: 5 } as const;
export type Delivery = {
  id: string; channel: string; record_id: string; status: number; http_status: number; response: string;
  document_sha256: string; created_at: string; provider_document_id: string;
  document_revision: InvoiceTarget["document_revision"] | null;
};
export type Sent = { check: Check | null; delivery: Delivery | null; archive_id: number | null };
export type Preset = { name: string; description: string; blueprint_json: string };
export type Provider = { name: string; protocol: number; endpoint: string; documentation_url: string; description: string; test_credentials: Record<string, string>; test_participant_id: string };
export type ChannelTest = { token_seconds: number; inbox_readable: boolean };
export type ReceivedDocument = {
  id: number; channel: string; provider_document_id: string; document_id: string; document_type_id: string; process_id: string;
  sender_participant_id: string; receiver_participant_id: string; xml_sha256: string; xml_bytes: number;
  record_id: number | null; import_error: string; archive_id: number | null; received_at: string; settled: boolean;
  import_id: number | null; problem_count: number;
};
/** One page of received documents; `next_before_id` 0 means there are no older ones. */
export type ReceivedPage = { documents: ReceivedDocument[]; next_before_id: number };
export type Received = { documents: ReceivedDocument[]; failures: { provider_document_id: string; error: string }[] };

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
  einvoicingSend: (profile_name: string, channel: string, record_id: number, resend: boolean, archive: boolean) =>
    invoke<Sent>("einvoicing_send", { payload: { profile_name, channel, record_id, resend, archive } }),
  checkRevision: (target: InvoiceTarget) => invoke<Check>("einvoicing_check", { payload: target }),
  sendRevision: (target: InvoiceTarget, archive: boolean) =>
    invoke<Sent>("einvoicing_send", { payload: { ...target, resend: false, archive } }),
  einvoicingDeliveries: (profile_name: string, channel: string, record_id = 0) =>
    invoke<{ deliveries: Delivery[] }>("einvoicing_list_deliveries", { payload: { profile_name, channel, record_id } }).then(r => r.deliveries),
  einvoicingPresets: () => invoke<{ presets: Preset[] }>("einvoicing_list_presets", { payload: {} }).then(r => r.presets),
  einvoicingProviders: () => invoke<{ providers: Provider[] }>("einvoicing_list_providers", { payload: {} }).then(r => r.providers),
  einvoicingTestChannel: (profile_name: string, channel: string) => invoke<ChannelTest>("einvoicing_test_channel", { payload: { profile_name, channel } }),
  einvoicingReceive: (profile_name: string, channel: string, archive: boolean) => invoke<Received>("einvoicing_receive", { payload: { profile_name, channel, archive } }),
  einvoicingReceived: (profile_name: string, channel: string, before_id = 0) =>
    invoke<ReceivedPage>("einvoicing_list_received", { payload: { profile_name, channel, page_size: 0, before_id } }),
  einvoicingReceivedXml: (profile_name: string, channel: string, id: number) =>
    invoke<{ xml: string }>("einvoicing_get_received", { payload: { profile_name, channel, id } }).then(r => r.xml),
};
