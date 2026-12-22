import type { Delivery } from "../api.ts";
import { DeliveryStatus } from "../delivery.ts";

/** As declared in einvoicing.proto. */
export const Protocol = { HttpPost: 1, SapiSk: 2, Ipostar: 3 } as const;
export type Protocol = typeof Protocol[keyof typeof Protocol];
export const ProviderCapability = { Send: 1, Receive: 2, Validate: 3, Track: 4, Evidence: 5, Receipt: 6 } as const;
export type ProviderCapability = typeof ProviderCapability[keyof typeof ProviderCapability];
export const ProviderEnvironment = { Unspecified: 0, Sandbox: 1, Production: 2 } as const;
export type ProviderEnvironment = typeof ProviderEnvironment[keyof typeof ProviderEnvironment];
export const TransferStatus = { Unspecified: 0, Queued: 1, Sending: 2, Sent: 3, Failed: 4, Issued: 5 } as const;
export type TransferStatus = typeof TransferStatus[keyof typeof TransferStatus];
export const MlsStatus = { Unspecified: 0, Accepted: 1, Rejected: 2, Simulated: 3 } as const;
export type MlsStatus = typeof MlsStatus[keyof typeof MlsStatus];
export const ProviderApproval = { Unspecified: 0, Pending: 1, Approved: 2, Rejected: 3 } as const;
export type ProviderApproval = typeof ProviderApproval[keyof typeof ProviderApproval];

export type Channel = {
  profile_name: string; name: string; format: string; mapping: string; endpoint: string; headers: Record<string, string>;
  credit_note_format: string; credit_note_mapping: string;
  protocol: Protocol; credentials: Record<string, string>; participant_id: string; disabled: boolean;
};
export type Provider = {
  name: string; protocol: Protocol; endpoint: string; documentation_url: string; description: string;
  test_credentials: Record<string, string>; test_participant_id: string;
  credential_names: string[]; capabilities: ProviderCapability[];
};
export type ChannelTest = {
  token_seconds: number; inbox_readable: boolean; environment: ProviderEnvironment;
  company_name: string; company_id: string; participant_id: string;
};
export type DeliveryTracking = {
  transfer: TransferStatus; mls: MlsStatus; environment: ProviderEnvironment;
  failure: string; mls_reason: string; mls_at: string; synced_at: string;
  has_evidence: boolean; has_receipt: boolean; receipt_received: boolean | null;
};
export type DeliveryEvidence = { history: DeliveryTracking[]; evidence_json: string; receipt_xml: number[] };

export const capabilityLabels: Record<ProviderCapability, string> = {
  [ProviderCapability.Send]: "einvoicing-send",
  [ProviderCapability.Receive]: "postman-receive",
  [ProviderCapability.Validate]: "postman-validate",
  [ProviderCapability.Track]: "postman-track",
  [ProviderCapability.Evidence]: "postman-evidence",
  [ProviderCapability.Receipt]: "postman-receipt",
};
export const environmentLabels: Record<ProviderEnvironment, string> = {
  [ProviderEnvironment.Unspecified]: "postman-environment-unknown",
  [ProviderEnvironment.Sandbox]: "postman-sandbox",
  [ProviderEnvironment.Production]: "postman-production",
};
export const transferLabels: Record<TransferStatus, string> = {
  [TransferStatus.Unspecified]: "postman-unknown",
  [TransferStatus.Queued]: "postman-queued",
  [TransferStatus.Sending]: "postman-sending",
  [TransferStatus.Sent]: "postman-sent",
  [TransferStatus.Failed]: "einvoicing-failed",
  [TransferStatus.Issued]: "postman-issued",
};
export const mlsLabels: Record<MlsStatus, string> = {
  [MlsStatus.Unspecified]: "postman-no-mls",
  [MlsStatus.Accepted]: "postman-mls-accepted",
  [MlsStatus.Rejected]: "postman-mls-rejected",
  [MlsStatus.Simulated]: "postman-mls-simulated",
};
export const approvalLabels: Record<ProviderApproval, string> = {
  [ProviderApproval.Unspecified]: "postman-unknown",
  [ProviderApproval.Pending]: "postman-review-pending",
  [ProviderApproval.Approved]: "postman-review-approved",
  [ProviderApproval.Rejected]: "postman-review-rejected",
};

export const protocolCredentials = {
  [Protocol.HttpPost]: [],
  [Protocol.SapiSk]: ["client_id", "client_secret"],
  [Protocol.Ipostar]: ["api_key"],
} as const;
export const ipostarEndpoint = "https://ipostar.app/api/v1";

export function isPostman(protocol: Protocol) {
  return protocol === Protocol.SapiSk || protocol === Protocol.Ipostar;
}

export function emptyChannel(profile_name: string, protocol: typeof Protocol.HttpPost | typeof Protocol.SapiSk,
  formats: { name: string }[] = [], mappings: { name: string }[] = []): Channel {
  const format = formats.find(item => item.name === "Peppol BIS Billing 3.0 (SK eFaktúra)")?.name ?? "";
  const mapping = mappings.find(item => item.name === "Peppol invoice")?.name ?? "";
  return { profile_name, protocol, name: "", format, mapping, credit_note_format: "", credit_note_mapping: "", endpoint: "", headers: {}, credentials: {},
    participant_id: "", disabled: isPostman(protocol) };
}

export function credentialFields(protocol: Protocol, provider?: Provider) {
  const allowed: readonly string[] = protocolCredentials[protocol];
  if (!provider) return allowed;
  return allowed.filter(name => provider.credential_names.includes(name));
}

export function knownProvider(providers: Provider[], channel: Channel) {
  return providers.find(provider => provider.protocol === channel.protocol && provider.endpoint === channel.endpoint);
}

export function discovering(channel: Channel) {
  return channel.protocol === Protocol.Ipostar && channel.disabled && !channel.participant_id.trim();
}

/** Match the server's eq_ignore_ascii_case without changing the saved route spelling. */
export function sameParticipant(a: string, b: string) {
  const lower = (id: string) => id.replace(/[A-Z]/g, letter => letter.toLowerCase());
  return lower(a) === lower(b);
}

export function canReuseSecrets(saved: Channel, draft: Channel, discoveredId?: string) {
  return saved.profile_name === draft.profile_name && saved.name === draft.name && saved.protocol === draft.protocol
    && saved.endpoint === draft.endpoint && (draft.protocol !== Protocol.Ipostar || sameParticipant(saved.participant_id, draft.participant_id)
      || (discovering(saved) && !!discoveredId && sameParticipant(draft.participant_id, discoveredId)));
}

export function selectProvider(draft: Channel, provider?: Provider): Channel {
  const protocol = provider?.protocol ?? Protocol.SapiSk;
  return { ...draft, protocol, disabled: true, headers: {},
    endpoint: protocol === Protocol.Ipostar ? ipostarEndpoint : provider?.endpoint ?? "",
    credentials: protocol === Protocol.SapiSk ? { ...provider?.test_credentials } : {},
    participant_id: provider?.test_participant_id ?? "" };
}

/** Header lines are `Name: value`. A blank value retains a secret only on the same connection. */
export function channelForSave(draft: Channel, headers: string): Channel {
  const native = draft.protocol === Protocol.Ipostar;
  const credentials = Object.fromEntries(protocolCredentials[draft.protocol].map(name => [name, draft.credentials[name] ?? ""]));
  return { ...draft, name: draft.name.trim(), credentials, endpoint: native ? ipostarEndpoint : draft.endpoint.trim(),
    participant_id: draft.participant_id.trim(),
    headers: native ? {} : Object.fromEntries(headers.split("\n").map(line => line.trim()).filter(Boolean).map(line => {
      const at = line.indexOf(":");
      return at < 0 ? [line, ""] : [line.slice(0, at).trim(), line.slice(at + 1).trim()];
    })),
  };
}

/** A recorded final failure can still be refreshed. A later report may contradict it. */
export function canSync(channel: Channel,
  delivery: Pick<Delivery, "channel" | "protocol" | "status" | "provider_document_id" | "reconciliation">) {
  const accepted = delivery.status === DeliveryStatus.Accepted
    || (delivery.status === DeliveryStatus.Rejected && delivery.reconciliation?.previous_status === DeliveryStatus.Accepted);
  return channel.disabled === false && channel.name === delivery.channel && channel.protocol === Protocol.Ipostar
    && delivery.protocol === channel.protocol && accepted && !!delivery.provider_document_id;
}

export function transferConfirmed(delivery: Pick<Delivery, "protocol" | "tracking" | "status">) {
  return delivery.status === DeliveryStatus.Accepted
    && (delivery.protocol !== Protocol.Ipostar || delivery.tracking?.transfer === TransferStatus.Sent);
}

export function archivePending(delivery: Pick<Delivery, "protocol" | "tracking" | "status" | "archive_requested" | "archive_id">) {
  return transferConfirmed(delivery) && delivery.archive_requested && !delivery.archive_id;
}

export function deliveryOpen(delivery: Delivery) {
  return delivery.status === DeliveryStatus.Pending || delivery.status === DeliveryStatus.Unconfirmed
    || archivePending(delivery) || (delivery.status === DeliveryStatus.Accepted
      && delivery.protocol === Protocol.Ipostar && awaitsUpdate(delivery.tracking));
}

export function awaitsUpdate(tracking: DeliveryTracking | null) {
  if (!tracking) return true;
  return tracking.transfer === TransferStatus.Unspecified || tracking.transfer === TransferStatus.Queued
    || tracking.transfer === TransferStatus.Sending
    || (tracking.transfer === TransferStatus.Sent && (tracking.mls === MlsStatus.Unspecified || !tracking.has_evidence));
}
