import { useEffect, useState, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import { api } from "@/api/tauri";
import { guideSurface, subscribeGuideSurface } from "@/lib/keybindings";
import { useAuth, useWorkspace } from "@/stores/app";

/** Rapid focus and key changes collapse into one report of the latest state. */
const REPORT_DELAY_MS = 100;

/** Tells the UI guide where the user is. It renders nothing, so its updates re-render nothing else. */
function Reporter() {
  const { pathname } = useLocation();
  const authenticated = useAuth((state) => state.authenticated);
  const onRecordPage = pathname === "/record";
  // A record buffer keeps its own profile, which switching buffers does not select.
  const profile = useWorkspace((state) => {
    const buffer = onRecordPage ? state.recordBuffers.find((item) => item.key === state.activeRecordBufferKey) : undefined;
    return buffer?.profile ?? state.selectedProfile;
  });
  const table = useWorkspace((state) => {
    const buffer = onRecordPage ? state.recordBuffers.find((item) => item.key === state.activeRecordBufferKey) : undefined;
    if (buffer) return buffer.table;
    return state.selectedProfileForTable === state.selectedProfile ? state.selectedTable : "";
  });
  const keyboard = useSyncExternalStore(subscribeGuideSurface, guideSurface);

  useEffect(() => {
    const timer = setTimeout(() => {
      // Guidance is optional, so a failure here never reaches the user.
      api.uiGuidePublish(pathname, profile, table, keyboard).catch(() => undefined);
    }, REPORT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pathname, authenticated, profile, table, keyboard]);

  return null;
}

/** Off by default: with the guide off there are no listeners and no reports. */
export function GuideReporter() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let current = true;
    api.uiGuideEnabled().then((value) => { if (current) setEnabled(value); }).catch(() => undefined);
    return () => { current = false; };
  }, []);

  return enabled ? <Reporter /> : null;
}
