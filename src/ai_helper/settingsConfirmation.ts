import { translate as tr } from "@/i18n";
import { requestConfirm, type ConfirmRequest } from "@/shared/utils/confirmService";
import { effectiveAddress, hasReplacementKey } from "./savedKeyDestination";
import type { AiHelperConfig, AiProviderPreset, aiHelperApi } from "./api";

type Preset = Pick<AiProviderPreset, "kind" | "label" | "default_base_url">;

export function aiSettingsConfirmation(saved: AiHelperConfig, draft: AiHelperConfig, presets: readonly Preset[],
  storeKey: boolean, hasKey: boolean): ConfirmRequest | null {
  const preset = presets.find(item => item.kind === draft.provider);
  const address = effectiveAddress(draft, presets);
  const addressChanged = effectiveAddress(saved, presets)?.href !== address?.href;
  const providerChanged = saved.provider !== draft.provider || addressChanged;
  const reuseKey = !storeKey && hasKey && addressChanged;
  if (reuseKey && !address) throw new Error(tr("conn-err-url-title"));
  const destination = address?.origin;
  const local = (draft.provider === "ollama" || draft.provider === "lm_studio")
    && address && ["localhost", "127.0.0.1", "[::1]"].includes(address.hostname);
  const activate = draft.enabled && (!saved.enabled || providerChanged);
  const grantTools = draft.include_admin_tools && (!saved.include_admin_tools || activate);
  if (!storeKey && !reuseKey && !grantTools && !(activate && (!local || saved.enabled))) return null;

  const provider = preset?.label || draft.provider;
  return {
    title: tr("impact-access-ai", { provider }),
    description: [
      draft.enabled && tr("impact-access-ai-data"),
      destination && (reuseKey ? tr("impact-access-ai-saved-key", { destination }) : tr("impact-access-destination", { destination })),
      storeKey && tr("impact-access-ai-key"),
      grantTools && tr("impact-access-ai-admin"),
    ].filter(Boolean).join(" "),
    confirmLabel: tr("ai-helper-save"),
    tone: "warning",
  };
}

export async function reviewAiSave(draft: AiHelperConfig, presets: readonly Preset[], key: string,
  api: Pick<typeof aiHelperApi, "aiHelperGetConfig" | "aiHelperProviderKeyStatus">,
  current: () => boolean, confirm: (request: ConfirmRequest) => Promise<boolean> = requestConfirm) {
  const storeKey = hasReplacementKey(key);
  const [saved, hasKey] = await Promise.all([
    api.aiHelperGetConfig(),
    storeKey ? false : api.aiHelperProviderKeyStatus(draft.provider),
  ]);
  if (!current()) return false;
  const stored = hasKey || (saved.config.provider === draft.provider && saved.has_api_key);
  const review = aiSettingsConfirmation(saved.config, draft, presets, storeKey, stored);
  return (!review || await confirm(review)) && current();
}

export function removeKeyConfirmation(provider: string): ConfirmRequest {
  return {
    title: tr("ai-helper-remove-key"),
    description: tr("impact-access-remove-key", { provider }),
    confirmLabel: tr("ai-helper-remove-key"),
    destructive: true,
  };
}
