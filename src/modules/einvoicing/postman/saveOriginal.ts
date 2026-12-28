import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { translate as tr } from "@/i18n";
import { DocumentSource, einvoicingApi, OriginalFile } from "../api";

export type StoredTarget = { profile_name: string; channel: string; id: string };
export const StoredFile = { Pdf: "pdf", ...OriginalFile } as const;
export type StoredFile = typeof StoredFile[keyof typeof StoredFile];
export const storedFileLabels: Record<StoredFile, string> = {
  [StoredFile.Pdf]: "print-invoice-save-pdf", [StoredFile.Inbox]: "postman-save-xml", [StoredFile.Delivery]: "postman-save-xml",
  [StoredFile.Evidence]: "postman-save-evidence", [StoredFile.Envelope]: "postman-save-envelope",
};

const files = {
  pdf: async (target: StoredTarget): Promise<Uint8Array> => (await einvoicingApi.invoicePdf(DocumentSource.Inbox, target)).bytes,
  original: einvoicingApi.originalFile,
  /** Asks the person for the place. */
  write: async (name: string, extension: string, bytes: Uint8Array) => {
    const path = await save({ defaultPath: `${name}.${extension}`, filters: [{ name: extension.toUpperCase(), extensions: [extension] }] });
    if (path) await writeFile(path, bytes);
  },
};

/** Puts one stored file where the person chooses, unchanged. Nobody has to read its code on the screen. */
export async function saveOriginal(file: StoredFile, target: StoredTarget, name: string, api = files) {
  if (file === StoredFile.Pdf) return api.write(name, "pdf", await api.pdf(target));
  const content = await api.original(file, target);
  if (!content) throw new Error(tr("postman-no-evidence"));
  await api.write(name, file === StoredFile.Evidence ? "json" : "xml", new TextEncoder().encode(content));
}
