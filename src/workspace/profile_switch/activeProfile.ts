import { invoke } from "@tauri-apps/api/core";

/** Tauri refuses commands for any profile but this one. The store remembers the choice and hands it over at sign-in. */
export const activeProfileApi = {
  select: (chosen: string) => invoke<void>("select_active_profile", { chosen }),
};

/** The same rule Tauri enforces: the selected profile and the shared one, so in global nothing but global. */
export function inActiveProfile(profile: string, selectedProfile: string): boolean {
  return !!profile && (profile === "global" || profile === selectedProfile);
}

/** The profiles a page may offer to work on without asking the person to switch, the selected one first. */
export function profilesInScope(selectedProfile: string): string[] {
  return selectedProfile && selectedProfile !== "global" ? [selectedProfile, "global"] : ["global"];
}
