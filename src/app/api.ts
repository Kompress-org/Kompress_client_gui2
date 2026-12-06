import { invoke, type Availability } from "@/shared/api/transport";
import type { GuideSurface } from "@/shared/keybindings/keybindings";

export type NavFacts = { permitted: boolean; moduleEnabled: boolean | null };

export const appApi = {
  uiGuideEnabled: () => invoke<boolean>("ui_guide_enabled"),
  uiGuidePublish: (path: string, profile: string, table: string, surface: GuideSurface) =>
    invoke<void>("ui_guide_publish", { path, profile, table, surface }),
  navAvailability: (entries: NavFacts[], canManageProfile: boolean) =>
    invoke<Availability[]>("nav_availability", { entries, canManageProfile }),
};
