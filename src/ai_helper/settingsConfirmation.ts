import { translate as tr } from "@/i18n";
import type { ConfirmRequest } from "@/shared/utils/confirmService";
import { integrationOrigin } from "@/shared/utils/integrationOrigin";
import type { AiHelperConfig, AiProviderPreset } from "./api";

export function aiSettingsConfirmation(saved: AiHelperConfig, draft: AiHelperConfig, preset: AiProviderPreset | undefined,
  storeKey: boolean): ConfirmRequest | null {
  const providerChanged = saved.provider !== draft.provider || saved.base_url.trim() !== draft.base_url.trim();
  const destination = integrationOrigin(draft.base_url.trim() || preset?.default_base_url || "");
  const local = (draft.provider === "ollama" || draft.provider === "lm_studio")
    && !!destination && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(destination).hostname);
  const activate = draft.enabled && (!saved.enabled || providerChanged);
  const grantTools = draft.include_admin_tools && (!saved.include_admin_tools || activate);
  if (!storeKey && !grantTools && !(activate && (!local || saved.enabled))) return null;

  const provider = preset?.label || draft.provider;
  return {
    title: tr("impact-access-ai", { provider }),
    description: [
      draft.enabled && tr("impact-access-ai-data"),
      destination && tr("impact-access-destination", { destination }),
      storeKey && tr("impact-access-ai-key"),
      grantTools && tr("impact-access-ai-admin"),
    ].filter(Boolean).join(" "),
    confirmLabel: tr("ai-helper-save"),
    tone: "warning",
  };
}

export function removeKeyConfirmation(provider: string): ConfirmRequest {
  return {
    title: tr("ai-helper-remove-key"),
    description: tr("impact-access-remove-key", { provider }),
    confirmLabel: tr("ai-helper-remove-key"),
    destructive: true,
  };
}
