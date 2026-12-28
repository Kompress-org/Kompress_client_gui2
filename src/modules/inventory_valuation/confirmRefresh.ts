import { translate as tr } from "@/i18n";
import { requestConfirm } from "@/shared/utils/confirmService";

export async function confirmInventoryRefresh(profile: string, poolCount: number | undefined, isCurrent: () => boolean) {
  const scope = tr("inventory-refresh-scope", { profile });
  return await requestConfirm({
    title: tr("inventory-refresh"),
    description: poolCount === undefined ? scope : `${scope} ${tr("inventory-refresh-pools", { count: poolCount })}`,
    confirmLabel: tr("inventory-refresh"),
    tone: "warning",
  }) && isCurrent();
}
