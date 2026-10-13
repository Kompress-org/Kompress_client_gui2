export type XmlMappingSummary = { name: string; table_name: string; root_element: string };
export type Format = { name: string; root_element: string };
export type Channel = { profile_name: string; name: string; format: string; mapping: string; endpoint: string; headers: Record<string, string> };
/** As `Severity` of einvoicing.proto. */
export const Severity = { Error: 1, Warning: 2 } as const;
export type Issue = { severity: number; path: string; message: string };
export type Check = { xml: string; issues: Issue[]; due_date: string; can_send: boolean; already_sent: boolean };
/** As `DeliveryStatus` of einvoicing.proto. */
export const DeliveryStatus = { Accepted: 1, Rejected: 2, Failed: 3 } as const;
export type Delivery = { id: number; channel: string; record_id: number; status: number; http_status: number; response: string; document_sha256: string; created_at: string };
export type Sent = { check: Check | null; delivery: Delivery | null; archive_id: number | null };
export type Preset = { name: string; description: string; blueprint_json: string };

export function einvoicingApi(invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>) {
  return {
    xmlMappings: (profile_name: string) => invoke<{ mappings: XmlMappingSummary[] }>("xml_list_mappings", { payload: { profile_name } }).then(r => r.mappings),
    xmlExport: (profile_name: string, mapping_name: string, record_id: number) => invoke<{ xml: string }>("xml_export", { payload: { profile_name, mapping_name, record_id } }).then(r => r.xml),
    xmlImport: (profile_name: string, mapping_name: string, xml: string) => invoke<{ record_id: number }>("xml_import", { payload: { profile_name, mapping_name, xml } }),
    einvoicingFormats: () => invoke<{ formats: Format[] }>("einvoicing_list_formats", { payload: {} }).then(r => r.formats),
    einvoicingChannels: (profile_name: string) => invoke<{ channels: Channel[] }>("einvoicing_list_channels", { payload: { profile_name } }).then(r => r.channels),
    /** Header values left empty keep the stored secret. */
    einvoicingPutChannel: (channel: Channel) => invoke<Channel>("einvoicing_put_channel", { payload: { channel } }),
    einvoicingDeleteChannel: (profile_name: string, name: string) => invoke<void>("einvoicing_delete_channel", { payload: { profile_name, name } }),
    einvoicingCheck: (profile_name: string, channel: string, record_id: number) => invoke<Check>("einvoicing_check", { payload: { profile_name, channel, record_id } }),
    einvoicingSend: (profile_name: string, channel: string, record_id: number, resend: boolean, archive: boolean) =>
      invoke<Sent>("einvoicing_send", { payload: { profile_name, channel, record_id, resend, archive } }),
    einvoicingDeliveries: (profile_name: string, channel: string, record_id = 0) =>
      invoke<{ deliveries: Delivery[] }>("einvoicing_list_deliveries", { payload: { profile_name, channel, record_id } }).then(r => r.deliveries),
    einvoicingPresets: () => invoke<{ presets: Preset[] }>("einvoicing_list_presets", { payload: {} }).then(r => r.presets),
  };
}
