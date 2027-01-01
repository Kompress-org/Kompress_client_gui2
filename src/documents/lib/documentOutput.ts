import type { documentsApi, InvoiceTemplateFormat } from "../api.ts";
import { DocumentState, type DocumentSnapshot } from "./documentSnapshot.ts";

export function isRendererBusy(cause: unknown): boolean {
  if (typeof cause === "string") {
    try { cause = JSON.parse(cause); } catch { return false; }
  }
  return typeof cause === "object" && cause !== null && "kind" in cause && cause.kind === "document-renderer-busy";
}

// The native command prefixes the binary PDF with one line of JSON.
export function readDocumentFile(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  const end = bytes.indexOf(10);
  if (end < 0) throw new Error("Missing document metadata");
  const metadata: { text: string | null; pages: number; compiler_version: string; warnings: string[] } =
    JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, end)));
  const pdf = bytes.slice(end + 1);
  if (metadata.text === null && !pdf.length) throw new Error("Missing document PDF");
  return { ...metadata, pdf };
}

export async function loadDocumentOutput(
  api: Pick<typeof documentsApi, "getDocumentOutput" | "renderTextInvoice" | "previewDocumentPdf">,
  profile: string,
  document: Pick<DocumentSnapshot, "state" | "document_id" | "document_revision" | "data_json">,
  template?: { format: InvoiceTemplateFormat; source_code: string },
) {
  if (document.state === DocumentState.Issued) {
    const { text, pdf, pages } = await api.getDocumentOutput(profile, document.document_id, document.document_revision);
    if (text !== null) {
      const printable = pdf.length ? { bytes: pdf, pages } : undefined;
      return { kind: "text", text, bytes: new TextEncoder().encode(text), printable } as const;
    }
    return { kind: "pdf", bytes: pdf, pages } as const;
  }
  if (!template?.source_code) return;
  if (template.format === "text") {
    const text = await api.renderTextInvoice(template.source_code, document.data_json);
    return { kind: "text", text, printable: undefined } as const;
  }
  const { pdf, warnings } = await api.previewDocumentPdf(profile, document);
  return { kind: "draft", pdf, warnings } as const;
}
