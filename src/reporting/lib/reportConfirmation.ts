import type { translate } from "@/i18n";
import type { ConfirmRequest } from "@/shared/utils/confirmService";
import { isPublished, type AssetSummary, type VersionSummary } from "./contracts.ts";

type Summary = Pick<AssetSummary, "title" | "id" | "retired" | "published_version">;

export function retireConfirmation(t: typeof translate, asset: Summary): ConfirmRequest {
  const action = t(asset.retired ? "reports-unarchive" : "reports-archive");
  return {
    title: `${action} · ${asset.title || asset.id}`,
    description: t(asset.retired ? "impact-report-unarchive" : "impact-report-archive"),
    confirmLabel: action,
    tone: "warning",
  };
}

export function publishConfirmation(t: typeof translate, asset: Summary): ConfirmRequest {
  const action = t("reports-publish");
  return {
    title: `${action} · ${asset.title || asset.id}`,
    description: isPublished(asset)
      ? t("impact-report-republish", { version: asset.published_version })
      : t("impact-report-publish"),
    confirmLabel: action,
    tone: "warning",
  };
}

export function restoreConfirmation(t: typeof translate, asset: Summary, version: VersionSummary["version"], dirty: boolean): ConfirmRequest {
  return {
    title: t("impact-report-restore", { report: asset.title || asset.id, version }),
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
