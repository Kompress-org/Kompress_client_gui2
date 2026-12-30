import { KeybindingShell } from "@/app/KeybindingShell";
import { translate as uiMessage } from "@/i18n";
import ConnectionsPage from "@/connection_management/ConnectionsPage";
import { invoke as connectionInvoke } from "@tauri-apps/api/core";
import { advanceGeneration, commitSwitch, currentGeneration, isCurrentGeneration, isSwitching, isSwitchCommitted } from "@/connection_management/context";
import { connectionsApi } from "@/connection_management/api";
import { openSavedConnection } from "@/connection_management/workflow";
import { isConnectionRecovering, subscribeConnectionRecovery } from "@/connection_management/recovery";
import { ConnectionLockOverlay } from "@/connection_management/ConnectionLockOverlay";
import { PageLayout, PageViewport } from "@/shared/layout/PageLayout";
import { configureDateOrder, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { useSyncExternalStore } from "react";
import { useCustomEshopAvailability } from "@/modules/eshop/useCustomEshopAvailability";
import { useRecordSync } from "@/records/useRecordSync";
import { useCompanyUpdates } from "@/records/useCompanyUpdates";
import { useEshopSyncNotices } from "@/modules/eshop/useEshopSyncNotices";
import { translate as tr, translateError } from "@/i18n";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { TooltipProvider } from "@/shared/ui/tooltip";
import { Button } from "@/shared/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { Separator } from "@/shared/ui/separator";
import { Sidebar } from "@/app/Sidebar";
import { SidebarProvider, SidebarTrigger, useSidebar } from "@/shared/ui/sidebar";
import { AdminBreadcrumbs } from "@/app/AdminBreadcrumbs";
import { ProfileSelector } from "@/workspace/ProfileSelector";
import { TableSelector } from "@/workspace/TableSelector";
import { CommandPalette } from "@/app/CommandPalette";
import { authApi } from "@/auth/api";
import { diagnosticsApi } from "@/diagnostics/api";
import { authRecoveryEvent, connectionOutage, type AuthRecoveryDetail, type AuthSession, type ConnectionHealth } from "@/shared/api/transport";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { useUi } from "@/app/uiStore";
import { recordBuffersSettled, useWorkspace } from "@/workspace/store";
import { useNavigationHistory } from "@/workspace/useNavigationHistory";
import type { NavigationHistoryEntry } from "@/workspace/navigationHistory";
import { GuideReporter } from "@/app/GuideReporter";
import { AiHelperDrawer, AiHelperTrigger } from "@/ai_helper/AiHelperDrawer";
import { RecordMapNavbarSlot } from "@/records/recordMap/entry";
import { loadTheme } from "@/shared/theme/theme";
import { applyTypography, typographyFromSettings } from "@/shared/theme/typography";
import { applyRecordSize } from "@/records/recordSize/recordSize";
import { installMobileViewport } from "@/shared/utils/mobileViewport";
import { themeFromSettings } from "@/diagnostics/settings/config";
import {
  isAdminRole,
  canManage,
  canOpenPermissions,
  canOpenAccounting,
  canReadExchangeRates,
  canTransferAnything,
  STRUCT_TABLE,
  STRUCT_PROFILE,
  STRUCT_SCRIPT,
  STRUCT_VALIDATION,
} from "@/auth/authz";
import LoginPage from "@/auth/LoginPage";
import RegisterPage from "@/auth/RegisterPage";
import HomePage from "@/workspace/HomePage";
import { ArrowLeft, ArrowRight, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { configProblemCount, isKeyIssue } from "@/diagnostics/settings/configIssues";
import { setLanguage, useTranslation } from "@/i18n";
import { confirmDiscardUnsavedChanges, hasUnsavedWorkspaceChanges, persistRecordBuffers } from "@/shared/utils/unsaved";
import { applicationErrorEvent, type ApplicationError } from "@/shared/utils/errorDialog";
import { uiText } from "@/shared/utils/uiText";
import { MessageDialog } from "@/shared/layout/MessageDialog";
import { ImportCompletionDialog } from "@/shared/layout/ImportCompletionDialog";
import { ConfirmDialogProvider } from "@/shared/layout/ConfirmDialogProvider";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { useCursorZoom } from "@/cursor_zoom";

const TOP_BAR_HIDDEN_KEY = "ui:topBarHidden";

const pageLoaders = {
  TablesPage: () => import("@/tables/TablesPage"),
  DataEntrySettingsPage: () => import("@/tables/DataEntrySettingsPage"),
  RecordPage: () => import("@/records/RecordPage"),
  KeybindingDiagnosticsPage: () => import("@/diagnostics/KeybindingDiagnosticsPage"),
  SettingsPage: () => import("@/diagnostics/SettingsPage"),
  ImportPage: () => import("@/data_transfer/ImportPage"),
  ExportPage: () => import("@/data_transfer/ExportPage"),
  QrScanPage: () => import("@/qr_scan/QrScanPage"),
  DocumentsPage: () => import("@/documents/DocumentsPage"),
  HistoryPage: () => import("@/records/history/HistoryPage"),
  PermissionsPage: () => import("@/auth/PermissionsPage"),
  AdminPage: () => import("@/workspace/AdminPage"),
  PostingTemplatesPage: () => import("@/modules/accounting/PostingTemplatesPage"),
  DesignPage: () => import("@/tables/DesignPage"),
  BuilderPage: () => import("@/tables/BuilderPage"),
  LogicPage: () => import("@/scripts/LogicPage"),
  InteractionsPage: () => import("@/interactions/InteractionsPage"),
  ValidationPage: () => import("@/validation/ValidationPage"),
  RatesPage: () => import("@/modules/exchange_rates/RatesPage"),
  EshopPage: () => import("@/modules/eshop/EshopPage"),
  EinvoicingPage: () => import("@/modules/einvoicing/EinvoicingPage"),
  ReceivedInvoicePage: () => import("@/modules/einvoicing/received/page/InvoicePage"),
  ConnectTablesPage: () => import("@/modules/connect_tables/ConnectTablesPage"),
  ArchivePage: () => import("@/modules/legal_archive/ArchivePage"),
  SalesPage: () => import("@/modules/sales/SalesPage"),
  BankReconciliationPage: () => import("@/modules/bank_reconciliation/BankReconciliationPage"),
  PricingPage: () => import("@/modules/pricing/PricingPage"),
  InventoryPage: () => import("@/modules/inventory_valuation/InventoryPage"),
  AnalyticsPage: () => import("@/reporting/ReportsPage"),
  ServerPage: () => import("@/diagnostics/ServerPage"),
  ErrorsPage: () => import("@/diagnostics/ErrorsPage"),
  AccountingPage: () => import("@/modules/accounting/AccountingPage"),
};

const TablesPage = lazy(pageLoaders.TablesPage);
const DataEntrySettingsPage = lazy(pageLoaders.DataEntrySettingsPage);
const RecordPage = lazy(pageLoaders.RecordPage);
const KeybindingDiagnosticsPage = lazy(pageLoaders.KeybindingDiagnosticsPage);
const SettingsPage = lazy(pageLoaders.SettingsPage);
const ImportPage = lazy(pageLoaders.ImportPage);
const ExportPage = lazy(pageLoaders.ExportPage);
const QrScanPage = lazy(pageLoaders.QrScanPage);
const DocumentsPage = lazy(pageLoaders.DocumentsPage);
const HistoryPage = lazy(pageLoaders.HistoryPage);
const PermissionsPage = lazy(pageLoaders.PermissionsPage);
const AdminPage = lazy(pageLoaders.AdminPage);
const PostingTemplatesPage = lazy(pageLoaders.PostingTemplatesPage);
const DesignPage = lazy(pageLoaders.DesignPage);
const BuilderPage = lazy(pageLoaders.BuilderPage);
const LogicPage = lazy(pageLoaders.LogicPage);
const InteractionsPage = lazy(pageLoaders.InteractionsPage);
const ValidationPage = lazy(pageLoaders.ValidationPage);
const RatesPage = lazy(pageLoaders.RatesPage);
const SalesPage = lazy(pageLoaders.SalesPage);
const EshopPage = lazy(pageLoaders.EshopPage);
const EinvoicingPage = lazy(pageLoaders.EinvoicingPage);
const ReceivedInvoicePage = lazy(pageLoaders.ReceivedInvoicePage);
const ConnectTablesPage = lazy(pageLoaders.ConnectTablesPage);
const ArchivePage = lazy(pageLoaders.ArchivePage);
const BankReconciliationPage = lazy(pageLoaders.BankReconciliationPage);
const PricingPage = lazy(pageLoaders.PricingPage);
const InventoryPage = lazy(pageLoaders.InventoryPage);
const AnalyticsPage = lazy(pageLoaders.AnalyticsPage);
const ServerPage = lazy(pageLoaders.ServerPage);
const ErrorsPage = lazy(pageLoaders.ErrorsPage);
const AccountingPage = lazy(pageLoaders.AccountingPage);

function SecurityNotice() {
  const auth = useAuth();
  const nav = useNavigate();

  return (
    <PageLayout>
      <div className="rounded-lg border border-warning-text bg-warning-surface text-warning-surface-foreground p-4 text-sm">
        <div className="font-semibold">
          {auth.enrollmentCodes.length > 0 ? uiMessage("ui-message-2d868e445ee8") : uiMessage("ui-message-f3a817530eff")}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0"
          onClick={() => nav(auth.enrollmentCodes.length > 0 ? "/settings?tab=security&section=authenticator" : "/settings?tab=security&section=rules")}
        >
          {uiMessage("ui-message-7f16333e7e9e")}
        </Button>
      </div>
    </PageLayout>
  );
}

function Protected({ allowWhileSecurityPending = false, children }: { allowWhileSecurityPending?: boolean; children: React.ReactNode }) {
  const auth = useAuth();
  if (!auth.authenticated) return <Navigate to="/login" replace />;
  if (!allowWhileSecurityPending && (auth.requiresSecuritySetup || auth.enrollmentCodes.length > 0)) return <SecurityNotice />;
  return <>{children}</>;
}

function Require({ allowWhileSecurityPending = false, check, fallback = "/home", children }: { allowWhileSecurityPending?: boolean; check: (perms: { object: string; action: string }[]) => boolean; fallback?: string; children: React.ReactNode }) {
  const auth = useAuth();
  const nav = useNavigate();
  const { t } = useTranslation();
  if (!auth.authenticated) return <Navigate to="/login" replace />;
  if (!allowWhileSecurityPending && (auth.requiresSecuritySetup || auth.enrollmentCodes.length > 0)) return <SecurityNotice />;
  // Web gates every admin surface on permissions, not role name. Accountant
  // seeded empty lands here as forbidden until granted.
  if (!check(auth.permissions)) {
    return (
      <PageLayout>
        <div className="rounded-lg border border-warning-text bg-warning-surface text-warning-surface-foreground p-4 text-sm">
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
      </PageLayout>
    );
  }
  return <>{children}</>;
}
// Accountant is a plain data role (Ferro: data, not structural). Admin pages,
// permissions, design/logic/validation are web's /admin — gated on struct:*.
// Exchange-rates is its own capability; analytics is read on data:*; import/export
// are separate transfer grants, not implied by read.

function HistoryNavButtons() {
  const nav = useNavigate();
  const { t } = useTranslation();
  const history = useNavigationHistory();

  function entryLabel(entry: NavigationHistoryEntry | null): string {
    if (!entry) return "";
    if ("route" in entry) return entry.label;
    if (entry.label) return `${entry.table} · ${entry.label}`;
    return entry.recordId ? `${entry.table} #${entry.recordId}` : entry.table;
  }

  async function stepHistory(direction: "back" | "forward") {
    if (direction === "back" ? !history.canBack : !history.canForward) return;
    if (!await confirmDiscardUnsavedChanges()) return;
    const target = direction === "back" ? history.back() : history.forward();
    if (!target) return;
    if ("route" in target) return nav(target.route, { state: { way: target.way } });
    const workspace = useWorkspace.getState();
    const fromPage = "route" in history.entries[history.index];
    if ((fromPage || target.way) && target.profile !== "global" && target.profile !== workspace.selectedProfile) {
      workspace.setSelectedProfile(target.profile);
    }
    history.withoutRecording(() => {
      if (target.recordId) {
        workspace.openExactRecord(target.profile, target.table, target.recordId, target.version, undefined, target.way);
      } else {
        workspace.openRecordBuffer(target.profile, target.table, !!target.way, undefined, undefined, target.way);
      }
    });
    await recordBuffersSettled();
    nav("/record");
  }

  const backTitle = history.previousEntry
    ? t("nav-history-back-to", { target: entryLabel(history.previousEntry) })
    : t("nav-history-back");
  const forwardTitle = history.nextEntry
    ? t("nav-history-forward-to", { target: entryLabel(history.nextEntry) })
    : t("nav-history-forward");

  return (
    <div className="flex shrink-0 items-center gap-0.5 max-sm:hidden">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        disabled={!history.canBack}
        aria-label={backTitle}
        title={backTitle}
        onClick={() => { void stepHistory("back"); }}
      >
        <ArrowLeft className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        disabled={!history.canForward}
        aria-label={forwardTitle}
        title={forwardTitle}
        onClick={() => { void stepHistory("forward"); }}
      >
        <ArrowRight className="size-4" />
      </Button>
    </div>
  );
}

function SidebarSearch() {
  const { openMobile, setOpenMobile, isMobile } = useSidebar();
  const location = useLocation();

  useEffect(() => {
    setOpenMobile(false);
  }, [location.pathname, location.search, isMobile, setOpenMobile]);

  return <CommandPalette shortcutDisabled={openMobile} />;
}

export default function App() {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const reconnecting = useSyncExternalStore(subscribeConnectionRecovery, isConnectionRecovering);
  const connectionLock = useSyncExternalStore(connectionOutage.subscribe, connectionOutage.lock);
  const customEshopAvailable = useCustomEshopAvailability();
  useEshopSyncNotices();
  useRecordSync();
  const companyUpdates = useCompanyUpdates();
  const auth = useAuth();
  const ui = useUi();
  const nav = useNavigate();
  const loc = useLocation();
  const [ready, setReady] = useState(false);
  const [topBarHidden, setTopBarHidden] = useState(() => {
    try {
      return localStorage.getItem(TOP_BAR_HIDDEN_KEY) === "true";
    } catch {
      return false;
    }
  });
  const toggleTopBar = (hidden: boolean) => {
    setTopBarHidden(hidden);
    try { localStorage.setItem(TOP_BAR_HIDDEN_KEY, String(hidden)); } catch {}
  };
  const onRecordPage = loc.pathname === "/record";
  const [recordMapSlot, setRecordMapSlot] = useState<HTMLDivElement | null>(null);
  const fillsViewport = onRecordPage;
  // Open record buffers keep their page mounted behind other pages once visited, avoiding eager loads on sign-in.
  const hasRecordBuffers = useWorkspace((state) => state.recordBuffers.length > 0);
  const [recordPageVisited, setRecordPageVisited] = useState(onRecordPage);
  useEffect(() => {
    if (!auth.authenticated) setRecordPageVisited(false);
    else if (onRecordPage) setRecordPageVisited(true);
  }, [auth.authenticated, onRecordPage]);
  const [applicationError, setApplicationError] = useState<ApplicationError | null>(null);
  const { t } = useTranslation();
  useEffect(() => installMobileViewport(), []);
  const authRecoveryInFlight = useRef(false);
  const wasAuthenticated = useRef(auth.authenticated);
  useEffect(() => {
    if (auth.authenticated && !wasAuthenticated.current) {
      const connection = useConnection.getState().active;
      if (connection) toast.info(t("login-connected"), { description: `${connection.name} · ${connection.endpoint}` });
    }
    wasAuthenticated.current = auth.authenticated;
  }, [auth.authenticated, t]);

  useEffect(() => {
    if (!ready || !auth.authenticated) return;
    const accountantPages = ["TablesPage", "RecordPage", "DocumentsPage", "HistoryPage"] as const;
    const accountantPageNames = new Set<string>(accountantPages);
    const loadRecordGrid = () => import("@/records/components/grid/RecordGridView");
    const queue: Array<() => Promise<unknown>> = auth.role === "accountant"
      ? [
          ...accountantPages.map((name) => pageLoaders[name]),
          loadRecordGrid,
        ]
      : isAdminRole(auth.role)
        ? [
            pageLoaders.TablesPage,
            pageLoaders.RecordPage,
            loadRecordGrid,
            ...accountantPages.slice(2).map((name) => pageLoaders[name]),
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
    const generation = currentGeneration();
    auth.setRequiresSecuritySetup(session.requires_security_setup);
    const workspace = useWorkspace.getState();
    const current = useAuth.getState();
    const resuming = current.authenticated && current.serverId === session.server_id && current.userId === session.user_id;
    workspace.resumeRecordBuffers(session.server_id, session.user_id);
    if (!resuming) {
      workspace.setProfiles([]);
      workspace.setTables([]);
    }
    auth.setUser(session.username, session.role, session.timezone, session.phone_country, session.server_id, session.user_id);
    // Hydrate effective permissions (Casbin resolved, inheritance included) so
    // nav + route gates match web's authorization_snapshot, not just role name.
    const snapshot: any = await authApi.getAuthorization();
    if (!isCurrentGeneration(generation)) return;
    const permissions: { object: string; action: string }[] = Array.isArray(snapshot?.permissions) ? snapshot.permissions : [];
    auth.setPermissions(permissions);
    auth.setAuthenticated(true);
  };

  const leaveToLogin = () => {
    const workspace = useWorkspace.getState();
    advanceGeneration();
    useAuth.getState().clear();
    workspace.setProfiles([]);
    workspace.setTables([]);
    setApplicationError(null);
    nav("/login", { replace: true, state: { returnTo: `${loc.pathname}${loc.search}` } });
  };

  const resumeAfterSignIn = async (session: AuthSession) => {
    const current = useAuth.getState();
    if (current.serverId !== session.server_id || current.userId !== session.user_id) {
      persistRecordBuffers();
      commitSwitch();
      window.location.hash = "#/home";
      window.location.reload();
      return;
    }
    connectionOutage.restore();
    await applySession(session);
  };

  const signOutFromLock = async () => {
    persistRecordBuffers();
    await authApi.logout().catch(() => {});
    leaveToLogin();
    connectionOutage.restore();
  };

  useEffect(() => {
    let cancelled = false;
    diagnosticsApi.getSettings().then((s) => {
      configureDateOrder(s.i18n.date_order);
      const theme = themeFromSettings(s);
      try { localStorage.setItem("app:theme", theme); } catch {}
      void loadTheme(theme, diagnosticsApi.resolveTheme);
      applyTypography(typographyFromSettings(s));
      applyRecordSize(s.gui.record_size);
      useCursorZoom.getState().hydratePreferences({ defaultScale: s.gui.magnifier_zoom / 100, followCursor: s.gui.magnifier_follow_cursor });
      setLanguage(s?.i18n?.language);
      const problems = configProblemCount(s);
      if (problems > 0) {
        const page = s.issues.some((issue) => !isKeyIssue(issue)) ? "/settings" : "/diagnostics/keybindings";
        toast.warning(tr("config-issues-toast", { count: problems }), { id: "config-issues", action: { label: tr("config-issues-open"), onClick: () => nav(page) } });
      }
    }).catch(() => {});
    void openSavedConnection({
      connect: connectionsApi.connect,
      view: useConnection.getState(),
      acceptSession: applySession,
      formatError: translateError,
      isCurrent: () => !cancelled,
    });
    setReady(true);
    // Re-hydrate on window focus; the snapshot is authoritative.
    const onFocus = () => {
      if (!useAuth.getState().authenticated || isSwitching()) return;
      authApi.getAuthorization().then((snap: any) => {
        const perms: { object: string; action: string }[] = Array.isArray(snap?.permissions) ? snap.permissions : [];
        auth.setPermissions(perms);
      }).catch(() => {});
    };
    window.addEventListener("focus", onFocus);
    // unsaved guard – mirrors `gui/app.slint:581` confirm-navigation
    const handler = (e: BeforeUnloadEvent) => {
      if (!isSwitchCommitted() && hasUnsavedWorkspaceChanges()) {
        persistRecordBuffers();
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => { cancelled = true; window.removeEventListener("beforeunload", handler); window.removeEventListener("focus", onFocus); };
  }, []);

  useEffect(() => {
    const recoverAuthentication = (event: Event) => {
      if (authRecoveryInFlight.current || !useAuth.getState().authenticated) return;
      const detail = (event as CustomEvent<AuthRecoveryDetail>).detail;
      // A session lost during an outage signs in over the open pages, so nothing is closed.
      if (!detail.session && detail.reason !== "endpoint-changed" && connectionOutage.active()) {
        persistRecordBuffers();
        connectionOutage.requireSignIn();
        return;
      }
      authRecoveryInFlight.current = true;
      const generation = currentGeneration();
      persistRecordBuffers();
      const recovery = detail.reason === "endpoint-changed" ? authApi.restoreSession() : Promise.resolve(detail.session ?? null);
      void recovery
        .then(async (session) => {
          if (!isCurrentGeneration(generation) || isSwitching()) return;
          if (session) {
            await applySession(session);
            return;
          }
          leaveToLogin();
        })
        .catch(() => {
          if (!isCurrentGeneration(generation) || isSwitching()) return;
          leaveToLogin();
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
    if (!auth.authenticated) useAuth.getState().setEnrollmentCodes([]);
    if (!auth.authenticated || !auth.requiresSecuritySetup) return;
    let active = true;
    let refreshing = false;
    const refresh = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const session = await authApi.restoreSession(true);
        if (active && session && !session.requires_security_setup) await applySession(session);
      } catch {} finally { refreshing = false; }
    };
    void refresh();
    const interval = window.setInterval(() => void refresh(), 15_000);
    window.addEventListener("focus", refresh);
    return () => { active = false; window.clearInterval(interval); window.removeEventListener("focus", refresh); };
  }, [auth.authenticated, auth.requiresSecuritySetup]);

  useEffect(() => {
    let lastActivity = 0;
    const activity = () => {
      if (!useAuth.getState().authenticated || isSwitching() || Date.now() - lastActivity < 30_000) return;
      lastActivity = Date.now();
      void connectionInvoke("connection_activity").catch(() => {});
    };
    const health = window.setInterval(() => {
      if (!useAuth.getState().authenticated || isSwitching() || connectionOutage.signInRequired()) return;
      const generation = currentGeneration();
      void connectionInvoke<ConnectionHealth>("connection_failure").then(health => {
        if (!isCurrentGeneration(generation) || isSwitching() || !useAuth.getState().authenticated) return;
        if (health.state === "signed_out") {
          window.dispatchEvent(new CustomEvent(authRecoveryEvent, { detail: { reason: "signed-out", session: null } }));
        } else if (health.failure) {
          toast.error(health.failure);
          window.dispatchEvent(new CustomEvent(authRecoveryEvent, { detail: { reason: "unauthenticated", session: null } }));
        } else if (health.requires_security_setup) {
          useAuth.getState().setRequiresSecuritySetup(true);
        }
      }).catch(() => {});
    }, 1_000);
    window.addEventListener("pointerdown", activity);
    window.addEventListener("keydown", activity);
    return () => { window.clearInterval(health); window.removeEventListener("pointerdown", activity); window.removeEventListener("keydown", activity); };
  }, []);

  if (!ready) return <div className="flex h-screen items-center justify-center text-sm text-muted-foreground">{t("app-loading")}</div>;

  const isAuthRoute = loc.pathname === "/login" || loc.pathname === "/register";

  if (auth.authenticated && isAuthRoute) return <Navigate to="/home" replace />;

  const recordPageMounted = auth.authenticated && !auth.requiresSecuritySetup && auth.enrollmentCodes.length === 0
    && (onRecordPage || (recordPageVisited && hasRecordBuffers));
  const recordPageShown = recordPageMounted && onRecordPage;
  const mapSlot = recordPageShown && <div ref={setRecordMapSlot} className="contents" />;
  const breadcrumbBar = topBarHidden && (
    <div data-app-breadcrumbs="" className={`flex min-w-0 shrink-0 items-center gap-2 pr-10 ${fillsViewport ? "py-3 pl-4 max-sm:pl-3" : "mb-4"}`}>
      <SidebarTrigger className="-ml-1 shrink-0" />
      <HistoryNavButtons />
      <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4 max-sm:mr-0" />
      <div className="min-w-0 flex-1 overflow-hidden">
        <AdminBreadcrumbs />
      </div>
      {mapSlot}
    </div>
  );

  if (!auth.authenticated) {
    return (
      <ConfirmDialogProvider>
      <GuideReporter />
      <TooltipProvider>
        <Routes>
          <Route path="/connections" element={<ConnectionsPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </TooltipProvider>
      </ConfirmDialogProvider>
    );
  }

  return (
    <ConfirmDialogProvider>
      <GuideReporter />
      <TooltipProvider>
      <MessageDialog
        open={applicationError !== null}
        onOpenChange={(open) => {
          if (!open) setApplicationError(null);
        }}
        className="sm:max-w-xl"
        title={applicationError?.title || t("msg-error")}
        titleClassName="text-destructive-text"
        description={applicationError?.message}
        descriptionClassName="max-h-[min(60vh,32rem)] overflow-y-auto whitespace-pre-wrap break-words text-foreground"
        footer={<Button type="button" onClick={() => setApplicationError(null)}>{t("common-dismiss")}</Button>}
      />
      <ImportCompletionDialog />
      <AiHelperDrawer />
      <ConnectionLockOverlay lock={connectionLock} signInActive={connectionOutage.signInRequired} onSession={resumeAfterSignIn} onSignOut={signOutFromLock} />
      <SidebarProvider
        open={!ui.sidebarCollapsed}
        onOpenChange={(open) => {
          if (open !== !useUi.getState().sidebarCollapsed) useUi.getState().toggleSidebar();
        }}
        data-app-shell=""
        className="safe-area-inset h-[var(--visual-viewport-height,100dvh)] min-h-0 max-w-full overflow-hidden bg-background"
      >
        <KeybindingShell />
        <Sidebar pendingCompanies={companyUpdates.directory?.pending} />
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <Collapsible data-app-topbar="" open={!topBarHidden} onOpenChange={(open) => toggleTopBar(!open)} className="relative shrink-0 bg-background">
            <CollapsibleContent forceMount className="data-[state=closed]:hidden">
              <div data-slot="topbar" className={`mx-auto flex h-14 w-full min-w-0 max-w-none items-center gap-2 border-b py-0 pr-14 pl-4 sm:pr-16 sm:pl-6 max-sm:h-auto max-sm:flex-wrap max-sm:gap-y-2 max-sm:pr-12 max-sm:pl-3 ${onRecordPage ? "max-sm:min-h-12 max-sm:py-1.5" : "max-sm:min-h-14 max-sm:py-2"}`}>
                <SidebarTrigger className="-ml-1 shrink-0" />
                <HistoryNavButtons />
                <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4 max-sm:mr-0" />
                <div data-slot="topbar-breadcrumbs" className="min-w-0 flex-1 overflow-hidden">
                  <AdminBreadcrumbs />
                </div>
                {/* Desktop keeps workspace profile switching in the sidebar header; phones keep their compact selector row on non-record pages. */}
                <div className="ml-auto flex min-w-0 shrink items-center gap-2 sm:gap-3 max-sm:contents">
                  <div className={onRecordPage ? "contents max-sm:hidden" : "contents max-sm:order-last max-sm:-mr-9 max-sm:flex max-sm:min-w-0 max-sm:grow max-sm:basis-full max-sm:items-center max-sm:gap-2"}>
                    <div className="hidden max-sm:contents">
                      <ProfileSelector />
                    </div>
                    {!onRecordPage && <TableSelector />}
                  </div>
                  <SidebarSearch />
                  {!topBarHidden && mapSlot}
                  <AiHelperTrigger />
                </div>
              </div>
            </CollapsibleContent>
            <CollapsibleTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="group absolute right-3 top-3 z-40 transition-colors motion-reduce:transition-none data-[state=closed]:top-6 sm:right-4 max-sm:right-2 max-sm:top-2 max-sm:data-[state=closed]:top-3"
                aria-label={t(topBarHidden ? "nav-show-top-bar" : "nav-hide-top-bar")}
                title={t(topBarHidden ? "nav-show-top-bar" : "nav-hide-top-bar")}
              >
                <ChevronDown className="transition-transform duration-200 group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
              </Button>
            </CollapsibleTrigger>
          </Collapsible>
          {reconnecting && (
            <div role="status" className="mx-4 my-2 shrink-0 sm:mx-6">
              <FeedbackAlert tone="warning">{t("connection-reconnecting")}</FeedbackAlert>
            </div>
          )}
          {recordPageMounted && (
            // Its own viewport: inside the shared one, the record page would remount whenever that viewport changes layout.
            <div data-record-page="true" hidden={!recordPageShown} aria-hidden={!recordPageShown || undefined} className={recordPageShown ? "contents" : "hidden"}>
              <PageViewport flush>
                {recordPageShown && breadcrumbBar}
                <Suspense fallback={<PageLayout><LoadingStatus label={t("app-loading")} /></PageLayout>}>
                  <RecordMapNavbarSlot.Provider value={recordMapSlot}>
                    <RecordPage routeActive={recordPageShown} companyUpdates={companyUpdates} />
                  </RecordMapNavbarSlot.Provider>
                </Suspense>
              </PageViewport>
            </div>
          )}
          {!recordPageShown && (
          <PageViewport flush={fillsViewport}>
              {breadcrumbBar}
              <Suspense fallback={<PageLayout><LoadingStatus label={t("app-loading")} /></PageLayout>}>
              <Routes>
                <Route path="/home" element={<Protected allowWhileSecurityPending><HomePage /></Protected>} />
                <Route path="/tables" element={<Protected><TablesPage /></Protected>} />
                <Route path="/table-settings/data-entry" element={<Protected><DataEntrySettingsPage /></Protected>} />
                <Route path="/record" element={<Protected>{null}</Protected>} />
                <Route path="/diagnostics/keybindings" element={<Protected allowWhileSecurityPending><KeybindingDiagnosticsPage /></Protected>} />
                <Route path="/settings" element={<Protected allowWhileSecurityPending><SettingsPage /></Protected>} />
                <Route path="/import" element={<Require check={(p) => canTransferAnything(p, "import")}><ImportPage /></Require>} />
                <Route path="/export" element={<Require check={(p) => canTransferAnything(p, "export")}><ExportPage /></Require>} />
                <Route path="/qr-scan" element={<Protected><QrScanPage /></Protected>} />
                <Route path="/documents" element={<Protected><DocumentsPage /></Protected>} />
                <Route path="/history" element={<Protected><HistoryPage /></Protected>} />
                <Route path="/permissions" element={<Require allowWhileSecurityPending check={(permissions) => auth.role === "superadmin" || canOpenPermissions(permissions)}><PermissionsPage /></Require>} />
                <Route path="/admin" element={<Protected allowWhileSecurityPending><AdminPage /></Protected>} />
                <Route path="/posting-templates" element={<Require allowWhileSecurityPending check={(p) => canManage(p, STRUCT_PROFILE)}><PostingTemplatesPage /></Require>} />
                <Route path="/table-settings" element={<Require allowWhileSecurityPending check={(p) => canManage(p, STRUCT_TABLE)}><DesignPage key="table" /></Require>} />
                <Route path="/profile-settings" element={<Require allowWhileSecurityPending check={(p) => canManage(p, STRUCT_PROFILE)}><DesignPage key="profile" scope="profile" /></Require>} />
                <Route path="/create-table" element={<Require allowWhileSecurityPending check={(p) => canManage(p, STRUCT_TABLE)}><BuilderPage /></Require>} />
                <Route path="/logic" element={<Require allowWhileSecurityPending check={(p) => canManage(p, STRUCT_SCRIPT)}><LogicPage /></Require>} />
                <Route path="/interactions" element={<Require allowWhileSecurityPending check={(p) => canManage(p, STRUCT_SCRIPT)}><InteractionsPage /></Require>} />
                <Route path="/validation" element={<Require allowWhileSecurityPending check={(p) => canManage(p, STRUCT_VALIDATION)}><ValidationPage /></Require>} />
                <Route path="/exchange-rates" element={<Require allowWhileSecurityPending check={canReadExchangeRates}><RatesPage /></Require>} />
                <Route path="/sales" element={<Protected><SalesPage /></Protected>} />
                {customEshopAvailable && <Route path="/eshop" element={<Protected><EshopPage /></Protected>} />}
                <Route path="/bank-reconciliation" element={<Protected><BankReconciliationPage /></Protected>} />
                <Route path="/pricing" element={<Protected><PricingPage /></Protected>} />
                <Route path="/einvoicing" element={<Protected><EinvoicingPage /></Protected>} />
                <Route path="/einvoicing/received" element={<Protected><ReceivedInvoicePage /></Protected>} />
                {/* An older link to the import of the same invoice. */}
                <Route path="/einvoicing/import" element={<Navigate to={{ pathname: "/einvoicing/received", search: loc.search }} replace />} />
                <Route path="/connect-tables" element={<Protected><ConnectTablesPage /></Protected>} />
                <Route path="/legal-archive" element={<Protected><ArchivePage /></Protected>} />
                <Route path="/inventory" element={<Protected><InventoryPage /></Protected>} />
                <Route path="/errors" element={<Protected><ErrorsPage /></Protected>} />
                <Route path="/analytics" element={<Protected><AnalyticsPage /></Protected>} />
                <Route path="/accounting" element={<Require check={canOpenAccounting}><AccountingPage /></Require>} />
                <Route path="/server" element={<Protected allowWhileSecurityPending><ServerPage directory={companyUpdates.directory} /></Protected>} />
                <Route path="*" element={<Navigate to="/home" replace />} />
              </Routes>
              </Suspense>
          </PageViewport>
          )}
        </div>
      </SidebarProvider>
      </TooltipProvider>
    </ConfirmDialogProvider>
  );
}
