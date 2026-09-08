import { translate as tr } from "@/i18n";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { cn, initials } from "@/lib/utils";
import { useAuth, useUi, useWorkspace } from "@/stores/app";
import { api } from "@/api/tauri";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  House, Table2, Database, Search, FileInput, FileOutput, Files, History, Printer,
  ShieldCheck, SlidersHorizontal, TableProperties, Workflow, ListChecks, ArrowLeftRight, ChartNoAxesCombined, ServerCog, CircleAlert,
  Ellipsis, ChevronsDown, ChevronsUp, PanelLeftClose, PanelLeftOpen, Settings, LogOut, ChevronDown, LayoutDashboard, X, BookOpenCheck,
} from "lucide-react";
import { useState, useMemo } from "react";
import {
  canManage,
  canOpenAdmin,
  canOpenPermissions,
  canOpenAccounting,
  canReadExchangeRates,
  canReadInternalErrors,
  canTransferAnything,
  STRUCT_SCRIPT,
  STRUCT_TABLE,
  STRUCT_PROFILE,
  STRUCT_VALIDATION,
} from "@/lib/authz";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { useTranslation } from "@/i18n";

type NavItem = {
  to: string;
  labelKey: string;
  icon: any;
  needTable?: boolean;
  admin?: boolean;
  match?: string[];
  settingsTo?: string;
  needPerm?: (perms: { object: string; action: string }[]) => boolean;
};

const primary: NavItem[] = [
  { to: "/home", labelKey: "nav-home", icon: House },
  { to: "/tables", labelKey: "nav-tables", icon: Table2 },
  { to: "/record", labelKey: "nav-record", icon: Database, needTable: true, settingsTo: "/settings?tab=record" },
];

const tools: NavItem[] = [
  { to: "/search", labelKey: "nav-search", icon: Search },
  { to: "/documents", labelKey: "nav-documents", icon: Files },
  { to: "/history", labelKey: "nav-history", icon: History },
  { to: "/print", labelKey: "nav-print", icon: Printer },
];

const accountantTools: NavItem[] = [
  { to: "/accounting", labelKey: "nav-accounting", icon: BookOpenCheck, needPerm: canOpenAccounting },
  { to: "/import", labelKey: "nav-import", icon: FileInput, needPerm: (p) => canTransferAnything(p, "import") },
  { to: "/export", labelKey: "nav-export", icon: FileOutput, needPerm: (p) => canTransferAnything(p, "export") },
  { to: "/analytics", labelKey: "nav-analytics", icon: ChartNoAxesCombined, needPerm: (p) => p.some((x) => x.object.startsWith("data:") && x.action === "read") },
];

const admin: NavItem[] = [
  { to: "/admin", labelKey: "nav-admin", icon: LayoutDashboard, needPerm: canOpenAdmin },
  { to: "/permissions", labelKey: "nav-permissions", icon: ShieldCheck, needPerm: canOpenPermissions },
  { to: "/table-settings", labelKey: "nav-design", icon: SlidersHorizontal, needPerm: (p) => canManage(p, STRUCT_TABLE) },
  { to: "/profile-settings", labelKey: "nav-profile-settings", icon: SlidersHorizontal, needPerm: (p) => canManage(p, STRUCT_PROFILE) },
  { to: "/create-table", labelKey: "nav-create-table", icon: TableProperties, needPerm: (p) => canManage(p, STRUCT_TABLE) },
  { to: "/logic", labelKey: "nav-table-logic", icon: Workflow, needPerm: (p) => canManage(p, STRUCT_SCRIPT) },
  { to: "/validation", labelKey: "nav-validations", icon: ListChecks, needPerm: (p) => canManage(p, STRUCT_VALIDATION) },
  { to: "/exchange-rates", labelKey: "nav-rates", icon: ArrowLeftRight, needPerm: canReadExchangeRates },
  { to: "/errors", labelKey: "nav-errors", icon: CircleAlert, needPerm: canReadInternalErrors },
  { to: "/server", labelKey: "nav-server", icon: ServerCog },
];

function NavRow({ item, collapsed, onNavigate }: { item: NavItem; collapsed: boolean; onNavigate?: () => void }) {
  const ws = useWorkspace();
  const nav = useNavigate();
  const location = useLocation();
  const disabled = !!item.needTable && !ws.selectedTable;
  const Icon = item.icon;
  const { t } = useTranslation();
  const label = t(item.labelKey);
  const link = (
    <NavLink
      to={item.to}
      onClick={(e) => {
        if (disabled) {
          e.preventDefault();
          return;
        }
        if ((item.to !== "/record" || location.pathname !== "/record") && !confirmDiscardUnsavedChanges()) {
          e.preventDefault();
          return;
        }
        onNavigate?.();
      }}
      className={({ isActive }) =>
        cn(
          "flex h-8 min-w-0 items-center gap-2 overflow-hidden rounded-md px-3 text-sm font-medium transition-colors",
          isActive
            ? "bg-primary text-primary-foreground"
            : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground",
          disabled && "pointer-events-none opacity-40",
          collapsed && "justify-center px-2",
        )
      }
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed && <span className="truncate">{label}</span>}
    </NavLink>
  );
  const linkWithTooltip = (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
  if (!collapsed) {
    const settingsTo = item.settingsTo;
    if (!settingsTo) return link;
    return (
      <div className="group flex items-center gap-0.5">
        <div className="min-w-0 flex-1">{link}</div>
        <Button
          variant="ghost"
          size="icon-xs"
          disabled={disabled}
          className="h-8 w-8 text-sidebar-foreground/50 opacity-0 hover:bg-sidebar-accent hover:text-sidebar-foreground group-hover:opacity-100 focus-visible:opacity-100"
          aria-label={t("nav-item-settings", { item: label })}
          title={t("nav-item-settings", { item: label })}
          onClick={() => {
            if (confirmDiscardUnsavedChanges()) {
              nav(settingsTo);
              onNavigate?.();
            }
          }}
        >
          <Settings className="h-3.5 w-3.5" />
        </Button>
      </div>
    );
  }
  return linkWithTooltip;
}

export function Sidebar({ variant = "desktop", onClose }: { variant?: "desktop" | "drawer"; onClose?: () => void }) {
  const auth = useAuth();
  const ui = useUi();
  const ws = useWorkspace();
  const nav = useNavigate();
  const location = useLocation();
  const [moreOpen, setMoreOpenRaw] = useState(() => {
    try {
      const raw = localStorage.getItem("ui:sidebarMoreOpen");
      return raw === null ? true : raw === "true";
    } catch {
      return true;
    }
  });
  const { t } = useTranslation();
  const collapsed = variant === "desktop" && ui.sidebarCollapsed;
  const toggleMoreOpen = () => {
    setMoreOpenRaw((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("ui:sidebarMoreOpen", String(next));
      } catch {}
      return next;
    });
  };

  const visibleTools = useMemo(() => tools, []);
  const visibleAccountant = useMemo(
    () => accountantTools.filter((i) => !i.needPerm || i.needPerm(auth.permissions)),
    [auth.permissions],
  );
  const visibleAdmin = useMemo(
    () => admin.filter((i) => !i.needPerm || i.needPerm(auth.permissions)),
    [auth.permissions],
  );

  if (variant === "desktop" && collapsed) return null;

  return (
    <aside
      className={cn(
        "flex h-full min-h-0 shrink-0 flex-col overflow-hidden border-r bg-sidebar text-sidebar-foreground",
        variant === "desktop"
          ? "hidden w-[var(--sidebar-expanded-width)] max-w-[50vw] md:flex"
          : "w-full max-w-none"
      )}
    >
      <div className={cn("flex h-11 shrink-0 items-center border-b border-sidebar-border", collapsed ? "justify-center" : "gap-2 px-3")}>
        {!collapsed && (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-sidebar-primary font-bold text-sidebar-primary-foreground">
            {tr("gui-k-2")}
          </div>
        )}
        {!collapsed && (
          <span className="min-w-0 truncate text-sm font-semibold tracking-tight">{tr("gui-komp-ac")}</span>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label={variant === "drawer" ? t("nav-close") : collapsed ? t("nav-expand-sidebar") : t("nav-collapse-sidebar")}
          title={variant === "drawer" ? t("nav-close") : collapsed ? t("nav-expand-sidebar") : t("nav-collapse-sidebar")}
          className={cn("h-7 w-7 shrink-0 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground", !collapsed && "ml-auto")}
          onClick={variant === "drawer" ? onClose : () => ui.toggleSidebar()}
        >
          {variant === "drawer" ? <X className="h-4 w-4" />: collapsed ?<PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </Button>
      </div>

      <ScrollArea className="min-h-0 min-w-0 flex-1 overflow-x-hidden">
        <div className="min-w-0 space-y-2 overflow-x-hidden p-2">
          <nav className="space-y-0.5">
            {primary.map((i) => <NavRow key={i.to} item={i} collapsed={false} onNavigate={onClose} />)}
          </nav>

          <Separator className="my-1 bg-sidebar-border" />

          <div>
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleMoreOpen}
              className="h-7 w-full justify-start px-3 py-0 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground"
            >
              <Ellipsis className="h-3 w-3" />
              {" "}
              {t("nav-workspace")}
              {" "}
              {moreOpen ? <ChevronsUp className="ml-auto h-3 w-3" /> : <ChevronsDown className="ml-auto h-3 w-3" />}
            </Button>
            {moreOpen && (
              <nav className="mt-0.5 space-y-0.5">
                {visibleTools.map((i) => <NavRow key={i.to} item={i} collapsed={false} onNavigate={onClose} />)}
              </nav>
            )}
          </div>

          {visibleAccountant.length > 0 && (
            <>
              <Separator className="my-1 bg-sidebar-border" />
              <div className="flex h-6 items-center px-3 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">
                {t("nav-data-reports")}
              </div>
              <nav className="space-y-0.5">
                {visibleAccountant.map((i) => <NavRow key={i.to} item={i} collapsed={false} onNavigate={onClose} />)}
              </nav>
            </>
          )}

          {visibleAdmin.length > 0 && (
            <>
              <Separator className="my-1 bg-sidebar-border" />
              <div className="flex h-6 items-center px-3 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">
                {t("nav-management")}
              </div>
              <nav className="space-y-0.5">
                {visibleAdmin.map((i) => <NavRow key={i.to} item={i} collapsed={false} onNavigate={onClose} />)}
              </nav>
            </>
          )}
        </div>
      </ScrollArea>

      <div className="shrink-0 border-t border-sidebar-border p-1.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              aria-label={collapsed ? t("nav-account-menu", { username: auth.username }) : undefined}
              title={collapsed ? t("nav-account-menu", { username: auth.username }) : undefined}
              className={cn(
                "h-auto w-full gap-2 py-1.5 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground",
                collapsed ? "justify-center px-0" : "justify-start px-2"
              )}
            >
              <Avatar className="size-7">
                <AvatarFallback className="bg-sidebar-accent text-xs text-sidebar-foreground">
                  {initials(auth.username)}
                </AvatarFallback>
              </Avatar>
              {!collapsed && (
                <>
                  <div className="min-w-0 text-left">
                    <div className="truncate text-sm font-medium leading-none">{auth.username}</div>
                    <div className="truncate text-xs opacity-60">{auth.role}</div>
                  </div>
                  <ChevronDown className="ml-auto h-4 w-4 opacity-60" />
                </>
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end" className="w-56">
            <DropdownMenuLabel>{t("nav-signed-in-as", { username: auth.username })}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                if (location.pathname !== "/settings" && confirmDiscardUnsavedChanges()) {
                  nav("/settings");
                  onClose?.();
                }
              }}
            >
              <Settings className="mr-2 h-4 w-4" />
              {t("nav-settings")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={async () => {
                if (!confirmDiscardUnsavedChanges()) return;
                await api.logout();
                auth.clear();
                ws.clearRecordBuffers();
                ws.setSelectedProfile("");
                ws.setSelectedTable("", "");
                ws.setTables([]);
                nav("/login");
                onClose?.();
              }}
            >
              <LogOut className="mr-2 h-4 w-4" />
              {t("nav-sign-out")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  );
}
