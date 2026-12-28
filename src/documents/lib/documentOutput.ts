import type { documentsApi, InvoiceTemplateFormat } from "../api.ts";
import { DocumentState, type DocumentSnapshot } from "./documentSnapshot.ts";

export async function loadDocumentOutput(
  api: Pick<typeof documentsApi, "getDocumentOutput" | "renderTextInvoice" | "previewInvoiceDraft">,
  profile: string,
  document: Pick<DocumentSnapshot, "state" | "document_id" | "version_number" | "data_json">,
  template?: { format: InvoiceTemplateFormat; source_code: string },
) {
  if (document.state === DocumentState.Finalized) {
    const output = await api.getDocumentOutput(profile, document.document_id, document.version_number);
    if (typeof output === "string") {
      return { kind: "text", text: output, bytes: new TextEncoder().encode(output) } as const;
    }
    return { kind: "pdf", bytes: new Uint8Array(output) } as const;
  }
  if (!template?.source_code) return;
  if (template.format === "text") {
    const text = await api.renderTextInvoice(template.source_code, document.data_json);
    return { kind: "text", text } as const;
  }
  const pages = await api.previewInvoiceDraft(template.source_code, document.data_json);
  return { kind: "draft", pages } as const;
}
