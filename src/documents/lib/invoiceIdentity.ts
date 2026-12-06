const IDENTIFIER_FIELDS = [
  "invoice_number",
  "invoiceNumber",
  "document_number",
  "documentNumber",
  "invoice_no",
  "invoiceNo",
  "number",
];

function invoiceObject(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    try { return invoiceObject(JSON.parse(value)); } catch { return null; }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function invoiceIdentifier(value: unknown): string {
  const data = invoiceObject(value);
  if (!data) return "";
  for (const field of IDENTIFIER_FIELDS) {
    const candidate = data[field];
    if (typeof candidate === "string" || typeof candidate === "number") {
      const identifier = String(candidate).trim();
      if (identifier) return identifier;
    }
  }
  return "";
}

export function invoiceFileStem(prefix: string, fallbackId: string, value: unknown): string {
  const safePrefix = prefix.trim() || "invoice";
  const suffix = invoiceIdentifier(value) || fallbackId.trim() || "draft";
  const portable = `${safePrefix}-${suffix}`
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[. -]+|[. -]+$/g, "")
    .slice(0, 120);
  return portable || "invoice";
}
