import { join } from "@tauri-apps/api/path";
import { writeFile } from "@tauri-apps/plugin-fs";
import { translate as tr, translateRefusal } from "@/i18n";
import { DocumentSource, einvoicingApi, OriginalFile, type Channel, type ReceivedDocument } from "../api";
import { StoredFile } from "../postman/saveOriginal";
import { PdfAccess, pdfAccess } from "./state";

const reserved = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

/** A file name every system takes. The supplier chose its parts, so nothing in it may lead to another folder. */
export function fileStem(item: Pick<ReceivedDocument, "id" | "supplier_name" | "document_id" | "provider_document_id">) {
  const parts = [item.supplier_name, item.document_id || item.provider_document_id].map(part => part.trim()).filter(Boolean);
  const name = [...parts.join(" ").replace(/[<>:"/\\|?*]/g, "-").replace(/\s+/g, " ").replace(/\p{C}/gu, "")].slice(0, 200);
  // A file name has at most 255 bytes. The rest stays for the number of a copy and the extension.
  while (new TextEncoder().encode(name.join("")).length > 200) name.pop();
  const stem = name.join("").replace(/^[. ]+|[. ]+$/g, "");
  return !stem ? `invoice ${item.id}` : reserved.test(stem) ? `invoice ${stem}` : stem;
}

/** The envelope is an XML too, so it needs its own name beside the invoice. */
export const storedName = (item: Parameters<typeof fileStem>[0], file: StoredFile) =>
  file === StoredFile.Envelope ? `${fileStem(item)} SBDH` : fileStem(item);

export function numberedName(stem: string, extension: string, copy: number) {
  return copy > 1 ? `${stem} (${copy}).${extension}` : `${stem}.${extension}`;
}

/** The number of the system error is the same in every language. */
export function alreadyExists(cause: unknown) {
  return /\(os error (17|80|183)\)/.test(cause instanceof Error ? cause.message : String(cause));
}

const systemReasons: [string, number[]][] = [["received-disk-full", [28, 112]], ["received-folder-denied", [5, 13, 30]], ["received-folder-gone", [2, 3]]];

/** The system speaks its own language, so the usual reasons are told by their number. */
export function savingProblem(cause: unknown) {
  const code = Number(/\(os error (\d+)\)/.exec(cause instanceof Error ? cause.message : String(cause))?.[1]);
  const known = systemReasons.find(([, codes]) => codes.includes(code));
  return known ? tr(known[0]) : translateRefusal(cause);
}

export type Extension = "pdf" | "xml";
const files = {
  pdf: async (target: { profile_name: string; channel: string; id: string }) => (await einvoicingApi.invoicePdf(DocumentSource.Inbox, target)).bytes,
  xml: async (target: { profile_name: string; channel: string; id: string }) =>
    new TextEncoder().encode(await einvoicingApi.originalFile(OriginalFile.Inbox, target)),
  /** Refuses a name that is taken. */
  write: async (folder: string, name: string, bytes: Uint8Array) => writeFile(await join(folder, name), bytes, { createNew: true }),
};

async function writeNew(write: typeof files.write, folder: string, stem: string, extension: Extension, bytes: Uint8Array) {
  for (let copy = 1; ; copy++) {
    const name = numberedName(stem, extension, copy);
    try {
      await write(folder, name, bytes);
      return name;
    } catch (cause) {
      if (!alreadyExists(cause) || copy === 999) throw cause;
    }
  }
}

export type Saving = { item: ReceivedDocument; saved: string[]; noPdf: boolean; errors: string[] };

/** Puts the PDF and the XML of every document into the folder. Nothing there is overwritten and one failure stops nothing else. */
export async function saveDocuments(profile: string, folder: string, items: ReceivedDocument[], { api = files, channelOf, progress, goOn }: {
  api?: typeof files; channelOf: (item: ReceivedDocument) => Channel | undefined;
  progress: (done: number) => void; goOn: () => boolean;
}): Promise<Saving[]> {
  const results: Saving[] = [];
  for (const item of items) {
    if (!goOn()) break;
    const target = { profile_name: profile, channel: item.channel, id: item.id };
    const noPdf = !item.not_fetched && pdfAccess(item, channelOf(item)) === PdfAccess.None;
    const result: Saving = { item, saved: [], noPdf, errors: item.not_fetched ? [tr("received-not-fetched")] : [] };
    const wanted: Extension[] = item.not_fetched ? [] : noPdf ? ["xml"] : ["pdf", "xml"];
    for (const extension of wanted) {
      try {
        result.saved.push(await writeNew(api.write, folder, fileStem(item), extension, await api[extension](target)));
      } catch (cause) {
        result.errors.push(`${extension.toUpperCase()} · ${savingProblem(cause)}`);
      }
    }
    results.push(result);
    progress(results.length);
  }
  return results;
}
