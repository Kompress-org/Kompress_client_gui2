import { invoke, type Availability } from "@/shared/api/transport";
import type { GuideSurface } from "@/shared/keybindings/keybindings";
import type { GuideNavItem, GuideScreen } from "@/app/guideContext";

export type NavFacts = { permitted: boolean; moduleEnabled: boolean | null };

export const appApi = {
  uiGuideEnabled: () => invoke<boolean>("ui_guide_enabled"),
  uiGuidePublish: (path: string, profile: string, table: string, surface: GuideSurface, navigation: GuideNavItem[], screen: GuideScreen) =>
    invoke<void>("ui_guide_publish", { path, profile, table, surface, navigation, screen }),
  navAvailability: (entries: NavFacts[], canManageProfile: boolean) =>
    invoke<Availability[]>("nav_availability", { entries, canManageProfile }),
};
