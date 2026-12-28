import { translate as tr } from "@/i18n";
import { requestConfirm } from "@/shared/utils/confirmService";
import type { Entry, StoreFile } from "./api";

const mediaTypes = new Map([
  ["pdf", "application/pdf"], ["xml", "application/xml"], ["txt", "text/plain"],
  ["png", "image/png"], ["jpg", "image/jpeg"], ["jpeg", "image/jpeg"],
]);

export async function archivePickedFile(
  profile: string, path: string, isCurrent: () => boolean,
  read: (path: string) => Promise<Uint8Array>, store: (profile: string, file: StoreFile) => Promise<Entry>,
) {
  const name = path.split(/[\\/]/).pop() || path;
  const extension = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  const mediaType = mediaTypes.get(extension) ?? "application/octet-stream";
  if (!isCurrent() || !await requestConfirm({
    title: tr("legal-archive-store"),
    description: tr("legal-archive-file-scope", { profile, name, type: mediaType }),
    confirmLabel: tr("legal-archive-store"),
    tone: "warning",
  }) || !isCurrent()) return;
  const content = await read(path);
  if (!isCurrent()) return;
  return store(profile, { title: name, media_type: mediaType, content });
}
