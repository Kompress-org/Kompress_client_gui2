import { create } from "zustand";
import { configureKeybindings } from "@/shared/keybindings/keybindings";
import type { KeybindingsSettings, SettingsResponse } from "@/diagnostics/settings/config";

export const useKeybindingSettings = create<{ value: KeybindingsSettings | undefined }>(() => ({ value: undefined }));

export function applyKeybindingSettings(settings: SettingsResponse): SettingsResponse {
  configureKeybindings(settings.keybindings);
  useKeybindingSettings.setState({ value: settings.keybindings });
  return settings;
}
