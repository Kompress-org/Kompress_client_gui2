// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_common from "../proto/common.ts";
import type * as proto_document_data from "../proto/document_data.ts";
import type * as proto_xml from "../proto/xml.ts";

export const AnswerDelivery = { Unspecified: 0, Sent: 1, Queued: 2, Sandbox: 3, Failed: 4, NotSupported: 5, NotPeppol: 6, Unavailable: 7, NotSent: 8, Unknown: 9, Forbidden: 10, Invalid: 11, Conflict: 12, BadRequest: 13, RateLimited: 14, Unauthorized: 15, NotFound: 16 } as const;
export type AnswerDelivery = (typeof AnswerDelivery)[keyof typeof AnswerDelivery];

export const AnswerReason = { Unspecified: 0, NoIssue: 1, Reference: 2, LegalInformation: 3, UnknownRecipient: 4, Quality: 5, Delivery: 6, Price: 7, Quantity: 8, Items: 9, PaymentTerms: 10, PartialPayment: 11, UnrecognizedTransaction: 12, FinanceTerms: 13, Other: 14 } as const;
export type AnswerReason = (typeof AnswerReason)[keyof typeof AnswerReason];

export const AnswerStatus = { Unspecified: 0, Received: 1, InProcess: 2, Disputed: 3, ConditionallyAccepted: 4, Rejected: 5, Accepted: 6, Paid: 7 } as const;
export type AnswerStatus = (typeof AnswerStatus)[keyof typeof AnswerStatus];

export const AnswerViewState = { Unspecified: 0, Current: 1, Changed: 2, Offline: 3, Forbidden: 4, Incomplete: 5, Unauthorized: 6, NotFound: 7, RateLimited: 8, LimitedHistory: 9 } as const;
export type AnswerViewState = (typeof AnswerViewState)[keyof typeof AnswerViewState];

export type Channel = {
  profile_name: string;
  name: string;
  format: string;
  mapping: string;
  endpoint: string;
  headers: Record<string, string>;
  protocol: Protocol;
  credentials: Record<string, string>;
  participant_id: string;
  disabled: boolean;
  layouts: ChannelLayout[];
};

export type ChannelAccount = {
  id: Int64;
  environment: ProviderEnvironment;
  first_document: string;
  until: string;
  sent: Int64 | null;
  received: Int64 | null;
  may_read_account: boolean;
  activated: boolean;
};

export type ChannelInput = {
  profile_name: string;
  name: string;
  format: string;
  mapping: string;
  endpoint: string;
  headers: Record<string, string>;
  protocol: Protocol;
  credentials: Record<string, string>;
  participant_id: string;
  disabled: boolean;
  layouts?: ChannelLayout[];
};

export type ChannelLayout = {
  type_codes: string[];
  format: string;
  mapping: string;
};

export type ChannelRejected = {
  reason: string;
};

export type ChecklistDifference = {
  field: ChecklistField;
  on_document: string;
  in_tables: string;
  amount_on_document: proto_common.Money | null;
  amount_in_tables: proto_common.Money | null;
};

export const ChecklistField = { Unspecified: 0, Quantity: 1, Amount: 2, Vat: 3 } as const;
export type ChecklistField = (typeof ChecklistField)[keyof typeof ChecklistField];

export type ChecklistItem = {
  kind: ChecklistItemKind;
  row: Int64;
  title: string;
  quantity: string;
  unit: string;
  amount: proto_common.Money | null;
  links: ChecklistLink[];
  linked_elsewhere: boolean;
  not_needed: NotNeeded | null;
  differences: ChecklistDifference[];
  targets: LinkTarget[];
  not_certain: string;
  tax: proto_common.Money | null;
  may_be: LinkableRecord | null;
};

export const ChecklistItemKind = { Unspecified: 0, Document: 1, Vat: 2, Line: 3 } as const;
export type ChecklistItemKind = (typeof ChecklistItemKind)[keyof typeof ChecklistItemKind];

export type ChecklistLink = {
  profile: string;
  table: string;
  record: Int64;
  display: string;
  quantity: string;
};

export type ChecklistSummary = {
  done: number;
  total: number;
  decision: LocalDecision | null;
  changed_since_decision: boolean;
};

export type ClosedInvoice = {
  invoice: PreparedInvoice | null;
  document: PrintedInvoice | null;
  draft_kinds: DraftKind[];
};

export const CopyKind = { Unspecified: 0, Pdf: 1, Envelope: 2 } as const;
export type CopyKind = (typeof CopyKind)[keyof typeof CopyKind];

export const CopyState = { Unspecified: 0, Saved: 1, Waiting: 2, Unavailable: 3 } as const;
export type CopyState = (typeof CopyState)[keyof typeof CopyState];

export type CreateMissingRecordsResponse = {
  checklist: InvoiceChecklist | null;
  created: ChecklistLink[];
};

export type Delivery = {
  id: Int64;
  channel: string;
  record_id: Int64;
  status: DeliveryStatus;
  http_status: number;
  response: string;
  document_sha256: string;
  created_at: string;
  provider_document_id: string;
  archive_id: Int64 | null;
  retried: boolean;
  can_reconcile: boolean;
  reconciliation: DeliveryReconciliation | null;
  submission_key: string;
  protocol: Protocol;
  submission_origin: string;
  tracking: DeliveryTracking | null;
  draft_kinds: DraftKind[];
  billing: SubmissionBilling | null;
  receiver_not_in_peppol: boolean;
  submission_advice: string;
  number: string;
  printed: PrintedInvoice | null;
};

export type DeliveryEvidence = {
  history: DeliveryTracking[];
  evidence_json: string;
  receipt_xml: number[];
};

export type DeliveryReconciliation = {
  previous_status: DeliveryStatus;
  evidence: string;
  decided_by: string;
  decided_at: string;
};

export const DeliveryResolution = { Unspecified: 0, Accepted: 1, NotAccepted: 2 } as const;
export type DeliveryResolution = (typeof DeliveryResolution)[keyof typeof DeliveryResolution];

export const DeliveryStatus = { Unspecified: 0, Accepted: 1, Rejected: 2, Failed: 3, Unconfirmed: 4, Pending: 5, Submitted: 6, Tested: 7 } as const;
export type DeliveryStatus = (typeof DeliveryStatus)[keyof typeof DeliveryStatus];

export type DeliveryTracking = {
  transfer: TransferStatus;
  mls: MlsStatus;
  environment: ProviderEnvironment;
  failure: string;
  mls_reason: string;
  mls_at: string;
  synced_at: string;
  has_evidence: boolean;
  has_receipt: boolean;
  receipt_received: boolean | null;
};

export const DraftKind = { Unspecified: 0, CreditNote: 1, Correction: 2 } as const;
export type DraftKind = (typeof DraftKind)[keyof typeof DraftKind];

export type Format = {
  name: string;
  description: string;
  root_element: string;
  namespaces: Namespace[];
};

export type GetLocalValidatorSettingsRequest = Record<string, never>;

export type InboxCounts = {
  all: number;
  to_approve: number | null;
  rejected: number;
  problem: number;
  not_finished: number | null;
  approved: number;
};

export type InboxPending = Record<string, never>;

export type InvoiceAnswer = {
  status: AnswerStatus;
  reason_code: AnswerReason | null;
  reason: string;
};

export type InvoiceAnswerEntry = {
  answer: InvoiceAnswer | null;
  created_at: string;
  delivery: AnswerDelivery;
  provider_id: string;
  message_id: string;
  saved_decision: InvoiceDecision | null;
  retry_after_seconds: Int64 | null;
  resolution: InvoiceAnswerResolution | null;
  from_postman: boolean;
  decision_only: boolean;
};

export const InvoiceAnswerFinding = { Unspecified: 0, Sent: 1, NotSent: 2 } as const;
export type InvoiceAnswerFinding = (typeof InvoiceAnswerFinding)[keyof typeof InvoiceAnswerFinding];

export type InvoiceAnswerInput = {
  status: AnswerStatus;
  reason_code?: AnswerReason | null;
  reason: string;
};

export type InvoiceAnswerResolution = {
  finding: InvoiceAnswerFinding;
  recorded_by: string;
  recorded_at: string;
};

export type InvoiceAnswerSummary = {
  latest: InvoiceAnswerEntry | null;
  answer_by: string;
  environment: ProviderEnvironment;
};

export type InvoiceAnswers = {
  summary: InvoiceAnswerSummary | null;
  decision: InvoiceDecision | null;
  history: InvoiceAnswerEntry[];
  allowed: AnswerStatus[];
  answer_token: string;
  state: AnswerViewState;
  history_read: InvoiceHistoryRead;
  can_resolve: boolean;
  can_decide: boolean;
  problem: PostmanProblem | null;
};

export type InvoiceChecklist = {
  document: ReceivedDocument | null;
  items: ChecklistItem[];
  can_create_missing: boolean;
  unavailable: string;
};

export type InvoiceCondition = {
  column: string;
  values: string[];
  filled: boolean;
};

export type InvoiceDecision = {
  approval: ProviderApproval;
  decided_at: string;
  decided_by: string;
  note: string;
};

export type InvoiceDraft = {
  record_id: Int64;
};

export const InvoiceHistoryRead = { Unspecified: 0, Complete: 1, Incomplete: 2, Forbidden: 3, NotOffered: 4, TemporaryFailure: 5 } as const;
export type InvoiceHistoryRead = (typeof InvoiceHistoryRead)[keyof typeof InvoiceHistoryRead];

export type InvoiceTemplate = {
  profile_name: string;
  template_name: string;
  template_revision_id: Int64;
  may_use: boolean;
  format: proto_document_data.DocumentFormat;
};

export type IssuedInvoice = {
  id: Int64;
  invoice: PreparedInvoice | null;
  archive_id: Int64;
  issued_at: string;
  issued_by: string;
  sent_at: string;
  sent_by: string;
  xml_sha256: string;
  pdf_sha256: string;
  state: ManualInvoiceState;
  draft_kinds: DraftKind[];
};

export type LinkTarget = {
  profile: string;
  table: string;
  column: string;
  values: Record<string, string>;
};

export type LinkableRecord = {
  profile: string;
  table: string;
  column: string;
  record: Int64;
  display: string;
};

export type ListChannelsRequest = {
  profile_name: string;
  include_history: boolean;
};

export type ListDeliveriesResponse = {
  deliveries: Delivery[];
  next_before_id: Int64;
  problem: PostmanProblem | null;
};

export type ListFormatsRequest = Record<string, never>;

export type ListFormatsResponse = {
  formats: Format[];
};

export type ListIssuedInvoicesResponse = {
  invoices: IssuedInvoice[];
  next_before_id: Int64;
  may_mark_sent: boolean;
};

export type ListPreparedInvoicesResponse = {
  invoices: PreparedInvoice[];
  next_before_id: Int64;
};

export type ListPresetsRequest = Record<string, never>;

export type ListPresetsResponse = {
  presets: Preset[];
};

export type ListPrintedInvoicesResponse = {
  invoices: ClosedInvoice[];
  next_before_id: Int64;
};

export type ListProvidersRequest = Record<string, never>;

export type ListProvidersResponse = {
  providers: Provider[];
};

export type ListReceivedDocumentsResponse = {
  documents: ReceivedDocument[];
  next_before_id: Int64;
  problem: PostmanProblem | null;
  counts: InboxCounts | null;
};

export type ListedChannel = {
  channel: Channel | null;
  account: ChannelAccount | null;
};

export type LocalDecision = {
  approval: ProviderApproval;
  decided_at: string;
  decided_by: string;
  note: string;
  postman_waiting: boolean;
  postman_refused: string;
  verified_ibans: string[];
};

export type LocalValidator = {
  id: string;
  name: string;
  status: LocalValidatorStatus;
};

export type LocalValidatorSettings = {
  enabled: boolean;
  ordered_ids: string[];
  validators: LocalValidator[];
  rules_version: string;
  settings_token: string;
  using_server_defaults: boolean;
};

export const LocalValidatorStatus = { Unspecified: 0, Available: 1, Missing: 2, NotExecutable: 3, Passed: 4, TimedOut: 5, Failed: 6, InvalidReport: 7, WrongVersion: 8, IncorrectResult: 9, Busy: 10 } as const;
export type LocalValidatorStatus = (typeof LocalValidatorStatus)[keyof typeof LocalValidatorStatus];

export const ManualInvoiceState = { Unspecified: 0, Issued: 1, MarkedSent: 2 } as const;
export type ManualInvoiceState = (typeof ManualInvoiceState)[keyof typeof ManualInvoiceState];

export const MlsStatus = { Unspecified: 0, Accepted: 1, Rejected: 2, Simulated: 3 } as const;
export type MlsStatus = (typeof MlsStatus)[keyof typeof MlsStatus];

export type Namespace = {
  prefix: string;
  uri: string;
};

export type NotNeeded = {
  marked_at: string;
  marked_by: string;
};

export type ParticipantRequired = Record<string, never>;

export type PostmanProblem = {
  kind: PostmanProblemKind;
  message: string;
  until: string;
  since: string;
};

export const PostmanProblemKind = { Unspecified: 0, Key: 1, Credit: 2, Access: 3, Wait: 4, NoAnswer: 5, Activated: 6 } as const;
export type PostmanProblemKind = (typeof PostmanProblemKind)[keyof typeof PostmanProblemKind];

export type PreparedInvoice = {
  record_id: Int64;
  number: string;
  customer: string;
  total: proto_common.Money | null;
  issue_date: string;
  recipient_participant_id: string;
  unreadable: boolean;
  templates: InvoiceTemplate[];
  source_profile: string;
};

export type Preset = {
  name: string;
  description: string;
  blueprint_json: string;
};

export type PrintedInvoice = {
  profile_name: string;
  document_id: Int64;
  document_revision: number;
  template_name: string;
  issued_at: string;
};

export const Protocol = { Unspecified: 0, SapiSk: 2, Ipostar: 3 } as const;
export type Protocol = (typeof Protocol)[keyof typeof Protocol];

export type Provider = {
  name: string;
  protocol: Protocol;
  endpoint: string;
  documentation_url: string;
  description: string;
  test_credentials: Record<string, string>;
  test_participant_id: string;
  capabilities: ProviderCapability[];
  credential_names: string[];
};

export const ProviderApproval = { Unspecified: 0, Pending: 1, Approved: 2, Rejected: 3 } as const;
export type ProviderApproval = (typeof ProviderApproval)[keyof typeof ProviderApproval];

export const ProviderCapability = { Unspecified: 0, Receive: 2, Track: 4, Evidence: 5, Receipt: 6, InvoiceWarnings: 7, Pdf: 8, Credit: 10, DownloadHistory: 13, ReceivedEnvelope: 14, InvoiceAnswers: 20 } as const;
export type ProviderCapability = (typeof ProviderCapability)[keyof typeof ProviderCapability];

export const ProviderEnvironment = { Unspecified: 0, Sandbox: 1, Production: 2 } as const;
export type ProviderEnvironment = (typeof ProviderEnvironment)[keyof typeof ProviderEnvironment];

export type PutChannelResponseOutcome = { Saved: SavedChannel } | { InboxPending: InboxPending } | { ParticipantRequired: ParticipantRequired } | { Rejected: ChannelRejected };

export type ReceiveDocumentsRequest = {
  profile_name: string;
  channel: string;
};

export type ReceiveDocumentsResponse = {
  documents: ReceivedDocument[];
  failures: ReceiveFailure[];
  has_more: boolean;
  warning_notice: string;
  received_count: number;
  problem: PostmanProblem | null;
};

export type ReceiveFailure = {
  provider_document_id: string;
  error: string;
};

export type ReceivedDocument = {
  id: Int64;
  channel: string;
  provider_document_id: string;
  document_id: string;
  document_type_id: string;
  process_id: string;
  sender_participant_id: string;
  receiver_participant_id: string;
  xml_sha256: string;
  xml_bytes: Int64;
  archive_id: Int64 | null;
  received_at: string;
  settled: boolean;
  provider_approval: ProviderApproval;
  provider_updated_at: string;
  record_id: Int64 | null;
  import_error: string;
  unfilled_links: proto_xml.XmlUnfilledLink[];
  warnings: proto_common.RecordWarning[];
  answer_summary: InvoiceAnswerSummary | null;
  supplier_name: string;
  total: proto_common.Money | null;
  not_fetched: boolean;
  kind: ReceivedKind;
  issue_date: string;
  due_date: string;
  ibans: string[];
  copies: SavedCopy[];
  checklist: ChecklistSummary | null;
};

export const ReceivedKind = { Unspecified: 0, Invoice: 1, CreditNote: 2, SelfBilling: 3, DebitNote: 4 } as const;
export type ReceivedKind = (typeof ReceivedKind)[keyof typeof ReceivedKind];

export type ReconcileDeliveryRequest = {
  profile_name: string;
  delivery_id: Int64;
  document_sha256: string;
  expected_status: DeliveryStatus;
  resolution: DeliveryResolution;
  evidence: string;
  provider_document_id: string;
};

export type RecordInvoice = {
  invoice: PreparedInvoice | null;
  open: boolean;
  issue_id: Int64;
};

export type RecordInvoices = {
  table_name: string;
  invoices: RecordInvoice[];
  may_issue: boolean;
  followed: boolean;
  conditions: InvoiceCondition[];
};

export type SavedChannel = {
  channel: Channel | null;
  test: TestChannelResponse | null;
};

export type SavedCopy = {
  kind: CopyKind;
  state: CopyState;
};

export type SetLocalValidatorSettingsRequest = {
  enabled: boolean;
  ordered_ids: string[];
  settings_token: string;
};

export type SubmissionBilling = {
  plan: string | null;
  balance_cents: Int64 | null;
  replayed: boolean;
};

export type TestChannelRequest = {
  profile_name: string;
  channel: string;
};

export type TestChannelResponse = {
  token_seconds: Int64;
  inbox_readable: boolean;
  environment: ProviderEnvironment;
  company_name: string;
  company_id: string;
  participant_id: string;
};

export type TestLocalValidatorRequest = {
  id: string;
};

export type TestLocalValidatorResponse = {
  id: string;
  status: LocalValidatorStatus;
  rules_version: string;
};

export const TransferStatus = { Unspecified: 0, Queued: 1, Sending: 2, Sent: 3, Failed: 4, Issued: 5 } as const;
export type TransferStatus = (typeof TransferStatus)[keyof typeof TransferStatus];
