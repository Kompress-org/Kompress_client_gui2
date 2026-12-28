import type { translate } from "@/i18n";
import { requestConfirm } from "../../shared/utils/confirmService.ts";

export async function activateDocumentTemplate<T>(t: typeof translate, target: {
  profile: string;
  name: string;
  version: string;
  versionId: string;
  tables: string[];
  current: () => boolean;
  publish?: () => Promise<string>;
  apply: (versionId: string) => Promise<T>;
}): Promise<T | null> {
  if (!target.current()) return null;
  const validVersion = (id: string) => /^[1-9]\d*$/.test(id);
  if (!target.publish && !validVersion(target.versionId)) throw new Error(t("print-invoice-template-version-missing"));
  const action = t(target.publish ? "impact-report-template-publish" : "impact-report-template-activate");
  const approved = await requestConfirm({
    title: `${action} · ${target.name} · ${target.version}`,
    description: [
      target.publish && t("impact-report-template-library"),
      target.tables.length
        ? t("impact-report-template-tables", { count: target.tables.length, tables: target.tables.join(", ") })
        : t("impact-report-template-replace"),
      t("impact-report-template-profile", { profile: target.profile }),
    ].filter(Boolean).join(" "),
    confirmLabel: action,
    tone: "warning",
  });
  if (!approved || !target.current()) return null;
  const id = target.publish ? await target.publish() : target.versionId;
  if (!target.current()) return null;
  if (!validVersion(id)) throw new Error(t("print-invoice-template-version-missing"));
  return target.apply(id);
}
