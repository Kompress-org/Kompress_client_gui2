import type { XmlMappingSummary } from "./api.ts";

export const XmlDirection = { Both: 1, Export: 2, Import: 3 } as const;
export type XmlMappingNode = {
  path: string; column: string; via_column: string; repeat_table: string;
  direction: typeof XmlDirection[keyof typeof XmlDirection];
};
export type XmlMapping = XmlMappingSummary & { profile_name: string; nodes: XmlMappingNode[] };

// Some webviews report a generic type or an archive type for spreadsheets.
const fallbackTypes = new Map([
  ["pdf", "application/pdf"],
  ["ods", "application/vnd.oasis.opendocument.spreadsheet"],
  ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["csv", "text/csv"],
]);

function mediaType(file: Pick<File, "name" | "type">) {
  const dot = file.name.lastIndexOf(".");
  const extension = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : "";
  const type = file.type.split(";", 1)[0].trim().toLowerCase();
  if (!type || type === "application/octet-stream"
    || (extension === "csv" && ["application/vnd.ms-excel", "text/plain", "application/csv"].includes(type))
    || (["ods", "xlsx"].includes(extension) && ["application/zip", "application/x-zip-compressed"].includes(type))) {
    return fallbackTypes.get(extension) ?? "application/octet-stream";
  }
  return type;
}

// Keep an encoded row and metadata below the desktop TablesDataClient's
// default 4 MiB response limit when a saved attachment is opened again.
export const attachmentLimitMiB = 2;

export function attachmentTarget(sourceTable?: string) {
  switch (sourceTable) {
    case "einvoices": return { table: "einvoice_attachments", parent: "Invoice" };
    case "einvoice_credit_notes": return { table: "einvoice_credit_note_attachments", parent: "Credit note" };
    case "einvoice_corrections": return { table: "einvoice_correction_attachments", parent: "Correction" };
  }
}

export function exportsAttachments(mapping: XmlMapping) {
  const target = attachmentTarget(mapping.table_name);
  if (!target || mapping.root_element !== (mapping.table_name === "einvoice_credit_notes" ? "CreditNote" : "Invoice")) return false;
  const group = "cac:AdditionalDocumentReference";
  const file = group + "/cac:Attachment/cbc:EmbeddedDocumentBinaryObject";
  const exports = (path: string, column: string, table = "") => mapping.nodes.some(node =>
    node.path === path && node.column === column && node.repeat_table === table && !node.via_column
    && (node.direction === XmlDirection.Both || node.direction === XmlDirection.Export));
  return exports(group, target.parent, target.table)
    && exports(group + "/cbc:ID", "Document ID")
    && exports(file, "Content")
    && exports(file + "/@mimeCode", "MIME type")
    && exports(file + "/@filename", "File name");
}

function base64(data: Uint8Array) {
  // Whole triples keep padding confined to the last block.
  const block = 3 * 8192;
  let result = "";
  for (let offset = 0; offset < data.length; offset += block) {
    result += btoa(String.fromCharCode(...data.subarray(offset, offset + block)));
  }
  return result;
}

export async function attachDocument(
  target: NonNullable<ReturnType<typeof attachmentTarget>>,
  record: number,
  file: Pick<File, "name" | "type" | "size" | "arrayBuffer">,
  current: () => boolean,
  insert: (table: string, data: Record<string, string>) => Promise<unknown>,
) {
  if (!current()) return;
  if (!file.name || file.name === "." || file.name === ".." || file.name.trim() !== file.name || /[/\\\p{Cc}]/u.test(file.name)) {
    return "postman-attachment-name";
  }
  if (!file.size || file.size > attachmentLimitMiB * 1024 * 1024) return "postman-attachment-size";
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!current()) return;
  if (bytes.length !== file.size) return "postman-attachment-size";
  await insert(target.table, {
    [target.parent]: String(record),
    "Document ID": file.name,
    "File name": file.name,
    "MIME type": mediaType(file),
    Content: base64(bytes),
  });
  return current() ? "postman-attachment-added" : undefined;
}
