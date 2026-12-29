import type { TextTemplateAttachment } from "@/documents/api";
import type { translate } from "@/i18n";
import { requestConfirm } from "../../shared/utils/confirmService.ts";

export async function activateDocumentTemplate<T extends { success: boolean }>(t: typeof translate, target: {
  profile: string;
  name: string;
  version: string;
  versionId: string;
  tables: string[];
  attachment?: TextTemplateAttachment;
  replacing?: boolean;
  current: () => boolean;
  profileCurrent: () => boolean;
  sessionCurrent: () => boolean;
  invalidate: () => void;
  verify?: () => Promise<void>;
  publish?: () => Promise<string>;
  apply: (versionId: string) => Promise<T>;
}): Promise<T | null> {
  if (!target.current()) return null;
  const validVersion = (id: string) => /^[1-9]\d*$/.test(id);
  if (!target.publish && !validVersion(target.versionId)) throw new Error(t("print-invoice-template-version-missing"));
  const action = t(target.publish ? "impact-report-template-publish" : "impact-report-template-activate");
  const links = target.attachment?.lists.map(list => list.table_name + "." + list.parent_link);
  const approved = await requestConfirm({
    title: `${action} · ${target.name} · ${target.version}`,
    description: [
      target.publish && t("impact-report-template-library"),
      target.tables.length > 0 && t("impact-report-template-tables", { count: target.tables.length, tables: target.tables.join(", ") }),
      target.attachment && t("impact-report-template-attach", { root: target.attachment.root_table }),
      links?.length && t("impact-report-template-links", { count: links.length, links: links.join(", ") }),
      target.replacing && t("impact-report-template-replace"),
      t("impact-report-template-profile", { profile: target.profile }),
    ].filter(Boolean).join(" "),
    confirmLabel: action,
    tone: "warning",
  });
  if (!approved || !target.current() || !target.profileCurrent()) return null;
  if (target.verify) {
    await target.verify();
    if (!target.current() || !target.profileCurrent()) return null;
  }
  const id = target.publish ? await target.publish() : target.versionId;
  // Once publication starts, leaving the page must not strand the new version.
  if (!target.profileCurrent()) return null;
  if (!validVersion(id)) throw new Error(t("print-invoice-template-version-missing"));
  const result = await target.apply(id);
  if (result.success && target.sessionCurrent()) target.invalidate();
  return target.current() ? result : null;
}
