import type { InvoiceTemplateFormat, TextPdfLayout } from "@/documents/api";
export type InvoiceTemplateSummary = {
  format: InvoiceTemplateFormat;
  templateVersionId: string;
  templateName: string;
  inputTableName: string;
  version: number;
  sourceCode: string;
  compilerVersion: string;
  pdfLayout: TextPdfLayout | null;
  sourceSha256: string;
  createdAt: string;
  fieldBindings: InvoiceTemplateFieldBinding[];
};

export type InvoiceTemplateFieldBinding = {
  fieldPath: string;
  collectionPath: string;
  columnName: string;
  sourceTableName: string;
  sourceColumnName: string;
};

export function invoiceTemplatesFromResponse(response: unknown): InvoiceTemplateSummary[] {
  const root = response && typeof response === "object" ? response as Record<string, unknown> : {};
  const templates = Array.isArray(root.templates) ? root.templates : [];
  return templates.flatMap<InvoiceTemplateSummary>((raw) => {
    const item = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const templateName = String(item.template_name ?? item.templateName ?? "").trim();
    const inputTableName = String(item.input_table_name ?? item.inputTableName ?? "").trim();
    if (!templateName || !inputTableName) return [];
    const version = Number(item.version ?? 0);
    const rawBindings = Array.isArray(item.field_bindings) ? item.field_bindings : Array.isArray(item.fieldBindings) ? item.fieldBindings : [];
    return [{
      format: item.format === "text" ? "text" : "typst",
      templateVersionId: String(item.id ?? item.template_version_id ?? item.templateVersionId ?? "").trim(),
      templateName,
      inputTableName,
      version: Number.isSafeInteger(version) && version > 0 ? version : 0,
      sourceCode: String(item.source_code ?? item.sourceCode ?? ""),
      pdfLayout: (item.pdf_layout ?? item.pdfLayout ?? null) as TextPdfLayout | null,
      compilerVersion: String(item.renderer_version ?? item.rendererVersion ?? "").trim(),
      sourceSha256: String(item.source_sha256 ?? item.sourceSha256 ?? "").trim(),
      createdAt: String(item.created_at ?? item.createdAt ?? "").trim(),
      fieldBindings: rawBindings.flatMap((rawBinding) => {
        const binding = rawBinding && typeof rawBinding === "object" ? rawBinding as Record<string, unknown> : {};
        const fieldPath = String(binding.field_path ?? binding.fieldPath ?? "").trim();
        const columnName = String(binding.column_name ?? binding.columnName ?? "").trim();
        if (!fieldPath || !columnName) return [];
        return [{
          fieldPath,
          collectionPath: String(binding.collection_path ?? binding.collectionPath ?? "").trim(),
          columnName,
          sourceTableName: String(binding.source_table_name ?? binding.sourceTableName ?? "").trim(),
          sourceColumnName: String(binding.source_column_name ?? binding.sourceColumnName ?? "").trim(),
        }];
      }),
    }];
  }).sort((left, right) => left.templateName.localeCompare(right.templateName));
}
