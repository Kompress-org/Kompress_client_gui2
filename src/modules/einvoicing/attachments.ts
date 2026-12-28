import type { XmlMappingSummary } from "./api.ts";

export const XmlDirection = { Both: 1, Export: 2, Import: 3 } as const;
export type XmlMappingNode = {
  path: string; column: string; via_column: string; repeat_table: string;
  direction: typeof XmlDirection[keyof typeof XmlDirection];
};
export type XmlMapping = XmlMappingSummary & { profile_name: string; namespaces: { prefix: string; uri: string }[]; nodes: XmlMappingNode[] };

// The formats iPoštár and Peppol accept inside an invoice.
const attachmentTypes = new Map([
  ["pdf", "application/pdf"],
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["csv", "text/csv"],
  ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ["ods", "application/vnd.oasis.opendocument.spreadsheet"],
]);
export const attachmentExtensions = [...attachmentTypes.keys()];

export function attachmentExtension(mime: string) {
  return attachmentExtensions.find(name => attachmentTypes.get(name) === mime);
}

// Some webviews report a generic type or an archive type, then the extension decides.
function mediaType(file: Pick<File, "name" | "type">) {
  const type = file.type.split(";", 1)[0].trim().toLowerCase();
  if ([...attachmentTypes.values()].includes(type)) return type;
  const dot = file.name.lastIndexOf(".");
  return dot > 0 ? attachmentTypes.get(file.name.slice(dot + 1).toLowerCase()) : undefined;
}

// The provider's only limit counts the finished XML and the server checks it there.
// A file that exceeds it alone could never be sent.
export const documentLimitMB = 5;

export const ublNamespaces = {
  aggregate: "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
  basic: "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
};

export function attachmentTarget(mapping: XmlMapping) {
  if (!["Invoice", "CreditNote"].includes(mapping.root_element)) return;
  const namespaces = new Map(mapping.namespaces.map(({ prefix, uri }) => [prefix, uri]));
  const { aggregate, basic } = ublNamespaces;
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
  const description = field(group + "/cbc:DocumentDescription")?.column;
  if (!parent || !document || !content || !mime || !filename) return;
  const columns = [parent.column, document, content, mime, filename, ...(description ? [description] : [])];
  if (new Set(columns).size !== columns.length) return;
  return { table: parent.repeat_table, parent: parent.column, document, content, mime, filename, description };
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
  description: string,
  current: () => boolean,
  insert: (table: string, data: Record<string, string>) => Promise<unknown>,
) {
  if (!current()) return;
  if (!file.name || file.name === "." || file.name === ".." || file.name.trim() !== file.name || /[/\\\p{Cc}]/u.test(file.name)) {
    return "postman-attachment-name";
  }
  const mime = mediaType(file);
  if (!mime) return "postman-attachment-type";
  if (!file.size || Math.ceil(file.size / 3) * 4 > documentLimitMB * 1_000_000) return "postman-attachment-size";
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!current()) return;
  if (bytes.length !== file.size) return "postman-attachment-size";
  await insert(target.table, {
    [target.parent]: String(record),
    [target.document]: file.name,
    [target.filename]: file.name,
    [target.mime]: mime,
    [target.content]: base64(bytes),
    ...(target.description && description.trim() ? { [target.description]: description.trim() } : {}),
  });
  return current() ? "postman-attachment-added" : undefined;
}
