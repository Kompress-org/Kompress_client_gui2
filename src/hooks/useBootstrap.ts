import { configureDateOrder } from "@/lib/temporal";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth, useWorkspace } from "@/stores/app";
import { api } from "@/api/tauri";
import { applyResolvedTheme, applyTheme, themeFor } from "@/lib/theme";
import { themeFromSettings } from "@/lib/settings/config";
import { configureKeybindings } from "@/lib/keybindings";

export function useBootstrap() {
  const auth = useAuth();
  const nav = useNavigate();

  useEffect(() => {
    // restore session + theme
    api.getSettings().then((s) => {
      configureDateOrder(s.i18n.date_order);
      const theme = themeFromSettings(s);
      applyTheme(themeFor(theme));
      document.documentElement.classList.toggle("dark", theme.toLowerCase().includes("dark") || theme.toLowerCase().includes("mocha") || theme.toLowerCase().includes("night"));
      api.resolveTheme(theme).then(applyResolvedTheme).catch(() => {});
      configureKeybindings(s.keybindings);
    }).catch(() => {});

    api.restoreSession().then((sess) => {
      if (sess) {
        useWorkspace.getState().resumeRecordBuffers(sess.server_id, sess.username);
        auth.setAuthenticated(true);
        auth.setUser(sess.username, sess.role, sess.timezone, sess.phone_country, sess.server_id);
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
