import { invoke } from "@tauri-apps/api/core";

/** Tauri owns the profile the person works in and refuses commands for any other one. The store only shows it. */
export const activeProfileApi = {
  /** The person chose this profile. Answers with the one that is active now. */
  select: (chosen: string) => invoke<string | null>("select_active_profile", { chosen }),
  current: () => invoke<string | null>("get_active_profile"),
};

/** The same rule Tauri enforces: the selected profile and the shared one, so in global nothing but global. */
export function inActiveProfile(profile: string, selectedProfile: string): boolean {
  return !!profile && (profile === "global" || profile === selectedProfile);
}

/** The profiles a page may offer to work on without asking the person to switch, the selected one first. */
export function profilesInScope(selectedProfile: string): string[] {
  return selectedProfile && selectedProfile !== "global" ? [selectedProfile, "global"] : ["global"];
}
