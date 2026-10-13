export type XmlMappingSummary = { name: string; table_name: string; root_element: string };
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
export type Check = { xml: string; issues: Issue[]; due_date: string; can_send: boolean; already_sent: boolean };
/** As `DeliveryStatus` of einvoicing.proto. */
export const DeliveryStatus = { Accepted: 1, Rejected: 2, Failed: 3, Unconfirmed: 4 } as const;
export type Delivery = { id: number; channel: string; record_id: number; status: number; http_status: number; response: string; document_sha256: string; created_at: string; provider_document_id: string };
export type Sent = { check: Check | null; delivery: Delivery | null; archive_id: number | null };
export type Preset = { name: string; description: string; blueprint_json: string };
export type Provider = { name: string; protocol: number; endpoint: string; documentation_url: string; description: string; test_credentials: Record<string, string>; test_participant_id: string };
export type ChannelTest = { token_seconds: number; inbox_readable: boolean };
export type ReceivedDocument = {
  id: number; channel: string; provider_document_id: string; document_id: string; document_type_id: string; process_id: string;
  sender_participant_id: string; receiver_participant_id: string; xml_sha256: string; xml_bytes: number;
  record_id: number | null; import_error: string; archive_id: number | null; received_at: string; settled: boolean;
};
/** One page of received documents; `next_before_id` 0 means there are no older ones. */
export type ReceivedPage = { documents: ReceivedDocument[]; next_before_id: number };
export type Received = { documents: ReceivedDocument[]; failures: { provider_document_id: string; error: string }[] };

export function einvoicingApi(invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>) {
  return {
    xmlMappings: (profile_name: string) => invoke<{ mappings: XmlMappingSummary[] }>("xml_list_mappings", { payload: { profile_name } }).then(r => r.mappings),
    xmlExport: (profile_name: string, mapping_name: string, record_id: number) => invoke<{ xml: string }>("xml_export", { payload: { profile_name, mapping_name, record_id } }).then(r => r.xml),
    xmlImport: (profile_name: string, mapping_name: string, xml: string) => invoke<{ record_id: number }>("xml_import", { payload: { profile_name, mapping_name, xml } }),
    einvoicingFormats: () => invoke<{ formats: Format[] }>("einvoicing_list_formats", { payload: {} }).then(r => r.formats),
    einvoicingChannels: (profile_name: string) => invoke<{ channels: Channel[] }>("einvoicing_list_channels", { payload: { profile_name } }).then(r => r.channels),
    /** Header and credential values left empty keep the stored secret. */
    einvoicingPutChannel: (channel: Channel) => invoke<Channel>("einvoicing_put_channel", { payload: { channel } }),
    einvoicingDeleteChannel: (profile_name: string, name: string) => invoke<void>("einvoicing_delete_channel", { payload: { profile_name, name } }),
    einvoicingCheck: (profile_name: string, channel: string, record_id: number) => invoke<Check>("einvoicing_check", { payload: { profile_name, channel, record_id } }),
    einvoicingSend: (profile_name: string, channel: string, record_id: number, resend: boolean, archive: boolean) =>
      invoke<Sent>("einvoicing_send", { payload: { profile_name, channel, record_id, resend, archive } }),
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
}
