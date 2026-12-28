import type { translate } from "@/i18n";
import type { ConfirmRequest } from "@/shared/utils/confirmService";
import type { AssetSummary } from "./contracts.ts";

type Summary = Pick<AssetSummary, "title" | "id" | "archived" | "published_version">;

export function archiveConfirmation(t: typeof translate, asset: Summary): ConfirmRequest {
  const action = t(asset.archived ? "reports-unarchive" : "reports-archive");
  return {
    title: `${action} · ${asset.title || asset.id}`,
    description: t(asset.archived ? "impact-report-unarchive" : "impact-report-archive"),
    confirmLabel: action,
    tone: "warning",
  };
}

export function publishConfirmation(t: typeof translate, asset: Summary): ConfirmRequest {
  const action = t("reports-publish");
  return {
    title: `${action} · ${asset.title || asset.id}`,
    description: asset.published_version
      ? t("impact-report-republish", { version: String(asset.published_version) })
      : t("impact-report-publish"),
    confirmLabel: action,
    tone: "warning",
  };
}

export function restoreConfirmation(t: typeof translate, asset: Summary, version: number, dirty: boolean): ConfirmRequest {
  return {
    title: t("impact-report-restore", { report: asset.title || asset.id, version: String(version) }),
    description: [t("impact-report-replace-draft"), dirty && t("impact-report-discard-edits")].filter(Boolean).join(" "),
    confirmLabel: t("impact-report-overwrite"),
    destructive: true,
  };
}

export function selectionConfirmation(t: typeof translate, report: string, savedTitle: string, newTitle?: string): ConfirmRequest {
  const action = t(newTitle === undefined ? "reports-delete-view" : "impact-report-replace-selection");
  return {
    title: `${action} · ${savedTitle}`,
    description: newTitle === undefined
      ? t("impact-report-delete-view", { report })
      : t("impact-report-overwrite-view", { report, name: newTitle }),
    confirmLabel: action,
    destructive: true,
  };
}
