import { readDocumentFile } from "./lib/documentOutput";
import type { DocumentSnapshot } from "./lib/documentSnapshot";
import type { FieldBinding } from "./lib/invoiceHydration";
import { invoke, wireRecordId, type RecordId } from "@/shared/api/transport";

export type TextTemplateAttachment = {
  root_table: string;
  lists: { collection_path: string; table_name: string; parent_link: string }[];
};

type TemplateTable = {
  table_definition_id: string;
  schema_id: string;
  profile_name: string;
  table_name: string;
  table_revision: string;
  applied_template_revision_id: string;
};

/** A generated table that goes with the template. `review_token` covers its scripts and rules too. */
export type TemplateDeletionTable = TemplateTable & { review_token: string };

/** A source that stays. Nothing of it is deleted, so there is nothing to review. */
export type TemplateRetainedTable = TemplateTable & {
  attachment_id: string;
  attachment_profile_name: string;
  has_rows: boolean;
  attachment_schema_id: string;
  collection_path: string;
  parent_link_column_id: string | null;
};

export type TemplateDeletionResponse = {
  deletion_tables: TemplateDeletionTable[];
  retained_tables: TemplateRetainedTable[];
  preview_snapshot_ids: string[];
};

export type TextTemplateTag = {
  from: number;
  to: number;
  kind: "field" | "open" | "close";
  path: string;
  relative: string;
  link: { table: string; column: string } | null;
};

export type TextTemplateOutline = {
  tags: TextTemplateTag[];
  fields: string[];
  problem: { from: number; to: number; message: string } | null;
};

export type TextTemplatePreviewSegment = {
  text: string;
  field: { path: string; from: number; to: number; missing: boolean } | null;
};

export type TextPdfLayout = {
  font_size_pt: number;
  paper: "a4" | "letter";
  orientation: "portrait" | "landscape";
  margin_top_mm: number;
  margin_right_mm: number;
  margin_bottom_mm: number;
  margin_left_mm: number;
};

export const DEFAULT_TEXT_PDF_LAYOUT: TextPdfLayout = {
  font_size_pt: 10, paper: "a4", orientation: "portrait",
  margin_top_mm: 25, margin_right_mm: 15, margin_bottom_mm: 20, margin_left_mm: 25,
};

export type IssueClosure = {
  state_column: string; when_state: string; posting_table: string;
  link_column: string; posting_column: string; final_state: string;
};

export type InvoiceTemplateFormat = "typst" | "text";

type ProfileTemplateSave = {
  profileName: string;
  templateName: string;
  templateSource: string;
  existingTables: TextTemplateAttachment;
  expectedTemplateRevisionId?: string;
} & ({ format: "text"; pdfLayout: TextPdfLayout } | { format: "typst"; rendererVersion: string });

type DocumentResponse = { document: DocumentSnapshot | null };
export type DocumentAction = "refresh_draft" | "undo_template_change" | "issue";

export const documentsApi = {
  listDocuments: (profileName: string, tableName: string | null, recordId: string | null = null, sourceProfileName: string | null = null) =>
    invoke<any>("list_documents", { profileName, tableName, recordId, sourceProfileName }),
  listEnabledDocumentTemplates: (profileName: string) =>
    invoke<any>("list_enabled_document_templates", { profileName }),
  listDocumentTemplates: (format: InvoiceTemplateFormat, search = "") =>
    invoke<any>("list_document_templates", { search, format }),
  registerInvoiceTemplate: (templateName: string, inputTableName: string, templateSource: string, rendererVersion: string, format: InvoiceTemplateFormat, pdfLayout?: TextPdfLayout) =>
    invoke<any>("register_invoice_template", { templateName, inputTableName, templateSource, rendererVersion, format, pdfLayout }),
  reviewDocumentTemplateDeletion: (expectedTemplateRevisionId: string, profileName?: string) =>
    invoke<TemplateDeletionResponse>("review_document_template_deletion", {
      expectedTemplateRevisionId: wireRecordId(expectedTemplateRevisionId), profileName,
    }),
  deleteDocumentTemplate: (expectedTemplateRevisionId: string, expectedDeletionTables: TemplateDeletionTable[], expectedRetainedTables: TemplateRetainedTable[]) =>
    invoke<void>("delete_document_template", {
      expectedTemplateRevisionId: wireRecordId(expectedTemplateRevisionId), expectedDeletionTables, expectedRetainedTables,
    }),
  saveProfileDocumentTemplate: (request: ProfileTemplateSave) => invoke<void>("save_profile_document_template", {
    ...request, rendererVersion: request.format === "text" ? "" : request.rendererVersion,
  }),
  deleteProfileDocumentTemplate: (profileName: string, expectedTemplateRevisionId: string,
    expectedRetainedTables: TemplateRetainedTable[], expectedPreviewSnapshotIds: string[]) =>
    invoke<void>("delete_profile_document_template", {
      profileName, expectedTemplateRevisionId: wireRecordId(expectedTemplateRevisionId), expectedRetainedTables, expectedPreviewSnapshotIds,
    }),
  getRecordDocument: (profileName: string, templateName: string, expectedTemplateRevisionId: RecordId, recordId: RecordId) =>
    invoke<{ document: { document_id: string; document_revision: number } | null }>("get_record_document", {
      profileName, templateName, expectedTemplateRevisionId: wireRecordId(expectedTemplateRevisionId), recordId: wireRecordId(recordId),
    }),
  getDocument: (profileName: string, id: RecordId) => invoke<DocumentResponse>("get_document", { profileName, id: wireRecordId(id) }),
  getDocumentRevision: (profileName: string, documentId: RecordId, documentRevision: number) =>
    invoke<DocumentResponse>("get_document_revision", { profileName, documentId: wireRecordId(documentId), documentRevision }),
  getDocumentOutput: (profileName: string, documentId: RecordId, documentRevision: number) =>
    invoke<ArrayBuffer>("get_document_output", { profileName, documentId: wireRecordId(documentId), documentRevision }).then(readDocumentFile),
  getDocumentTemplate: (profileName: string, documentId: RecordId, templateRevisionId: RecordId, documentRevision: number) =>
    invoke<any>("get_document_template", { profileName, documentRevision, documentId: wireRecordId(documentId), templateRevisionId: wireRecordId(templateRevisionId) }),
  changeState: (action: DocumentAction, profileName: string, documentId: RecordId, expectedRevision: number, applyTemplateRevisionId?: string, expectedClosure?: IssueClosure) =>
    invoke<DocumentResponse>("change_document_state", {
      action, profileName, documentId: wireRecordId(documentId), expectedRevision, applyTemplateRevisionId, expectedClosure,
    }),
  parseInvoiceTemplateContract: (templateSource: string, format: InvoiceTemplateFormat) =>
    invoke<string[]>("parse_invoice_template_contract", { templateSource, format }),
  applyInvoiceTemplateTable: (profileName: string, templateName: string, templateRevisionId: RecordId,
    { existingTables, fieldBindings = [], detach = false, issueClosure }: { existingTables?: TextTemplateAttachment; fieldBindings?: FieldBinding[]; detach?: boolean; issueClosure?: IssueClosure | null } = {}) =>
    invoke<any>("apply_invoice_template_table", { profileName, templateName, templateRevisionId: wireRecordId(templateRevisionId), fieldBindings, existingTables, detach, issueClosure, clearIssueClosure: issueClosure === null }),
  renderTemplate: (path: string) => invoke<string>("render_template", { path }),
  getTypstStatus: () => invoke<{ available: boolean; version: string; error: string }>("get_typst_status"),
  previewDocumentPdf: (profileName: string, document: Pick<DocumentSnapshot, "document_id" | "document_revision">, layout: TextPdfLayout | null = null) =>
    invoke<ArrayBuffer>("preview_document_pdf", {
      profileName, documentId: wireRecordId(document.document_id), documentRevision: document.document_revision, layout,
    }).then(readDocumentFile),
  renderTextPdf: (profileName: string, text: string, layout: TextPdfLayout | null) =>
    invoke<ArrayBuffer>("render_text_pdf", { profileName, text, layout }).then(readDocumentFile),
  renderInvoicePdf: (profileName: string, templateSource: string, dataJson: string) =>
    invoke<ArrayBuffer>("render_invoice_pdf", { profileName, templateSource, dataJson }).then(readDocumentFile),
  textTemplateOutline: (source: string, tables: Array<{ name: string; columns: string[] }>) =>
    invoke<TextTemplateOutline>("text_template_outline", { source, tables }),
  textTemplateSample: (source: string, linkedRows: Record<string, Record<string, unknown>>) =>
    invoke<string>("text_template_sample", { source, linkedRows }),
  textTemplatePreview: (source: string, dataJson: string) =>
    invoke<TextTemplatePreviewSegment[]>("text_template_preview", { source, dataJson }),
  renderTextInvoice: (templateSource: string, dataJson: string) =>
    invoke<string>("render_text_invoice", { templateSource, dataJson }),
};
