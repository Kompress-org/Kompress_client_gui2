import type { InvoiceTemplateFormat, TextPdfLayout, TextTemplateAttachment } from "@/documents/api";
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
  // Fields the profile keeps for documents and XML, shown by the design or not.
  boundFields: string[];
  existingTables?: TextTemplateAttachment;
};

// A design may show fewer fields than the profile binds, but never an unbound one.
export function unboundFields(fieldPaths: string[], template: InvoiceTemplateSummary): string[] {
  return fieldPaths.filter((path) => !template.boundFields.includes(path));
}

export function invoiceTemplatesFromResponse(response: unknown): InvoiceTemplateSummary[] {
  const root = response && typeof response === "object" ? response as Record<string, unknown> : {};
  const templates = Array.isArray(root.templates) ? root.templates : [];
  return templates.flatMap<InvoiceTemplateSummary>((raw) => {
    const item = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const templateName = String(item.template_name ?? item.templateName ?? "").trim();
    const inputTableName = String(item.input_table_name ?? item.inputTableName ?? "").trim();
    if (!templateName || !inputTableName) return [];
    const version = Number(item.version ?? 0);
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
      ...(item.existing_tables ? { existingTables: item.existing_tables as TextTemplateAttachment } : {}),
      boundFields: ((item.field_bindings ?? item.fieldBindings ?? []) as Record<string, unknown>[])
        .map((binding) => String(binding.field_path ?? binding.fieldPath)),
    }];
  }).sort((left, right) => left.templateName.localeCompare(right.templateName));
}
