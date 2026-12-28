import { attachmentExtension, ublNamespaces } from "../attachments.ts";

/** `extension` is missing for a format that an invoice should not carry. Such a file can only be saved. */
export type EmbeddedFile = { name: string; extension?: string; description: string; content: string };
type XmlNode = Pick<Element, "localName" | "namespaceURI" | "textContent" | "getAttribute"> & { children: Iterable<XmlNode> };

const parseXml = (xml: string): XmlNode => new DOMParser().parseFromString(xml, "application/xml").documentElement;

/** The files a supplier put inside the invoice. */
export function embeddedFiles(xml: string, parse = parseXml): EmbeddedFile[] {
  const { aggregate, basic } = ublNamespaces;
  const all = (node: XmlNode | undefined, uri: string, name: string) =>
    [...node?.children ?? []].filter(child => child.namespaceURI === uri && child.localName === name);
  return all(parse(xml), aggregate, "AdditionalDocumentReference").flatMap(reference => {
    const [attachment] = all(reference, aggregate, "Attachment");
    const [file] = all(attachment, basic, "EmbeddedDocumentBinaryObject");
    const content = file?.textContent?.replace(/\s/g, "");
    if (!content) return [];
    const text = (name: string) => all(reference, basic, name)[0]?.textContent?.trim() ?? "";
    // The supplier chose this name, so no folder in it is followed.
    const name = (file.getAttribute("filename") || text("ID")).split(/[/\\]/).at(-1)!.replace(/\p{Cc}/gu, "").trim();
    const extension = attachmentExtension(file.getAttribute("mimeCode")?.trim().toLowerCase() ?? "");
    return [{ name, extension, description: text("DocumentDescription"), content }];
  });
}
