import type { translate } from "@/i18n";
import type { ConfirmRequest } from "@/shared/utils/confirmService";

export function profileCreationReview(t: typeof translate, profile: string, currency: string, dirty: boolean, table?: string): ConfirmRequest | null {
  if (!currency && !dirty) return null;
  return {
    title: table ? t("impact-create-table", { table }) : `${t("profile-create")} · ${profile}`,
    description: [
      currency && t("impact-currency", { profile, currency }),
      dirty && t("impact-create-discard"),
    ].filter(Boolean).join(" "),
    destructive: dirty,
    tone: dirty ? "danger" : "warning",
    confirmLabel: t(table ? "msg-create-table" : "profile-create"),
  };
}
