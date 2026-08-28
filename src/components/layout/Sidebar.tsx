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
  ShieldCheck, Palette, TableProperties, Workflow, ListChecks, ArrowLeftRight, ChartNoAxesCombined,
  Ellipsis, ChevronsDown, ChevronsUp, PanelLeftClose, PanelLeftOpen, Settings, LogOut, ChevronDown, LayoutDashboard, X,
} from "lucide-react";
import { useState, useMemo } from "react";
import {
  canManage,
  canOpenAdmin,
  canOpenPermissions,
  canReadExchangeRates,
  canTransferAnything,
  STRUCT_SCRIPT,
  STRUCT_TABLE,
  STRUCT_VALIDATION,
} from "@/lib/authz";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";

type NavItem = {
  to: string;
  label: string;
  icon: any;
  needTable?: boolean;
  admin?: boolean;
  match?: string[];
  settingsTo?: string;
  needPerm?: (perms: { object: string; action: string }[]) => boolean;
};

const primary: NavItem[] = [
  { to: "/home", label: "Home", icon: House },
  { to: "/tables", label: "Tables", icon: Table2 },
  { to: "/record", label: "Record", icon: Database, needTable: true, settingsTo: "/settings?tab=record" },
];

const tools: NavItem[] = [
  { to: "/search", label: "Search", icon: Search },
  { to: "/documents", label: "Documents", icon: Files },
  { to: "/history", label: "History", icon: History },
  { to: "/print", label: "Print", icon: Printer },
];

const accountantTools: NavItem[] = [
  { to: "/import", label: "Import CSV", icon: FileInput, needPerm: (p) => canTransferAnything(p, "import") },
  { to: "/export", label: "Export CSV", icon: FileOutput, needPerm: (p) => canTransferAnything(p, "export") },
  { to: "/analytics", label: "Analytics", icon: ChartNoAxesCombined, needPerm: (p) => p.some((x) => x.object.startsWith("data:") && x.action === "read") },
];

const admin: NavItem[] = [
  { to: "/admin", label: "Admin", icon: LayoutDashboard, needPerm: canOpenAdmin },
  { to: "/permissions", label: "Permissions", icon: ShieldCheck, needPerm: canOpenPermissions },
  { to: "/design", label: "Design", icon: Palette, needPerm: (p) => canManage(p, STRUCT_TABLE) },
  { to: "/create-table", label: "Create table", icon: TableProperties, needPerm: (p) => canManage(p, STRUCT_TABLE) },
  { to: "/logic", label: "Table logic", icon: Workflow, needPerm: (p) => canManage(p, STRUCT_SCRIPT) },
  { to: "/validation", label: "Validations", icon: ListChecks, needPerm: (p) => canManage(p, STRUCT_VALIDATION) },
  { to: "/exchange-rates", label: "Exchange rates", icon: ArrowLeftRight, needPerm: canReadExchangeRates },
];

function NavRow({ item, collapsed, onNavigate }: { item: NavItem; collapsed: boolean; onNavigate?: () => void }) {
  const ws = useWorkspace();
  const location = useLocation();
  const disabled = !!item.needTable && !ws.selectedTable;
  const Icon = item.icon;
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
          isActive ? "bg-primary text-primary-foreground" : "text-sidebar-foreground/80 hover:bg-white/10 hover:text-sidebar-foreground",
          disabled && "pointer-events-none opacity-40",
          collapsed && "justify-center px-2",
        )
      }
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </NavLink>
  );
  const linkWithTooltip = (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>
  );
  if (!collapsed) {
    if (!item.settingsTo) return link;
    return (
      <div className="group flex items-center gap-0.5">
        <div className="min-w-0 flex-1">{link}</div>
        <Button
          variant="ghost"
          size="icon-xs"
          disabled={disabled}
          className="h-8 w-8 text-sidebar-foreground/50 opacity-0 hover:bg-white/10 hover:text-sidebar-foreground group-hover:opacity-100 focus-visible:opacity-100"
          aria-label={`${item.label} settings`}
          title={`${item.label} settings`}
          onClick={() => {
            if (confirmDiscardUnsavedChanges()) {
              window.location.hash = `#${item.settingsTo}`;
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

  if (variant === "desktop" && collapsed) {
    return (
      <Button
        variant="outline"
        size="icon"
        aria-label="Expand sidebar"
        title="Expand sidebar"
        className="fixed left-2 top-1.5 z-50 hidden h-8 w-8 bg-background shadow-sm md:inline-flex"
        onClick={() => ui.toggleSidebar()}
      >
        <PanelLeftOpen className="h-4 w-4" />
      </Button>
    );
  }

  return (
    <aside className={cn("flex h-full min-h-0 shrink-0 flex-col overflow-hidden border-r bg-sidebar text-sidebar-foreground", collapsed ? "w-11" : "w-full max-w-[260px]", variant === "desktop" && "hidden md:flex")}>
      <div className={cn("flex h-11 shrink-0 items-center border-b border-white/10", collapsed ? "justify-center" : "gap-2 px-3")}>
        {!collapsed && <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white font-bold text-sidebar">k</div>}
        {!collapsed && <span className="min-w-0 truncate text-sm font-semibold tracking-tight">komp_ac</span>}
        <Button variant="ghost" size="icon" aria-label={variant === "drawer" ? "Close navigation" : collapsed ? "Expand sidebar" : "Collapse sidebar"} title={variant === "drawer" ? "Close navigation" : collapsed ? "Expand sidebar" : "Collapse sidebar"} className={cn("h-7 w-7 shrink-0 text-sidebar-foreground hover:bg-white/10 hover:text-sidebar-foreground", !collapsed && "ml-auto")} onClick={variant === "drawer" ? onClose : () => ui.toggleSidebar()}>
          {variant === "drawer" ? <X className="h-4 w-4" /> : collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </Button>
      </div>

      <ScrollArea className="min-h-0 min-w-0 flex-1 overflow-x-hidden">
        <div className="min-w-0 space-y-2 overflow-x-hidden p-2">
          <nav className="space-y-0.5">
            {primary.map((i) => <NavRow key={i.to} item={i} collapsed={false} onNavigate={onClose} />)}
          </nav>

          <Separator className="my-1 bg-white/10" />

          <div>
            <Button variant="ghost" size="sm" onClick={toggleMoreOpen} className="h-7 w-full justify-start px-3 py-0 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/60 hover:bg-white/10 hover:text-sidebar-foreground">
              <Ellipsis className="h-3 w-3" /> Workspace {moreOpen ? <ChevronsUp className="ml-auto h-3 w-3" /> : <ChevronsDown className="ml-auto h-3 w-3" />}
            </Button>
            {moreOpen && (
              <nav className="mt-0.5 space-y-0.5">
                {visibleTools.map((i) => <NavRow key={i.to} item={i} collapsed={false} onNavigate={onClose} />)}
              </nav>
            )}
          </div>

          {visibleAccountant.length > 0 && (
            <>
              <Separator className="my-1 bg-white/10" />
              <div className="flex h-6 items-center px-3 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">Data & Reports</div>
              <nav className="space-y-0.5">
                {visibleAccountant.map((i) => <NavRow key={i.to} item={i} collapsed={false} onNavigate={onClose} />)}
              </nav>
            </>
          )}

          {visibleAdmin.length > 0 && (
            <>
              <Separator className="my-1 bg-white/10" />
              <div className="flex h-6 items-center px-3 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">Management</div>
              <nav className="space-y-0.5">
                {visibleAdmin.map((i) => <NavRow key={i.to} item={i} collapsed={false} onNavigate={onClose} />)}
              </nav>
            </>
          )}
        </div>
      </ScrollArea>

      <div className="shrink-0 border-t border-white/10 p-1.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" aria-label={collapsed ? `Account menu for ${auth.username}` : undefined} title={collapsed ? `Account menu for ${auth.username}` : undefined} className={cn("h-auto w-full gap-2 py-1.5 text-sidebar-foreground hover:bg-white/10 hover:text-sidebar-foreground", collapsed ? "justify-center px-0" : "justify-start px-2")}>
              <Avatar className="size-7"><AvatarFallback className="bg-white/15 text-xs text-sidebar-foreground">{initials(auth.username)}</AvatarFallback></Avatar>
              {!collapsed && <>
                <div className="min-w-0 text-left">
                  <div className="truncate text-sm font-medium leading-none">{auth.username}</div>
                  <div className="truncate text-xs opacity-60">{auth.role}</div>
                </div>
                <ChevronDown className="ml-auto h-4 w-4 opacity-60" />
              </>}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end" className="w-56">
            <DropdownMenuLabel>Signed in as {auth.username}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => {
              if (location.pathname !== "/settings" && confirmDiscardUnsavedChanges()) {
                nav("/settings");
                onClose?.();
              }
            }}><Settings className="mr-2 h-4 w-4" />Settings</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={async () => {
              if (!confirmDiscardUnsavedChanges()) return;
              await api.logout();
              auth.clear();
              ws.setSelectedProfile("");
              ws.setSelectedTable("", "");
              ws.setTables([]);
              nav("/login");
              onClose?.();
            }}>
              <LogOut className="mr-2 h-4 w-4" />Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  );
}
