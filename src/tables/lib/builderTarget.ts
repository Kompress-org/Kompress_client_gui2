import { inActiveProfile } from "../../workspace/profile_switch/activeProfile.ts";

/** Where a new table starts out: the shared tables if the opener asked for them, otherwise the selected profile. */
export function builderTarget(requested: string | undefined, selected: string): { profile: string; global: boolean } {
  const target = requested && inActiveProfile(requested, selected) ? requested : selected;
  return target === "global" ? { profile: "", global: true } : { profile: target, global: false };
}
