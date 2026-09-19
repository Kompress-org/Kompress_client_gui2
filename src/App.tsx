import { configureDateOrder, getDateOrder, subscribeDateOrder } from "@/lib/temporal";
import { useSyncExternalStore } from "react";
import { translate as tr, translateError } from "@/i18n";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sidebar } from "@/components/layout/Sidebar";
import { AdminBreadcrumbs } from "@/components/layout/AdminBreadcrumbs";
import { CommandPalette } from "@/components/CommandPalette";
import { api, authRecoveryEvent, type AuthRecoveryDetail, type AuthSession } from "@/api/tauri";
import { useAuth, useConnection, useUi, useWorkspace } from "@/stores/app";
import { applyResolvedTheme, applyTheme, isDarkTheme, themeFor } from "@/lib/theme";
import { applyTypography, typographyFromSettings } from "@/lib/typography";
import { themeFromSettings } from "@/lib/settings/config";
import { configureKeybindings } from "@/lib/keybindings";
import {
  isAdminRole,
  canManage,
  canOpenAdmin,
  canOpenPermissions,
  canOpenAccounting,
  canReadExchangeRates,
  canTransferAnything,
  STRUCT_TABLE,
  STRUCT_PROFILE,
  STRUCT_SCRIPT,
  STRUCT_VALIDATION,
} from "@/lib/authz";
import LoginPage from "@/pages/LoginPage";
import RegisterPage from "@/pages/RegisterPage";
import HomePage from "@/pages/HomePage";
import { ChevronDown, ChevronUp, Menu, PanelLeftOpen } from "lucide-react";
import { toast } from "sonner";
import { setLanguage, useTranslation } from "@/i18n";
import { hasUnsavedWorkspaceChanges, persistRecordBuffers } from "@/lib/unsaved";
import { applicationErrorEvent, type ApplicationError } from "@/lib/errorDialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { uiText } from "@/lib/uiText";

const pageLoaders = {
  TablesPage: () => import("@/pages/TablesPage"),
  DataEntrySettingsPage: () => import("@/pages/DataEntrySettingsPage"),
  RecordPage: () => import("@/pages/RecordPage"),
  SettingsPage: () => import("@/pages/SettingsPage"),
  SearchPage: () => import("@/pages/SearchPage"),
  ImportPage: () => import("@/pages/ImportPage"),
  ExportPage: () => import("@/pages/ExportPage"),
  DocumentsPage: () => import("@/pages/DocumentsPage"),
  HistoryPage: () => import("@/pages/HistoryPage"),
  PrintPage: () => import("@/pages/PrintPage"),
  PermissionsPage: () => import("@/pages/PermissionsPage"),
  AdminPage: () => import("@/pages/AdminPage"),
  DesignPage: () => import("@/pages/DesignPage"),
  BuilderPage: () => import("@/pages/BuilderPage"),
  LogicPage: () => import("@/pages/LogicPage"),
  ValidationPage: () => import("@/pages/ValidationPage"),
  RatesPage: () => import("@/pages/RatesPage"),
  AnalyticsPage: () => import("@/pages/ReportsPage"),
  ServerPage: () => import("@/pages/ServerPage"),
  ErrorsPage: () => import("@/pages/ErrorsPage"),
  AccountingPage: () => import("@/pages/AccountingPage"),
};

const TablesPage = lazy(pageLoaders.TablesPage);
const DataEntrySettingsPage = lazy(pageLoaders.DataEntrySettingsPage);
const RecordPage = lazy(pageLoaders.RecordPage);
const SettingsPage = lazy(pageLoaders.SettingsPage);
const SearchPage = lazy(pageLoaders.SearchPage);
const ImportPage = lazy(pageLoaders.ImportPage);
const ExportPage = lazy(pageLoaders.ExportPage);
const DocumentsPage = lazy(pageLoaders.DocumentsPage);
const HistoryPage = lazy(pageLoaders.HistoryPage);
const PrintPage = lazy(pageLoaders.PrintPage);
const PermissionsPage = lazy(pageLoaders.PermissionsPage);
const AdminPage = lazy(pageLoaders.AdminPage);
const DesignPage = lazy(pageLoaders.DesignPage);
const BuilderPage = lazy(pageLoaders.BuilderPage);
const LogicPage = lazy(pageLoaders.LogicPage);
const ValidationPage = lazy(pageLoaders.ValidationPage);
const RatesPage = lazy(pageLoaders.RatesPage);
const AnalyticsPage = lazy(pageLoaders.AnalyticsPage);
const ServerPage = lazy(pageLoaders.ServerPage);
const ErrorsPage = lazy(pageLoaders.ErrorsPage);
const AccountingPage = lazy(pageLoaders.AccountingPage);

function Protected({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  if (!auth.authenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}
function Require({ check, fallback = "/home", children }: { check: (perms: { object: string; action: string }[]) => boolean; fallback?: string; children: React.ReactNode }) {
  const auth = useAuth();
  const nav = useNavigate();
  const { t } = useTranslation();
  if (!auth.authenticated) return <Navigate to="/login" replace />;
  // Web gates every admin surface on permissions, not role name. Accountant
  // seeded empty lands here as forbidden until granted.
  if (!check(auth.permissions)) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-warning/30 bg-warning/10 p-4 text-sm">
          <div className="font-semibold">{t("app-access-denied")}</div>
          <div className="text-muted-foreground">{t("app-access-denied-help")}</div>
          <div className="pt-2 text-xs font-mono text-muted-foreground">
            {t("app-role-permissions", { role: auth.role || "—", count: auth.permissions.length })}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="link" size="sm" className="h-auto p-0" onClick={() => nav(fallback)}>
            {t("app-go-home")}
          </Button>
          <span className={uiText.help}>·</span>
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0"
            onClick={() => nav(fallback, { replace: true })}
          >
            {tr("common-retry")}
          </Button>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
// Accountant is a plain data role (Ferro: data, not structural). Admin pages,
// permissions, design/logic/validation are web's /admin — gated on struct:*.
// Exchange-rates is its own capability; analytics is read on data:*; import/export
// are separate transfer grants, not implied by read.

export default function App() {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const auth = useAuth();
  const conn = useConnection();
  const ui = useUi();
  const nav = useNavigate();
  const loc = useLocation();
  const [ready, setReady] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [topBarHidden, setTopBarHidden] = useState(false);
  const [applicationError, setApplicationError] = useState<ApplicationError | null>(null);
  const { t } = useTranslation();
  const mobileMenuButton = useRef<HTMLButtonElement>(null);
  const mobileDrawer = useRef<HTMLDivElement>(null);
  const authRecoveryInFlight = useRef(false);

  useEffect(() => {
    if (!ready || !auth.authenticated) return;
    const accountantPages = ["TablesPage", "RecordPage", "SearchPage", "DocumentsPage", "HistoryPage", "PrintPage"] as const;
    const accountantPageNames = new Set<string>(accountantPages);
    const queue: Array<() => Promise<unknown>> = auth.role === "accountant"
      ? [
          ...accountantPages.map((name) => pageLoaders[name]),
          () => import("@/components/records/grid/RecordGridView"),
        ]
      : isAdminRole(auth.role)
        ? [
            ...Object.entries(pageLoaders).filter(([name]) => !accountantPageNames.has(name)).map(([, load]) => load),
            () => import("echarts"),
          ]
        : [];
    let cancelled = false;
    let idleHandle: number | undefined;
    let timer: number | undefined;

    const schedule = () => {
      if (cancelled || queue.length === 0) return;
      if (typeof window.requestIdleCallback === "function") {
        idleHandle = window.requestIdleCallback(loadNext);
      } else {
        timer = window.setTimeout(loadNext, 1000);
      }
    };
    const loadNext = () => {
      if (cancelled) return;
      const load = queue.shift();
      if (load) void load().catch(() => {}).finally(schedule);
    };
    schedule();
    return () => {
      cancelled = true;
      if (idleHandle !== undefined) window.cancelIdleCallback(idleHandle);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [ready, auth.authenticated, auth.role]);

  const applySession = async (session: AuthSession) => {
    const workspace = useWorkspace.getState();
    workspace.resumeRecordBuffers(session.server_id, session.username);
    workspace.setProfiles([]);
    workspace.setTables([]);
    auth.setAuthenticated(true);
    auth.setUser(session.username, session.role, session.timezone, session.phone_country, session.server_id);
    const snapshot: any = await api.getAuthorization();
    const permissions: { object: string; action: string }[] = Array.isArray(snapshot?.permissions) ? snapshot.permissions : [];
    auth.setPermissions(permissions);
    const profiles = await api.listProfiles().catch(() => [] as string[]);
    workspace.setProfiles(profiles);
  };

  useEffect(() => {
    api.getEndpoint().then((e) => conn.setEndpoint(e)).catch(() => {});
    api.getSettings().then((s) => {
      configureDateOrder(s.i18n.date_order);
      const theme = themeFromSettings(s);
      try { localStorage.setItem("app:theme", theme); } catch {}
      applyTheme(themeFor(theme));
      document.documentElement.classList.toggle("dark", isDarkTheme(theme));
      api.resolveTheme(theme).then(applyResolvedTheme).catch(() => {});
      configureKeybindings(s.keybindings);
      applyTypography(typographyFromSettings(s));
      setLanguage(s?.i18n?.language);
    }).catch(() => {});
    api.restoreSession()
      .then((sess) => {
        if (sess) {
          useWorkspace.getState().resumeRecordBuffers(sess.server_id, sess.username);
          auth.setAuthenticated(true);
          auth.setUser(sess.username, sess.role, sess.timezone, sess.phone_country, sess.server_id);
          // Hydrate effective permissions (Casbin resolved, inheritance included) so
          // nav + route gates match web's authorization_snapshot, not just role name.
          api.getAuthorization().then((snap: any) => {
            const perms: { object: string; action: string }[] = Array.isArray(snap?.permissions) ? snap.permissions : [];
            auth.setPermissions(perms);
          }).catch(() => {});
          // Warm workspace profile so "#" reload doesn't flicker to no-profile
          api.listProfiles().then((names) => useWorkspace.getState().setProfiles(names)).catch(() => {});
        }
      })
      .finally(() => setReady(true));
    api.testConnection("").then(() => conn.setStatus("ready")).catch((e) => toast.error(translateError(e)));
    // Re-hydrate on window focus; the snapshot is authoritative.
    const onFocus = () => {
      api.getAuthorization().then((snap: any) => {
        const perms: { object: string; action: string }[] = Array.isArray(snap?.permissions) ? snap.permissions : [];
        auth.setPermissions(perms);
      }).catch(() => {});
    };
    window.addEventListener("focus", onFocus);
    // unsaved guard – mirrors `gui/app.slint:581` confirm-navigation
    const handler = (e: BeforeUnloadEvent) => {
      if (hasUnsavedWorkspaceChanges()) {
        persistRecordBuffers();
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => { window.removeEventListener("beforeunload", handler); window.removeEventListener("focus", onFocus); };
  }, []);

  useEffect(() => {
    const recoverAuthentication = (event: Event) => {
      if (authRecoveryInFlight.current || !useAuth.getState().authenticated) return;
      authRecoveryInFlight.current = true;
      persistRecordBuffers();
      const detail = (event as CustomEvent<AuthRecoveryDetail>).detail;
      const recovery = detail.reason === "endpoint-changed" ? api.restoreSession() : Promise.resolve(detail.session ?? null);
      void recovery
        .then(async (session) => {
          if (session) {
            await applySession(session);
            return;
          }
          const workspace = useWorkspace.getState();
          useAuth.getState().clear();
          workspace.setProfiles([]);
          workspace.setTables([]);
          setApplicationError(null);
          nav("/login", { replace: true, state: { returnTo: `${loc.pathname}${loc.search}` } });
        })
        .catch(() => {
          const workspace = useWorkspace.getState();
          useAuth.getState().clear();
          workspace.setProfiles([]);
          workspace.setTables([]);
          setApplicationError(null);
          nav("/login", { replace: true, state: { returnTo: `${loc.pathname}${loc.search}` } });
        })
        .finally(() => { authRecoveryInFlight.current = false; });
    };
    window.addEventListener(authRecoveryEvent, recoverAuthentication);
    return () => window.removeEventListener(authRecoveryEvent, recoverAuthentication);
  }, [loc.pathname, loc.search, nav]);

  useEffect(() => {
    const showApplicationError = (event: Event) => setApplicationError((event as CustomEvent<ApplicationError>).detail);
    window.addEventListener(applicationErrorEvent, showApplicationError);
    return () => window.removeEventListener(applicationErrorEvent, showApplicationError);
  }, []);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [loc.pathname, loc.search]);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const closeAtDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileNavOpen(false);
    };
    media.addEventListener("change", closeAtDesktop);
    return () => media.removeEventListener("change", closeAtDesktop);
  }, []);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobileNavOpen(false);
        return;
      }
      if (event.key === "Tab") {
        const focusable = Array.from(
          mobileDrawer.current?.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ) ?? [],
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    requestAnimationFrame(() => mobileDrawer.current?.querySelector<HTMLElement>("button")?.focus());
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      mobileMenuButton.current?.focus();
    };
  }, [mobileNavOpen]);

  if (!ready) return <div className="flex h-screen items-center justify-center text-sm text-muted-foreground">{t("app-loading")}</div>;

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
      <Dialog
        open={applicationError !== null}
        onOpenChange={(open) => {
          if (!open) setApplicationError(null);
        }}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-destructive">
              {applicationError?.title || t("msg-error")}
            </DialogTitle>
            <DialogDescription className="max-h-[min(60vh,32rem)] overflow-y-auto whitespace-pre-wrap break-words text-foreground">
              {applicationError?.message}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" onClick={() => setApplicationError(null)}>{t("common-dismiss")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <div className="flex h-dvh w-full max-w-full overflow-hidden bg-background">
        <Sidebar />
        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-50 md:hidden"
            role="dialog"
            aria-modal="true"
            aria-label={t("nav-open")}
          >
            <button
              className="absolute inset-0 bg-overlay/50"
              aria-label={t("nav-close")}
              onClick={() => setMobileNavOpen(false)}
            />
            <div
              ref={mobileDrawer}
              className="relative h-full w-[min(var(--sidebar-expanded-width),calc(100vw-2rem))] shadow-xl"
            >
              <Sidebar variant="drawer" onClose={() => setMobileNavOpen(false)} />
            </div>
          </div>
        )}
        <div
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
          inert={mobileNavOpen || undefined}
        >
          {ui.sidebarCollapsed && (
            <Button
              variant="outline"
              size="icon"
              className="fixed left-2 top-1.5 z-50 hidden h-8 w-8 bg-background shadow-sm md:inline-flex"
              aria-label={t("nav-expand-sidebar")}
              title={t("nav-expand-sidebar")}
              onClick={() => ui.toggleSidebar()}
            >
              <PanelLeftOpen className="h-4 w-4" />
            </Button>
          )}
          <div className={`relative shrink-0 bg-card ${topBarHidden ? "h-0" : "h-11 border-b"}`}>
            <div id="app-top-bar" className={`mx-auto ${topBarHidden ? "hidden" : "flex"} h-full w-full min-w-0 max-w-none items-center gap-2 px-3 sm:gap-3 sm:px-5 ${ui.sidebarCollapsed ? "md:mx-0 md:pl-12" : ""}`}>
              <Button
                ref={mobileMenuButton}
                variant="outline"
                size="icon"
                className="h-8 w-8 shrink-0 md:hidden"
                aria-label={t("nav-open")}
                aria-expanded={mobileNavOpen}
                onClick={() => setMobileNavOpen(true)}
              >
                <Menu className="h-4 w-4" />
              </Button>
              <CommandPalette shortcutDisabled={mobileNavOpen} />
              {auth.username && (
                <div className="ml-auto hidden min-w-0 max-w-[45%] items-center gap-2 overflow-hidden text-xs sm:flex">
                  <span className="truncate font-medium text-foreground">{auth.username}</span>
                  <span className="truncate text-muted-foreground">{auth.role}</span>
                  <Badge variant="secondary" className="shrink-0 font-normal">
                    {t("app-grants", { count: auth.permissions.length })}
                  </Badge>
                </div>
              )}
            </div>
            <Button
              variant="outline"
              size="icon"
              className="absolute right-2 top-full z-40 h-5 w-12 rounded-t-none bg-card shadow-sm"
              aria-label={t(topBarHidden ? "nav-show-top-bar" : "nav-hide-top-bar")}
              title={t(topBarHidden ? "nav-show-top-bar" : "nav-hide-top-bar")}
              aria-expanded={!topBarHidden}
              aria-controls="app-top-bar"
              onClick={() => setTopBarHidden((hidden) => !hidden)}
            >
              {topBarHidden ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
            </Button>
          </div>
          <main
            className={`min-h-0 min-w-0 flex-1 overflow-x-hidden bg-muted/30 ${topBarHidden && ui.sidebarCollapsed ? "md:pl-9" : ""} ${loc.pathname === "/admin"
              ? "overflow-y-auto lg:flex lg:flex-col lg:overflow-y-hidden"
              : "overflow-y-auto"}`}
          >
            <div className={`mx-auto w-full min-w-0 max-w-none px-3 py-[8px] ${loc.pathname === "/admin" ? "lg:flex lg:min-h-0 lg:flex-1 lg:flex-col" : ""}`}>
              <AdminBreadcrumbs />
              <Suspense fallback={<div role="status" className="p-6 text-sm text-muted-foreground">{t("app-loading")}</div>}>
              <Routes>
                <Route path="/home" element={<Protected><HomePage /></Protected>} />
                <Route path="/tables" element={<Protected><TablesPage /></Protected>} />
                <Route path="/table-settings/data-entry" element={<Protected><DataEntrySettingsPage /></Protected>} />
                <Route path="/record" element={<Protected><RecordPage /></Protected>} />
                <Route path="/settings" element={<Protected><SettingsPage /></Protected>} />
                <Route path="/search" element={<Protected><SearchPage /></Protected>} />
                <Route path="/import" element={<Require check={(p) => canTransferAnything(p, "import")}><ImportPage /></Require>} />
                <Route path="/export" element={<Require check={(p) => canTransferAnything(p, "export")}><ExportPage /></Require>} />
                <Route path="/documents" element={<Protected><DocumentsPage /></Protected>} />
                <Route path="/history" element={<Protected><HistoryPage /></Protected>} />
                <Route path="/print" element={<Protected><PrintPage /></Protected>} />
                <Route path="/permissions" element={<Require check={canOpenPermissions}><PermissionsPage /></Require>} />
                <Route path="/admin" element={<Require check={canOpenAdmin}><AdminPage /></Require>} />
                <Route path="/table-settings" element={<Require check={(p) => canManage(p, STRUCT_TABLE)}><DesignPage key="table" /></Require>} />
                <Route path="/profile-settings" element={<Require check={(p) => canManage(p, STRUCT_PROFILE)}><DesignPage key="profile" scope="profile" /></Require>} />
                <Route path="/create-table" element={<Require check={(p) => canManage(p, STRUCT_TABLE)}><BuilderPage /></Require>} />
                <Route path="/logic" element={<Require check={(p) => canManage(p, STRUCT_SCRIPT)}><LogicPage /></Require>} />
                <Route path="/validation" element={<Require check={(p) => canManage(p, STRUCT_VALIDATION)}><ValidationPage /></Require>} />
                <Route path="/exchange-rates" element={<Require check={canReadExchangeRates}><RatesPage /></Require>} />
                <Route path="/errors" element={<ErrorsPage />} />
                <Route path="/analytics" element={<Protected><AnalyticsPage /></Protected>} />
                <Route path="/accounting" element={<Require check={canOpenAccounting}><AccountingPage /></Require>} />
                <Route path="/server" element={<Protected><ServerPage /></Protected>} />
                <Route path="*" element={<Navigate to="/home" replace />} />
              </Routes>
              </Suspense>
            </div>
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}
