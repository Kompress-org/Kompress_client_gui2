import type { Delivery } from "../api.ts";
import { RecordDelivery } from "../../../records/lib/lifecycle.ts";
import { DeliveryStatus } from "../delivery.ts";

/** As declared in einvoicing.proto. */
export const Protocol = { SapiSk: 2, Ipostar: 3 } as const;
export type Protocol = typeof Protocol[keyof typeof Protocol];
export const ProviderCapability = { Send: 1, Receive: 2, Validate: 3, Track: 4, Evidence: 5, Receipt: 6, InvoiceWarnings: 7, Pdf: 8, ParticipantLookup: 9, Credit: 10, SandboxInbox: 12, DownloadHistory: 13, ReceivedEnvelope: 14, InvoiceAnswers: 20 } as const;
export type ProviderCapability = typeof ProviderCapability[keyof typeof ProviderCapability];
export const ProviderEnvironment = { Unspecified: 0, Sandbox: 1, Production: 2 } as const;
export type ProviderEnvironment = typeof ProviderEnvironment[keyof typeof ProviderEnvironment];
export const TransferStatus = { Unspecified: 0, Queued: 1, Sending: 2, Sent: 3, Failed: 4, Issued: 5 } as const;
export type TransferStatus = typeof TransferStatus[keyof typeof TransferStatus];
export const MlsStatus = { Unspecified: 0, Accepted: 1, Rejected: 2, Simulated: 3 } as const;
export type MlsStatus = typeof MlsStatus[keyof typeof MlsStatus];
export const ProviderApproval = { Unspecified: 0, Pending: 1, Approved: 2, Rejected: 3 } as const;
export type ProviderApproval = typeof ProviderApproval[keyof typeof ProviderApproval];

export const ProblemKind = { Unspecified: 0, Key: 1, Credit: 2, Access: 3, Wait: 4, NoAnswer: 5, Activated: 6 } as const;
export type ProblemKind = typeof ProblemKind[keyof typeof ProblemKind];
/** What a failed question to a postman means. Only the work in the background knows `since`. */
export type PostmanProblem = { kind: ProblemKind; message: string; until: string; since: string };

export type ChannelLayout = { type_codes: string[]; format: string; mapping: string };
export type Account = {
  id: string; environment: ProviderEnvironment; first_document: string; until: string;
  sent: number | null; received: number | null;
  may_lookup_participant: boolean; may_read_account: boolean;
  /** A sandbox account that now sends for real and was not connected once more yet. */
  activated: boolean;
};
export type Channel = {
  account?: Account;
  capabilities?: ProviderCapability[];
  layouts: ChannelLayout[];
  profile_name: string; name: string; format: string; mapping: string; endpoint: string; headers: Record<string, string>;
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
  [ProviderCapability.InvoiceWarnings]: "postman-cap-warnings",
  [ProviderCapability.Pdf]: "postman-pdf",
  [ProviderCapability.ParticipantLookup]: "postman-lookup-recipient",
  [ProviderCapability.Credit]: "postman-cap-credit",
  [ProviderCapability.SandboxInbox]: "postman-add-test",
  [ProviderCapability.DownloadHistory]: "postman-downloads",
  [ProviderCapability.ReceivedEnvelope]: "postman-envelope",
  [ProviderCapability.InvoiceAnswers]: "postman-supplier-answer",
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
  [Protocol.SapiSk]: ["client_id", "client_secret"],
  [Protocol.Ipostar]: ["api_key"],
} as const;
export const ipostarEndpoint = "https://ipostar.app/api/v1";

export function emptyChannel(profile_name: string): Channel {
  return { profile_name, layouts: [], protocol: Protocol.SapiSk, name: "", format: "", mapping: "", endpoint: "",
    headers: {}, credentials: {}, participant_id: "", disabled: true };
}

export function credentialFields(protocol: Protocol, provider?: Provider) {
  const allowed: readonly string[] = protocolCredentials[protocol];
  if (!provider) return allowed;
  return allowed.filter(name => provider.credential_names.includes(name));
}

export function canAddTestInvoice(channel: Channel) {
  return !channel.disabled && channel.account?.environment === ProviderEnvironment.Sandbox
    && !!channel.capabilities?.includes(ProviderCapability.SandboxInbox);
}

export function accountTarget(channel: Channel) {
  return { profile_name: channel.profile_name, channel: channel.name, channel_id: channel.account?.id };
}

export function knownProvider(providers: Provider[], channel: Channel) {
  return providers.find(provider => provider.protocol === channel.protocol && provider.endpoint === channel.endpoint);
}

export function canReuseSecrets(saved: Channel, draft: Channel) {
  return saved.profile_name === draft.profile_name && saved.name === draft.name && saved.protocol === draft.protocol
    && saved.endpoint === draft.endpoint;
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

export function deliveryEnvironment(delivery: Pick<Delivery, "status" | "tracking">): ProviderEnvironment {
  return delivery.status === DeliveryStatus.Tested ? ProviderEnvironment.Sandbox
    : delivery.tracking?.environment ?? ProviderEnvironment.Unspecified;
}

export function transferState(delivery: Pick<Delivery, "status" | "tracking">) {
  if (delivery.status === DeliveryStatus.Accepted || delivery.status === DeliveryStatus.Tested) {
    if (delivery.tracking?.transfer === TransferStatus.Failed) return RecordDelivery.Undelivered;
    if (delivery.tracking?.mls === MlsStatus.Rejected) return RecordDelivery.ReceiverRefused;
    if (delivery.tracking?.transfer === TransferStatus.Sent) return RecordDelivery.Delivered;
    return delivery.status === DeliveryStatus.Tested ? RecordDelivery.Tested : RecordDelivery.Accepted;
  }
  if (delivery.status === DeliveryStatus.Submitted) return RecordDelivery.Waiting;
  if (delivery.status === DeliveryStatus.Rejected) return RecordDelivery.Refused;
  if (delivery.status === DeliveryStatus.Pending) return RecordDelivery.Waiting;
  return RecordDelivery.Unknown;
}
