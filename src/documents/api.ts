import { invoke, wireRecordId, type RecordId } from "@/shared/api/transport";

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

export type InvoiceTemplateFormat = "typst" | "text";

export type InvoiceSource = {
  profile_name: string;
  table_name: string;
  table_def_id: string;
  record_id: string;
};

export type PreparedInvoice = {
  data_json: string;
  source_records: InvoiceSource[];
  collection_rows: number;
  linked_records: number;
};

export const documentsApi = {
  listDocuments: (profileName: string, tableName: string | null) =>
    invoke<any>("list_documents", { profileName, tableName }),
  listEnabledDocumentTemplates: (profileName: string) =>
    invoke<any>("list_enabled_document_templates", { profileName }),
  listDocumentTemplates: (format: InvoiceTemplateFormat, search = "") =>
    invoke<any>("list_document_templates", { search, format }),
  registerInvoiceTemplate: (templateName: string, inputTableName: string, templateSource: string, rendererVersion: string, format: InvoiceTemplateFormat, pdfLayout?: TextPdfLayout) =>
    invoke<any>("register_invoice_template", { templateName, inputTableName, templateSource, rendererVersion, format, pdfLayout }),
  prepareInvoiceDocument: (profileName: string, templateName: string, expectedTemplateVersionId: RecordId, recordId: RecordId) =>
    invoke<PreparedInvoice>("prepare_invoice_document", {
      profileName, templateName, expectedTemplateVersionId: wireRecordId(expectedTemplateVersionId), recordId: wireRecordId(recordId),
    }),
  generateInvoiceDocument: (profileName: string, templateName: string, expectedTemplateVersionId: RecordId, dataJson: string, sourceRecords: InvoiceSource[]) =>
    invoke<any>("generate_invoice_document", {
      profileName, templateName, expectedTemplateVersionId: wireRecordId(expectedTemplateVersionId), dataJson, sourceRecords,
    }),
  getDocument: (profileName: string, id: RecordId) => invoke<any>("get_document", { profileName, id: wireRecordId(id) }),
  getDocumentVersion: (profileName: string, id: RecordId, version: number) =>
    invoke<any>("get_document_version", { profileName, id: wireRecordId(id), version }),
  getDocumentTemplate: (profileName: string, documentId: RecordId, templateVersionId: RecordId) =>
    invoke<any>("get_document_template", { profileName, documentId: wireRecordId(documentId), templateVersionId: wireRecordId(templateVersionId) }),
  saveDocument: (payload: any) => invoke<any>("save_document", { payload }),
  updateDocument: (profileName: string, documentId: RecordId, expectedVersionNumber: number, dataJson: string) =>
    invoke<any>("update_document", { profileName, expectedVersionNumber, documentId: wireRecordId(documentId), dataJson }),
  parseInvoiceTemplateContract: (templateSource: string, format: InvoiceTemplateFormat) =>
    invoke<string[]>("parse_invoice_template_contract", { templateSource, format }),
  applyInvoiceTemplateTable: (profileName: string, templateName: string, templateVersionId: RecordId, tables: any[], fieldBindings: any[]) =>
    invoke<any>("apply_invoice_template_table", { profileName, templateName, templateVersionId: wireRecordId(templateVersionId), tables, fieldBindings }),
  renderTemplate: (path: string) => invoke<string>("render_template", { path }),
  getTypstStatus: () => invoke<{ available: boolean; version: string; error: string }>("get_typst_status"),
  renderTextPdf: (text: string, layout: TextPdfLayout | null) =>
    invoke<{ pdf: number[]; pages: number }>("render_text_pdf", { text, layout }),
  renderInvoicePdf: (templateSource: string, dataJson: string) =>
    invoke<{ pdf: number[]; compiler_version: string }>("render_invoice_pdf", { templateSource, dataJson }),
  textTemplateOutline: (source: string, tables: Array<{ name: string; columns: string[] }>) =>
    invoke<TextTemplateOutline>("text_template_outline", { source, tables }),
  textTemplateSample: (source: string, listRows: Record<string, number>, linkedRows: Record<string, Record<string, unknown>>) =>
    invoke<string>("text_template_sample", { source, listRows, linkedRows }),
  textTemplatePreview: (source: string, dataJson: string) =>
    invoke<TextTemplatePreviewSegment[]>("text_template_preview", { source, dataJson }),
  renderTextInvoice: (templateSource: string, dataJson: string) =>
    invoke<string>("render_text_invoice", { templateSource, dataJson }),
};
