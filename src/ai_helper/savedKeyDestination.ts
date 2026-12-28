import type { AiHelperConfig, AiProviderPreset, aiHelperApi } from "./api.ts";

type Destination = Pick<AiHelperConfig, "provider" | "base_url">;
type Preset = Pick<AiProviderPreset, "kind" | "default_base_url">;

export function effectiveAddress(config: Destination, presets: readonly Preset[]) {
  const address = config.base_url.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, "")
    || presets.find(item => item.kind === config.provider)?.default_base_url;
  if (!address) return;
  try {
    const url = new URL(address.replace(/\/+$/, ""));
    if (url.protocol === "https:" || url.protocol === "http:") return url;
  } catch { return; }
}

// Match Rust str::trim in resolve_api_key, including Unicode next-line characters.
export function hasReplacementKey(value: string) {
  return /\P{White_Space}/u.test(value);
}

export async function approveSavedKeyDestination(
  draft: Destination,
  presets: Preset[],
  override: string,
  api: Pick<typeof aiHelperApi, "aiHelperProviderKeyStatus" | "aiHelperGetConfig">,
  current: () => boolean,
  confirm: (origin: string) => Promise<boolean>,
) {
  // The keyring is per provider. The badge may still refer to an earlier selection.
  if (hasReplacementKey(override)) return current();
  const [hasKey, saved] = await Promise.all([
    api.aiHelperProviderKeyStatus(draft.provider), api.aiHelperGetConfig(),
  ]);
  if (!current()) return false;
  if (!hasKey) return true;
  const destination = effectiveAddress(draft, presets);
  if (!destination) throw { i18n_key: "ai-helper-invalid-address" };
  if (destination.href === effectiveAddress(saved.config, presets)?.href) return true;
  // Paths, userinfo, queries and fragments can all carry secrets.
  return await confirm(destination.origin) && current();
}
