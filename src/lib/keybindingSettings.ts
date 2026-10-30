import { create } from "zustand";
import { configureKeybindings } from "@/lib/keybindings";
import type { KeybindingsSettings, SettingsResponse } from "@/lib/settings/config";

export const useKeybindingSettings = create<{ value: KeybindingsSettings | undefined }>(() => ({ value: undefined }));

export function applyKeybindingSettings(settings: SettingsResponse): SettingsResponse {
  configureKeybindings(settings.keybindings);
  useKeybindingSettings.setState({ value: settings.keybindings });
  return settings;
}
