import { translate as tr } from "@/i18n";
import type { ConfirmRequest } from "@/shared/utils/confirmService";
import { integrationOrigin } from "@/shared/utils/integrationOrigin";
import type { Workspace } from "./api";

export function shopConnectionConfirmation(profile: string, saved: Pick<Workspace, "credential_configured" | "endpoint">,
  endpoint: string, currency: string): ConfirmRequest | null {
  if (!saved.credential_configured && !saved.endpoint) return null;
  const destination = integrationOrigin(endpoint);
  return {
    title: tr("impact-access-shop", { profile }),
    description: [
      tr("impact-access-shop-settings", { currency }),
      destination && tr("impact-access-destination", { destination }),
    ].filter(Boolean).join(" "),
    confirmLabel: tr("impact-access-shop-update"),
    tone: "warning",
  };
}
