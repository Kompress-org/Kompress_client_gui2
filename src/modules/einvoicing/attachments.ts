const media = new Map([
  ["pdf", "application/pdf"],
  ["ods", "application/vnd.oasis.opendocument.spreadsheet"],
  ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["csv", "text/csv"],
]);

export const attachmentAccept = Array.from(media.keys(), extension => "." + extension).join(",");
// Leave space for base64 expansion and record metadata in the 4 MiB record RPC.
export const attachmentLimitMiB = 2;

export function attachmentTarget(sourceTable?: string) {
  switch (sourceTable) {
    case "einvoices": return { table: "einvoice_attachments", parent: "Invoice" };
    case "einvoice_credit_notes": return { table: "einvoice_credit_note_attachments", parent: "Credit note" };
    case "einvoice_corrections": return { table: "einvoice_correction_attachments", parent: "Correction" };
  }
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
  file: Pick<File, "name" | "size" | "arrayBuffer">,
  current: () => boolean,
  insert: (table: string, data: Record<string, string>) => Promise<unknown>,
) {
  if (!current()) return;
  const dot = file.name.lastIndexOf(".");
  const mime = media.get(file.name.slice(dot + 1).toLowerCase());
  if (!mime || dot <= 0 || file.name.trim() !== file.name || /[/\\\p{Cc}]/u.test(file.name)) {
    return "postman-attachment-type";
  }
  if (!file.size || file.size > attachmentLimitMiB * 1024 * 1024) return "postman-attachment-size";
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!current()) return;
  if (bytes.length !== file.size) return "postman-attachment-size";
  await insert(target.table, {
    [target.parent]: String(record),
    "Document ID": file.name,
    "File name": file.name,
    "MIME type": mime,
    Content: base64(bytes),
  });
  return current() ? "postman-attachment-added" : undefined;
}
