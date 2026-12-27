import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import { listen } from "@tauri-apps/api/event";
import { appApi } from "@/app/api";
import { guideNavigation, guideScreen, subscribeGuideNavigation, subscribeGuideScreen } from "@/app/guideContext";
import { guideSurface, subscribeGuideSurface, type GuideSurface } from "@/shared/keybindings/keybindings";
import { useAuth } from "@/auth/store";
import { useWorkspace } from "@/workspace/store";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { modulePageProfile } from "@/app/moduleNav";
import { useAiHelper } from "@/ai_helper/store";

/** Rapid focus and key changes collapse into one report of the latest state. */
const REPORT_DELAY_MS = 100;
const RESTING_SURFACE: GuideSurface = { modes: [], typing: false, dialog: false, list: false, actions: [] };

/** Tells the UI guide where the user is. It renders nothing, so its updates re-render nothing else. */
function Reporter() {
  const { pathname } = useLocation();
  const authenticated = useAuth((state) => state.authenticated);
  const aiDrawerOpen = useAiHelper((state) => state.open);
  const onRecordPage = pathname === "/record";
  const tree = useWorkspaceResource(useWorkspaceSession()?.profileTree);
  // A record buffer keeps its own profile, which switching buffers does not select.
  const profile = useWorkspace((state) => {
    const buffer = onRecordPage ? state.recordBuffers.find((item) => item.key === state.activeRecordBufferKey) : undefined;
    return buffer?.profile ?? modulePageProfile(pathname, tree, state.selectedProfile);
  });
  const table = useWorkspace((state) => {
    const buffer = onRecordPage ? state.recordBuffers.find((item) => item.key === state.activeRecordBufferKey) : undefined;
    if (buffer) return buffer.table;
    return state.selectedProfileForTable === profile ? state.selectedTable : "";
  });
  const keyboard = useSyncExternalStore(subscribeGuideSurface, guideSurface);
  const navigation = useSyncExternalStore(subscribeGuideNavigation, guideNavigation);
  const screen = useSyncExternalStore(subscribeGuideScreen, guideScreen);
  // Keep the page's real keyboard surface while the AI Helper drawer holds focus,
  // so `where_am_i` and `active_keys` reflect the underlying screen.
  const pageSurfaceRef = useRef<GuideSurface>(RESTING_SURFACE);
  if (!aiDrawerOpen) {
    pageSurfaceRef.current = keyboard;
  }

  useEffect(() => {
    const surface = aiDrawerOpen ? pageSurfaceRef.current : keyboard;
    const timer = setTimeout(() => {
      // Guidance is optional, so a failure here never reaches the user.
      appApi.uiGuidePublish(pathname, profile, table, surface, navigation, screen).catch(() => undefined);
    }, REPORT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pathname, authenticated, profile, table, keyboard, navigation, screen, aiDrawerOpen]);

  return null;
}

/** Off by default: with the guide off there are no listeners and no reports. */
export function GuideReporter() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let current = true;
    const check = () => { appApi.uiGuideEnabled().then((value) => { if (current) setEnabled(value); }).catch(() => undefined); };
    check();
    // Switching the AI Helper on or off changes whether the guide needs reports.
    const unlisten = listen("ai-helper:config-changed", check).catch(() => undefined);
    return () => {
      current = false;
      void unlisten.then((stop) => stop?.());
    };
  }, []);

  return enabled ? <Reporter /> : null;
}
