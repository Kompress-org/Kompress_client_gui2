import { useEffect, useState } from "react";
import { Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/toaster";
import { Sidebar } from "@/components/layout/Sidebar";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useUi } from "@/stores/app";
import { applyTheme, themeFor } from "@/lib/theme";

import LoginPage from "@/pages/LoginPage";
import RegisterPage from "@/pages/RegisterPage";
import HomePage from "@/pages/HomePage";
import TablesPage from "@/pages/TablesPage";
import RecordPage from "@/pages/RecordPage";
import SettingsPage from "@/pages/SettingsPage";
import SearchPage from "@/pages/SearchPage";
import ImportPage from "@/pages/ImportPage";
import ExportPage from "@/pages/ExportPage";
import DocumentsPage from "@/pages/DocumentsPage";
import HistoryPage from "@/pages/HistoryPage";
import PrintPage from "@/pages/PrintPage";
import ChangePasswordPage from "@/pages/ChangePasswordPage";
import PermissionsPage from "@/pages/PermissionsPage";
import AdminPage from "@/pages/AdminPage";
import DesignPage from "@/pages/DesignPage";
import BuilderPage from "@/pages/BuilderPage";
import LogicPage from "@/pages/LogicPage";
import ValidationPage from "@/pages/ValidationPage";
import RatesPage from "@/pages/RatesPage";
import AnalyticsPage from "@/pages/AnalyticsPage";

function Protected({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  if (!auth.authenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  const auth = useAuth();
  const conn = useConnection();
  const ui = useUi();
  const nav = useNavigate();
  const loc = useLocation();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    api.getEndpoint().then((e) => conn.setEndpoint(e)).catch(() => {});
    api.getSettings().then((s: any) => {
      const theme = s?.theme ?? s?.raw?.match(/theme\s*=\s*"([^"]+)"/)?.[1] ?? "ayu_dark";
      applyTheme(themeFor(theme));
      document.documentElement.classList.toggle("dark", theme.toLowerCase().includes("dark") || theme.toLowerCase().includes("mocha") || theme.toLowerCase().includes("night"));
    }).catch(() => {});
    api.restoreSession()
      .then((sess) => {
        if (sess) {
          auth.setAuthenticated(true);
          auth.setUser(sess.username, sess.role);
        }
      })
      .finally(() => setReady(true));
    api.testConnection("").then(() => conn.setStatus("ready")).catch((e) => conn.setStatus("error", String(e)));
    // unsaved guard – mirrors `gui/app.slint:581` confirm-navigation
    const handler = (e: BeforeUnloadEvent) => {
      if (document.querySelector("[data-dirty='true']")) { e.preventDefault(); e.returnValue = ""; }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  if (!ready) return <div className="flex h-screen items-center justify-center text-sm text-muted-foreground">Loading…</div>;

  const isAuthRoute = loc.pathname === "/login" || loc.pathname === "/register";

  if (auth.authenticated && isAuthRoute) return <Navigate to="/home" replace />;

  if (!auth.authenticated) {
    return (
      <TooltipProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider>
      <div className="flex h-screen overflow-hidden bg-background">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {(ui.statusMessage || conn.status === "error") && (
            <div role="status" aria-live="polite" className={`flex h-9 shrink-0 items-center px-5 text-xs ${conn.status === "error" ? "bg-destructive text-destructive-foreground" : "bg-amber-500/15 text-amber-900 dark:text-amber-200"}`}>
              <span className="truncate">{ui.statusMessage || conn.error}</span>
              <button className="ml-auto text-xs underline opacity-80 hover:opacity-100" onClick={() => { ui.setStatus(""); if (conn.status === "error") conn.setStatus("ready", ""); }}>Dismiss</button>
            </div>
          )}
          <main className="flex-1 overflow-auto bg-muted/30">
            <div className="mx-auto max-w-[1280px] p-5">
              <Routes>
                <Route path="/home" element={<Protected><HomePage /></Protected>} />
                <Route path="/tables" element={<Protected><TablesPage /></Protected>} />
                <Route path="/record" element={<Protected><RecordPage /></Protected>} />
                <Route path="/settings" element={<Protected><SettingsPage /></Protected>} />
                <Route path="/search" element={<Protected><SearchPage /></Protected>} />
                <Route path="/import" element={<Protected><ImportPage /></Protected>} />
                <Route path="/export" element={<Protected><ExportPage /></Protected>} />
                <Route path="/documents" element={<Protected><DocumentsPage /></Protected>} />
                <Route path="/history" element={<Protected><HistoryPage /></Protected>} />
                <Route path="/print" element={<Protected><PrintPage /></Protected>} />
                <Route path="/change-password" element={<Protected><ChangePasswordPage /></Protected>} />
                <Route path="/permissions" element={<Protected><PermissionsPage /></Protected>} />
                <Route path="/admin" element={<Protected><AdminPage /></Protected>} />
                <Route path="/design" element={<Protected><DesignPage /></Protected>} />
                <Route path="/create-table" element={<Protected><BuilderPage /></Protected>} />
                <Route path="/logic" element={<Protected><LogicPage /></Protected>} />
                <Route path="/validation" element={<Protected><ValidationPage /></Protected>} />
                <Route path="/exchange-rates" element={<Protected><RatesPage /></Protected>} />
                <Route path="/analytics" element={<Protected><AnalyticsPage /></Protected>} />
                <Route path="*" element={<Navigate to="/home" replace />} />
              </Routes>
            </div>
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}
