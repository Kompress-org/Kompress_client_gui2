import { useTranslation } from "@/i18n";
import { allKeysForIn, keysForIn } from "@/shared/keybindings/keybindings";
import { useKeybindingSettings } from "@/shared/keybindings/keybindingSettings";

/**
 * The magnifier's configured keys from [keybindings.tauri] and [keybindings.magnify], formatted
 * for display. Re-renders when config.toml keybindings reload; an unbound key reads "unassigned".
 */
export function useMagnifierKeys() {
  const { t } = useTranslation();
  useKeybindingSettings((state) => state.value);
  const unbound = t("cursor-zoom-key-unbound");
  const all = (keys: string[]) => keys.length > 0 ? keys.join(" / ") : unbound;
  return {
    toggle: keysForIn("tauri", "magnify") ?? unbound,
    in: all(allKeysForIn("magnify", "magnify_in")),
    out: all(allKeysForIn("magnify", "magnify_out")),
    exit: keysForIn("magnify", "exit"),
    unbound,
  };
}
