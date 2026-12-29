import type { translate } from "@/i18n";
import type { ConfirmRequest } from "@/shared/utils/confirmService";

export function isManagedDatabaseName(name: string) {
  return /^[a-z][a-z0-9_]{0,54}$/.test(name)
    && !name.endsWith("_archive")
    && !["postgres", "template0", "template1"].includes(name);
}

export function databaseCreationReview(t: typeof translate, name: string): ConfirmRequest | null {
  if (!isManagedDatabaseName(name)) return null;
  return {
    title: t("server-create-database"),
    description: t("impact-database", { name }),
    confirmLabel: t("server-create-database"),
    tone: "warning",
  };
}
