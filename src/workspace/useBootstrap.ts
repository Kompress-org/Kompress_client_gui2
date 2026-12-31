import { configureDateOrder } from "@/shared/temporal/temporal";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/store";
import { useWorkspace } from "@/workspace/store";
import { diagnosticsApi } from "@/diagnostics/api";
import { authApi } from "@/auth/api";
import { loadTheme } from "@/shared/theme/theme";
import { themeFromSettings } from "@/diagnostics/settings/config";

export function useBootstrap() {
  const auth = useAuth();
  const nav = useNavigate();

  useEffect(() => {
    // restore session + theme
    diagnosticsApi.getSettings().then((s) => {
      configureDateOrder(s.i18n.date_order);
      const theme = themeFromSettings(s);
      void loadTheme(theme, diagnosticsApi.resolveTheme);
    }).catch(() => {});

    authApi.restoreSession().then((sess) => {
      if (sess) {
        useWorkspace.getState().resumeRecordBuffers(sess.server_id, sess.user_id, sess.active_profile);
        auth.setAuthenticated(true);
        auth.setUser(sess.username, sess.role, sess.timezone, sess.phone_country, sess.server_id, sess.user_id);
      }
    }).catch(() => {});

    // unsaved guard – mirrors `gui/app.slint:581` confirm-navigation
    const handler = (e: BeforeUnloadEvent) => {
      const dirty = document.querySelector("[data-dirty='true']");
      if (dirty) { e.preventDefault(); e.returnValue = ""; }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);
}
