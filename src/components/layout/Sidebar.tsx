import { translate as tr } from "@/i18n";
import { NavLink, useLocation, useMatch, useNavigate } from "react-router-dom";
import { initials } from "@/lib/utils";
import { useAuth, useWorkspace } from "@/stores/app";
import { api } from "@/api/tauri";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Sidebar as SidebarRoot, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuAction, SidebarMenuButton,
  SidebarMenuItem, SidebarSeparator, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  House, Table2, Database, Search, FileInput, FileOutput, Files, History, Printer,
  ShieldCheck, SlidersHorizontal, TableProperties, Workflow, ListChecks, ArrowLeftRight, ChartNoAxesCombined, ServerCog, CircleAlert,
  Settings, LogOut, ChevronDown, ChevronsUpDown, LayoutDashboard, BookOpenCheck,
} from "lucide-react";
import { useState, useMemo } from "react";
import {
  canManage,
  canOpenAdmin,
  canOpenPermissions,
  canOpenAccounting,
  canReadExchangeRates,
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
  { to: "/errors", labelKey: "nav-errors", icon: CircleAlert },
  { to: "/history", labelKey: "nav-history", icon: History },
  { to: "/print", labelKey: "nav-print", icon: Printer },
];

const accountantTools: NavItem[] = [
  { to: "/accounting", labelKey: "nav-accounting", icon: BookOpenCheck, needPerm: canOpenAccounting },
  { to: "/import", labelKey: "nav-import", icon: FileInput, needPerm: (p) => canTransferAnything(p, "import") },
  { to: "/export", labelKey: "nav-export", icon: FileOutput, needPerm: (p) => canTransferAnything(p, "export") },
  { to: "/analytics", labelKey: "nav-analytics", icon: ChartNoAxesCombined },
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
  { to: "/server", labelKey: "nav-server", icon: ServerCog },
];

function NavRow({ item, onNavigate }: { item: NavItem; onNavigate: () => void }) {
  const ws = useWorkspace();
  const nav = useNavigate();
  const location = useLocation();
  const isActive = !!useMatch({ path: item.to, end: false });
  const disabled = !!item.needTable && !ws.selectedTable;
  const Icon = item.icon;
  const { t } = useTranslation();
  const label = t(item.labelKey);
  const settingsTo = item.settingsTo;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={isActive}
        tooltip={label}
        aria-disabled={disabled || undefined}
        className="h-8 gap-2.5 rounded-md px-2"
      >
        <NavLink
          to={item.to}
          tabIndex={disabled ? -1 : undefined}
          onClick={async (event) => {
            event.preventDefault();
            if (disabled) return;
            if ((item.to !== "/record" || location.pathname !== "/record") && !await confirmDiscardUnsavedChanges()) return;
            nav(item.to);
            onNavigate();
          }}
        >
          <Icon />
          <span>{label}</span>
        </NavLink>
      </SidebarMenuButton>
      {settingsTo && (
        <SidebarMenuAction
          disabled={disabled}
          aria-label={t("nav-item-settings", { item: label })}
          title={t("nav-item-settings", { item: label })}
          onClick={async () => {
            if (await confirmDiscardUnsavedChanges()) {
              nav(settingsTo);
              onNavigate();
            }
          }}
        >
          <Settings />
        </SidebarMenuAction>
      )}
    </SidebarMenuItem>
  );
}

export function Sidebar() {
  const auth = useAuth();
  const { setOpenMobile } = useSidebar();
  const onClose = () => setOpenMobile(false);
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
  const setMoreOpen = (next: boolean) => {
    setMoreOpenRaw(next);
    try {
      localStorage.setItem("ui:sidebarMoreOpen", String(next));
    } catch {}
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

  return (
    <SidebarRoot variant="sidebar">
      <SidebarHeader className="h-14 shrink-0 justify-center px-3 py-0">
        <div className="flex min-w-0 items-center gap-2.5">
          <div aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-md bg-sidebar-primary text-xs font-semibold text-sidebar-primary-foreground">
            {tr("gui-k-2")}
          </div>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight">{tr("gui-komp-ac")}</span>
          <SidebarTrigger className="text-sidebar-foreground/60 hover:text-sidebar-foreground" />
        </div>
      </SidebarHeader>
      <SidebarSeparator />
      <SidebarContent className="min-w-0 gap-0 overflow-x-hidden overscroll-contain px-1 py-1 [scrollbar-width:thin]">
        <SidebarGroup className="shrink-0 py-1.5">
          <SidebarGroupContent>
            <SidebarMenu>
              {primary.map((item) => <NavRow key={item.to} item={item} onNavigate={onClose} />)}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarSeparator />
        <Collapsible open={moreOpen} onOpenChange={setMoreOpen} className="group/collapsible shrink-0">
          <SidebarGroup className="shrink-0 py-1.5">
            <SidebarGroupLabel asChild className="h-7 px-2">
              <CollapsibleTrigger className="hover:text-sidebar-foreground">
                {t("nav-workspace")}
                <ChevronDown className="ml-auto transition-transform group-data-[state=open]/collapsible:rotate-180" />
              </CollapsibleTrigger>
            </SidebarGroupLabel>
            <CollapsibleContent>
              <SidebarGroupContent>
                <SidebarMenu>
                  {visibleTools.map((item) => <NavRow key={item.to} item={item} onNavigate={onClose} />)}
                </SidebarMenu>
              </SidebarGroupContent>
            </CollapsibleContent>
          </SidebarGroup>
        </Collapsible>
        {visibleAccountant.length > 0 && (
          <SidebarGroup className="shrink-0 py-1.5">
            <SidebarGroupLabel className="h-7 px-2">{t("nav-data-reports")}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {visibleAccountant.map((item) => <NavRow key={item.to} item={item} onNavigate={onClose} />)}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
        {visibleAdmin.length > 0 && (
          <SidebarGroup className="shrink-0 py-1.5">
            <SidebarGroupLabel className="h-7 px-2">{t("nav-management")}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {visibleAdmin.map((item) => <NavRow key={item.to} item={item} onNavigate={onClose} />)}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>
      <SidebarFooter className="min-w-0 shrink-0 border-t border-sidebar-border p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  className="gap-2.5 rounded-md data-[state=open]:bg-sidebar-accent"
                  aria-label={t("nav-account-menu", { username: auth.username })}
                >
                  <Avatar className="size-8 shrink-0 rounded-md">
                    <AvatarFallback className="rounded-md bg-sidebar-accent text-xs font-medium text-sidebar-accent-foreground">{initials(auth.username)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1 text-left leading-tight">
                    <div className="truncate text-sm font-medium">{auth.username}</div>
                    <div className="truncate text-xs text-sidebar-foreground/60">{auth.role}</div>
                  </div>
                  <ChevronsUpDown className="ml-auto text-sidebar-foreground/60" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="end" sideOffset={8} className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg">
                <DropdownMenuLabel>{t("nav-signed-in-as", { username: auth.username })}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={async () => {
                    if (location.pathname !== "/settings" && await confirmDiscardUnsavedChanges()) {
                      nav("/settings");
                      onClose();
                    }
                  }}
                >
                  <Settings />
                  {t("nav-settings")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={async () => {
                    if (!await confirmDiscardUnsavedChanges()) return;
                    await api.logout();
                    auth.clear();
                    ws.clearRecordBuffers();
                    ws.setSelectedProfile("");
                    ws.setSelectedTable("", "");
                    ws.setTables([]);
                    nav("/login");
                    onClose();
                  }}
                >
                  <LogOut />
                  {t("nav-sign-out")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </SidebarRoot>
  );
}
