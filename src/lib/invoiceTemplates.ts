export type InvoiceTemplateSummary = {
  templateVersionId: string;
  templateName: string;
  inputTableName: string;
  version: number;
  sourceCode: string;
  compilerVersion: string;
  sourceSha256: string;
  createdAt: string;
};

export function invoiceTemplatesFromResponse(response: unknown): InvoiceTemplateSummary[] {
  const root = response && typeof response === "object" ? response as Record<string, unknown> : {};
  const templates = Array.isArray(root.templates) ? root.templates : [];
  return templates.flatMap((raw) => {
    const item = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const templateName = String(item.template_name ?? item.templateName ?? "").trim();
    const inputTableName = String(item.input_table_name ?? item.inputTableName ?? "").trim();
    if (!templateName || !inputTableName) return [];
    const version = Number(item.version ?? 0);
    return [{
      templateVersionId: String(item.id ?? item.template_version_id ?? item.templateVersionId ?? "").trim(),
      templateName,
      inputTableName,
      version: Number.isSafeInteger(version) && version > 0 ? version : 0,
      sourceCode: String(item.source_code ?? item.sourceCode ?? ""),
      compilerVersion: String(item.typst_compiler_version ?? item.typstCompilerVersion ?? "").trim(),
      sourceSha256: String(item.source_sha256 ?? item.sourceSha256 ?? "").trim(),
      createdAt: String(item.created_at ?? item.createdAt ?? "").trim(),
    }];
  }).sort((left, right) => left.templateName.localeCompare(right.templateName));
}
