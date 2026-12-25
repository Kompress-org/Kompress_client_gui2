import type { XmlMappingSummary } from "./api.ts";

export const XmlDirection = { Both: 1, Export: 2, Import: 3 } as const;
export type XmlMappingNode = {
  path: string; column: string; via_column: string; repeat_table: string;
  direction: typeof XmlDirection[keyof typeof XmlDirection];
};
export type XmlMapping = XmlMappingSummary & { profile_name: string; namespaces: { prefix: string; uri: string }[]; nodes: XmlMappingNode[] };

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

export function attachmentTarget(mapping: XmlMapping) {
  if (!["Invoice", "CreditNote"].includes(mapping.root_element)) return;
  const namespaces = new Map(mapping.namespaces.map(({ prefix, uri }) => [prefix, uri]));
  const aggregate = "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2";
  const basic = "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2";
  const path = (node: XmlMappingNode) => node.path.split("/").map(part => {
    if (part.startsWith("@")) return part;
    const colon = part.indexOf(":");
    const uri = namespaces.get(colon < 0 ? "" : part.slice(0, colon));
    return (uri === aggregate ? "cac:" : uri === basic ? "cbc:" : "?:") + part.slice(colon + 1);
  }).join("/");
  const field = (name: string, repeat = false) => {
    const matches = mapping.nodes.filter(node =>
      (node.direction === XmlDirection.Both || node.direction === XmlDirection.Export) && path(node) === name);
    const node = matches[0];
    if (matches.length === 1 && node.column && !node.via_column && !!node.repeat_table === repeat) return node;
  };
  const groups = mapping.nodes.filter(node => node.repeat_table && node.direction !== XmlDirection.Import)
    .map(path).filter(name => /^cac:AdditionalDocumentReference(?:\[[1-9]\d*\])?$/.test(name));
  if (groups.length !== 1) return;
  const [group] = groups;
  const file = group + "/cac:Attachment/cbc:EmbeddedDocumentBinaryObject";
  const parent = field(group, true);
  const document = field(group + "/cbc:ID")?.column;
  const content = field(file)?.column;
  const mime = field(file + "/@mimeCode")?.column;
  const filename = field(file + "/@filename")?.column;
  if (!parent || !document || !content || !mime || !filename) return;
  if (new Set([parent.column, document, content, mime, filename]).size !== 5) return;
  return { table: parent.repeat_table, parent: parent.column, document, content, mime, filename };
}

// A file can be added before Check determines the layout. All layouts
// must therefore write the same record.
export function sharedAttachmentTarget(mappings: XmlMapping[]) {
  const targets = mappings.map(attachmentTarget);
  return targets.every(target => JSON.stringify(target) === JSON.stringify(targets[0])) ? targets[0] : undefined;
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
    [target.document]: file.name,
    [target.filename]: file.name,
    [target.mime]: mediaType(file),
    [target.content]: base64(bytes),
  });
  return current() ? "postman-attachment-added" : undefined;
}
