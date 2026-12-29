import { invoke } from "@/shared/api/transport";
import type { RecordWarning } from "@/shared/record-warnings/RecordWarnings";
import type { Change, ChannelOutcome, Waiting } from "./postman/setup";
import type { XmlMapping } from "./attachments";
import type { OfficialValidation } from "./local_validation/report";
import { RowFreezeState, type Severity } from "./validation";
import type { RecordDelivery } from "@/records/lib/lifecycle";
import type { DeliveryResolution, DeliveryStatus } from "./delivery";
import type { ClosedInvoice, InvoiceSuggestion, InvoiceTarget, InvoiceTemplate, PrintedCheck, PrintedInvoice, ReviewedDraft } from "./printed/model";
import type { Account, Channel, ChannelTest, DeliveryEvidence, DeliveryTracking, PostmanProblem, Protocol, Provider, ProviderApproval } from "./postman/model";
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
export type Check = {
  freeze_state: typeof RowFreezeState[keyof typeof RowFreezeState]; delivery_state: RecordDelivery; delivery_reason: string;
  xml: string; xml_sha256: string; issues: Issue[]; due_date: string; can_send: boolean; already_sent: boolean;
  official_validation: OfficialValidation | null;
  requires_provider_validation: boolean; provider_findings_omitted: number;
};
export const DraftKind = { CreditNote: 1, Correction: 2 } as const;
export type DraftKind = typeof DraftKind[keyof typeof DraftKind];
/** An unsent invoice. Drafts may still miss any of these. */
export type PreparedInvoice = {
  record_id: string; number: string; customer: string; total: import("@/shared/utils/money").Money | null;
  issue_date: string; recipient_participant_id: string;
  /** The record can not be written as XML. Only its number is known. */
  unreadable: boolean;
  suggestion: InvoiceSuggestion;
  templates: InvoiceTemplate[];
  /** The year of the record this invoice follows. Empty for one written by hand. */
  source_profile: string;
};
/** One page, newest first. A `next_before_id` of 0 means there are no older ones. */
export type InvoicePage<Item> = { invoices: Item[]; next_before_id: string; may_send?: boolean; may_issue?: boolean };
export type Delivery = {
  receiver_not_in_peppol: boolean; submission_advice: string;
  billing: { plan: string | null; balance_cents: number | null; replayed: boolean } | null;
  draft_kinds: DraftKind[];
  id: string; channel: string; record_id: string; number: string; status: DeliveryStatus; http_status: number; response: string;
  document_sha256: string; created_at: string; provider_document_id: string;
  archive_id: string | null; retried: boolean; can_reconcile: boolean;
  protocol: Protocol; submission_origin: string; submission_key: string; tracking: DeliveryTracking | null;
  reconciliation: { previous_status: DeliveryStatus; evidence: string; decided_at: string; decided_by: string } | null;
  /** The company's own PDF of an accepted invoice, or while there is none the templates it can be issued with. */
  printed: PrintedInvoice | null; templates: InvoiceTemplate[];
};
/** With a `problem` nothing was handed over and the checked invoice can be sent again. */
export type Sent = { check: Check | null; delivery: Delivery | null; archive_id: string | null; problem: PostmanProblem | null };
export type Preset = { name: string; description: string; blueprint_json: string };
export const XmlLinkMiss = { None: 1, Several: 2 } as const;
export type XmlLinkMiss = typeof XmlLinkMiss[keyof typeof XmlLinkMiss];
export const DocumentSource = { Inbox: "Inbox", Delivery: "Delivery" } as const;
export type DocumentSource = typeof DocumentSource[keyof typeof DocumentSource];
export const OriginalFile = { ...DocumentSource, Evidence: "Evidence" } as const;
export type OriginalFile = typeof OriginalFile[keyof typeof OriginalFile];
/** As declared in einvoicing.proto. */
export const ReceivedKind = { Unspecified: 0, Invoice: 1, CreditNote: 2, SelfBilling: 3, DebitNote: 4 } as const;
export type ReceivedKind = typeof ReceivedKind[keyof typeof ReceivedKind];
export const CopyKind = { Unspecified: 0, Pdf: 1, Envelope: 2 } as const;
export type CopyKind = typeof CopyKind[keyof typeof CopyKind];
/** `Waiting` is not copied yet, the server keeps trying. `Unavailable` is not at the postman any more. */
export const CopyState = { Unspecified: 0, Saved: 1, Waiting: 2, Unavailable: 3 } as const;
export type CopyState = typeof CopyState[keyof typeof CopyState];
export const PdfSource = { Auto: 1, Embedded: 2, Generated: 3 } as const;
export type PdfSource = typeof PdfSource[keyof typeof PdfSource];
/** Every document is in exactly one of the views besides `All`. `NotFinished` and `ToApprove` need a year. */
export const InboxView = { All: 0, NotFinished: 1, ToApprove: 2, Rejected: 3, Problem: 4, Approved: 5 } as const;
export type InboxView = typeof InboxView[keyof typeof InboxView];
export type ReceivedDocument = {
  supplier_name: string; total: import("@/shared/utils/money").Money | null;
  answer_summary: import("./answers/model").AnswerSummary | null;
  receiver_participant_id: string; document_type_id: string; process_id: string;
  channel: string;
  id: string; provider_document_id: string; document_id: string; sender_participant_id: string;
  received_at: string; provider_approval: ProviderApproval; settled: boolean; archive_id: string | null;
  record_id: string | null; import_error: string;
  /** The postman has it, but the document itself could not be fetched. `import_error` says why. */
  not_fetched: boolean;
  kind: ReceivedKind;
  /** Civil dates from the stored XML. Empty when the document names none. */
  issue_date: string; due_date: string;
  /** Where the supplier wants the money, as written in the stored XML. */
  ibans: string[];
  /** Our own copies of what the postman can also show. A saved one opens without the postman. */
  copies: { kind: CopyKind; state: CopyState }[];
  warnings: RecordWarning[];
  unfilled_links: { table: string; row_id: string; link_column: string; reason: XmlLinkMiss }[];
  checklist: import("./received/checklist/model").ChecklistSummary | null;
};
/** An empty text, date or channel leaves that part of the filter open. The dates are whole days of receipt, both included. */
export type ReceivedQuery = {
  profile_name: string; channel: string; before_id: string;
  text: string; received_from: string; received_to: string; view: InboxView;
  /** The year whose tables say what a document is still missing. Empty when none is chosen. */
  year: string;
  /** The server chooses it when it is missing. */
  page_size?: number;
};
/** How many documents each view holds for the same text, dates and channel. `not_finished` and `to_approve` are known only with a year. */
export type InboxCounts = { all: number; to_approve: number | null; rejected: number; problem: number; not_finished: number | null; approved: number };
/** One page of received documents; `next_before_id` 0 means there are no older ones. Only the first page has the counts and says why nothing arrives. */
export type ReceivedPage = { documents: ReceivedDocument[]; next_before_id: string; problem: PostmanProblem | null; counts: InboxCounts | null };
export type Received = { warning_notice: string; documents: ReceivedDocument[]; failures: { provider_document_id: string; error: string }[]; has_more: boolean; received_count: number; problem: PostmanProblem | null };

export const einvoicingApi = {
  xmlMapping: (profile_name: string, name: string) => invoke<{ mapping: XmlMapping | null }>("xml_get_mapping", { payload: { profile_name, name } }).then(({ mapping }) => {
    if (!mapping) throw { i18n_key: "invoice-mapping-missing", args: { name } };
    return mapping;
  }),
  xmlMappings: (profile_name: string) => invoke<{ mappings: XmlMappingSummary[] }>("xml_list_mappings", { payload: { profile_name } }).then(r => r.mappings),
  xmlExport: (profile_name: string, mapping_name: string, record_id: number) => invoke<{ xml: string }>("xml_export", { payload: { profile_name, mapping_name, record_id } }).then(r => r.xml),
  xmlImport: (profile_name: string, mapping_name: string, xml: string) => invoke<XmlImported>("xml_import", { payload: { profile_name, mapping_name, xml } }),
  xmlImports: (profile_name: string, table_name: string, needs_revision: boolean, before_id = 0) =>
    invoke<XmlImportPage>("xml_list_imports", { payload: { profile_name, table_name, needs_revision, page_size: 0, before_id } }),
  xmlImportXml: (profile_name: string, id: number) =>
    invoke<{ import: XmlImport | null; xml: string }>("xml_get_import", { payload: { profile_name, id } }).then(r => r.xml),
  xmlReviseImport: (profile_name: string, id: number) => invoke<XmlImport>("xml_revise_import", { payload: { profile_name, id } }),
  einvoicingFormats: () => invoke<{ formats: Format[] }>("einvoicing_list_formats", { payload: {} }).then(r => r.formats),
  einvoicingChannels: (profile_name: string, history = false) =>
    invoke<{ channel: Channel; account: Account }[]>("einvoicing_list_channels", { payload: { profile_name, include_history: history } })
      .then((items): Channel[] => items.map(({ channel, account }) => ({ ...channel, account }))),
  einvoicingPutChannel: ({ account, ...channel }: Channel, change: Change, expected: string[], waiting: Waiting) =>
    invoke<ChannelOutcome>("einvoicing_put_channel", { channel, change, target: account?.id ?? null, expected, waiting }),
  /** The invoices that were neither sent nor issued. No account has to be connected. */
  preparedInvoices: (profileName: string, beforeId: string) =>
    invoke<InvoicePage<PreparedInvoice>>("einvoicing_list_prepared", { profileName, beforeId }),
  /** The invoices issued only as PDF. */
  printedInvoices: (profileName: string, beforeId: string) =>
    invoke<InvoicePage<ClosedInvoice>>("einvoicing_list_printed", { profileName, beforeId }),
  checkPrinted: (profileName: string, target: InvoiceTarget, template: InvoiceTemplate) =>
    invoke<PrintedCheck>("einvoicing_check_printed", { profileName, target, template }),
  issuePrinted: (profileName: string, target: InvoiceTarget, revision: ReviewedDraft) =>
    invoke<PrintedInvoice>("einvoicing_issue_printed", { profileName, target, revision }),
  einvoicingCheck: (profile_name: string, channel: string, record_id: number) => invoke<Check>("einvoicing_check", { payload: { profile_name, channel, record_id } }),
  einvoicingSend: (profile_name: string, channel: string, record_id: number, xml_sha256: string, template: InvoiceTemplate | null) =>
    invoke<Sent>("einvoicing_send", { payload: { profile_name, channel, record_id, xml_sha256 }, template }),
  einvoicingDeliveries: (profileName: string, channel: string, beforeId: string) =>
    invoke<{ deliveries: Delivery[]; next_before_id: string; problem: PostmanProblem | null }>("einvoicing_list_deliveries", {
      profileName, channel, beforeId,
    }),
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
  createDraft: (profileName: string, target: InvoiceTarget, kind: DraftKind, operationId: string) =>
    invoke<{ record_id: string }>("einvoicing_create_draft", { profileName, target, kind, operationId }),
  einvoicingReceive: (profile_name: string, channel: string) => invoke<Received>("einvoicing_receive", { payload: { profile_name, channel } }),
  einvoicingReceived: (query: ReceivedQuery) => invoke<ReceivedPage>("einvoicing_list_received", { query }),
  importAgain: (target: { profile_name: string; channel: string; id: string }) =>
    invoke<ReceivedDocument>("einvoicing_import_again", { target }),
  /** Asks the postman once more for late warnings, such as a changed account. It can take ten seconds, so nobody waits for it. */
  recheck: (target: { profile_name: string; channel: string; id: string }) =>
    invoke<ReceivedDocument>("einvoicing_recheck_received", { target }),
  originalFile: (source: OriginalFile, target: { profile_name: string; channel: string; id: string }) =>
    invoke<string>("einvoicing_get_received", { source, target }),
  invoicePdf: async (source: DocumentSource, target: { profile_name: string; channel: string; id: string }, preference: PdfSource = PdfSource.Auto) => {
    const result = await invoke<ArrayBuffer>("einvoicing_pdf", { source, preference, target });
    return { source: new Uint8Array(result)[0] as PdfSource, bytes: new Uint8Array(result, 1) };
  },
};
