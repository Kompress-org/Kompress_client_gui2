import type { documentsApi, InvoiceTemplateFormat } from "../api.ts";
import { DocumentState, type DocumentSnapshot } from "./documentSnapshot.ts";

export async function loadDocumentOutput(
  api: Pick<typeof documentsApi, "getDocumentOutput" | "renderTextInvoice" | "previewInvoiceDraft">,
  profile: string,
  document: Pick<DocumentSnapshot, "state" | "document_id" | "version_number" | "data_json">,
  template: { format: InvoiceTemplateFormat; source_code: string },
) {
  if (document.state === DocumentState.Finalized) {
    const bytes = new Uint8Array(await api.getDocumentOutput(profile, document.document_id, document.version_number));
    if (template.format === "text") {
      return { kind: "text", text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), bytes } as const;
    }
    return { kind: "pdf", bytes } as const;
  }
  if (template.format === "text") {
    const text = await api.renderTextInvoice(template.source_code, document.data_json);
    return { kind: "text", text } as const;
  }
  const pages = await api.previewInvoiceDraft(template.source_code, document.data_json);
  return { kind: "draft", pages } as const;
}
