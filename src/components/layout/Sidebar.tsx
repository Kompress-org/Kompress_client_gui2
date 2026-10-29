import { useSalesAvailability } from "@/features/sales/useSalesAvailability";
import { useCustomEshopAvailability } from "@/features/eshop/useCustomEshopAvailability";
import { NavLink, useLocation, useMatch, useNavigate } from "react-router-dom";
import { initials } from "@/lib/utils";
import { useAuth, useWorkspace } from "@/stores/app";
import { ActiveConnection } from "@/features/connection_management/ActiveConnection";
import { api } from "@/api/tauri";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Sidebar as SidebarRoot, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarRail, useSidebar,
} from "@/components/ui/sidebar";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  House, Table2, Database, FileInput, FileOutput, Files, History, Printer,
  ShieldCheck, SlidersHorizontal, TableProperties, Workflow, ListChecks, ArrowLeftRight, ChartNoAxesCombined, ServerCog, CircleAlert,
  Settings, LogOut, ChevronDown, ChevronsUpDown, LayoutDashboard, BookOpenCheck, Tags, Send, Archive,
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
  superadmin?: boolean;
  match?: string[];
  settingsTo?: string;
  needPerm?: (perms: { object: string; action: string }[]) => boolean;
};

const primary: NavItem[] = [
  { to: "/home", labelKey: "nav-home", icon: House },
  { to: "/tables", labelKey: "nav-tables", icon: Table2 },
  { to: "/record", labelKey: "nav-record", icon: Database, settingsTo: "/settings?tab=record" },
];

const tools: NavItem[] = [
  { to: "/documents", labelKey: "nav-documents", icon: Files },
  { to: "/errors", labelKey: "nav-errors", icon: CircleAlert },
  { to: "/history", labelKey: "nav-history", icon: History },
  { to: "/print", labelKey: "nav-print", icon: Printer },
];

const accountantTools: NavItem[] = [
  { to: "/eshop", labelKey: "eshop-title", icon: Tags },
  { to: "/sales", labelKey: "sales-title", icon: Tags },
  { to: "/einvoicing", labelKey: "einvoicing-title", icon: Send },
  { to: "/legal-archive", labelKey: "legal-archive-title", icon: Archive },
  { to: "/accounting", labelKey: "nav-accounting", icon: BookOpenCheck, needPerm: canOpenAccounting },
  { to: "/bank-reconciliation", labelKey: "bank-title", icon: ArrowLeftRight },
  { to: "/pricing", labelKey: "nav-pricing", icon: Tags },
  { to: "/inventory", labelKey: "inventory-title", icon: TableProperties },
  { to: "/import", labelKey: "nav-import", icon: FileInput, needPerm: (p) => canTransferAnything(p, "import") },
  { to: "/export", labelKey: "nav-export", icon: FileOutput, needPerm: (p) => canTransferAnything(p, "export") },
  { to: "/analytics", labelKey: "nav-analytics", icon: ChartNoAxesCombined },
];

const admin: NavItem[] = [
  { to: "/admin", labelKey: "nav-admin", icon: LayoutDashboard, needPerm: canOpenAdmin },
  { to: "/permissions", labelKey: "nav-permissions", icon: ShieldCheck, needPerm: canOpenPermissions },
  { to: "/table-settings", labelKey: "nav-design", icon: SlidersHorizontal, needPerm: (p) => canManage(p, STRUCT_TABLE) },
  { to: "/profile-settings", labelKey: "nav-profile-settings", icon: SlidersHorizontal, needPerm: (p) => canManage(p, STRUCT_PROFILE) },
  { to: "/posting-templates", labelKey: "posting-templates-admin-title", icon: BookOpenCheck, needPerm: (p) => canManage(p, STRUCT_PROFILE) },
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
    <SidebarMenuItem className="flex items-center gap-0.5">
      <SidebarMenuButton
        asChild
        isActive={isActive}
        tooltip={label}
        aria-disabled={disabled || undefined}
        className="min-w-0 flex-1"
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
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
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
        </Button>
      )}
    </SidebarMenuItem>
  );
}

function NavSection({ label, storageKey, items, onNavigate }: {
  label: string;
  storageKey: string;
  items: NavItem[];
  onNavigate: () => void;
}) {
  const [open, setOpen] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved === null || saved === "true";
    } catch {
      return true;
    }
  });

  if (items.length === 0) return null;

  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        try { localStorage.setItem(storageKey, String(next)); } catch {}
      }}
      className="group/collapsible shrink-0"
    >
      <SidebarGroup className="py-1">
        <SidebarGroupLabel asChild className="h-7">
          <CollapsibleTrigger>
            {label}
            <ChevronDown className="ml-auto transition-transform group-data-[state=open]/collapsible:rotate-180" />
          </CollapsibleTrigger>
        </SidebarGroupLabel>
        <CollapsibleContent>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {items.map((item) => <NavRow key={item.to} item={item} onNavigate={onNavigate} />)}
            </SidebarMenu>
          </SidebarGroupContent>
        </CollapsibleContent>
      </SidebarGroup>
    </Collapsible>
  );
}

export function Sidebar() {
  const auth = useAuth();
  const { setOpenMobile, isMobile } = useSidebar();
  const onClose = () => setOpenMobile(false);
  const ws = useWorkspace();
  const nav = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();

  const salesAvailable = useSalesAvailability();
  const customEshopAvailable = useCustomEshopAvailability();
  const visibleTools = useMemo(() => tools, []);
  const visibleAccountant = useMemo(
    () => accountantTools.filter((i) => (i.to !== "/sales" || salesAvailable)
      && (i.to !== "/eshop" || customEshopAvailable)
      && (!i.needPerm || i.needPerm(auth.permissions))),
    [auth.permissions, salesAvailable, customEshopAvailable],
  );
  const visibleAdmin = useMemo(
    () => admin.filter((i) => (!i.superadmin || auth.role === "superadmin") && (!i.needPerm || (i.to === "/permissions" && auth.role === "superadmin") || i.needPerm(auth.permissions))),
    [auth.permissions, auth.role],
  );

  return (
    <SidebarRoot variant="sidebar">
      <SidebarContent className="gap-1 overflow-x-hidden py-1">
        <SidebarGroup className="shrink-0 py-1">
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {primary.map((item) => <NavRow key={item.to} item={item} onNavigate={onClose} />)}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <NavSection label={t("nav-workspace")} storageKey="ui:sidebarMoreOpen" items={visibleTools} onNavigate={onClose} />
        <NavSection label={t("nav-data-reports")} storageKey="ui:sidebarDataOpen" items={visibleAccountant} onNavigate={onClose} />
        <NavSection label={t("nav-management")} storageKey="ui:sidebarManagementOpen" items={visibleAdmin} onNavigate={onClose} />
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                  aria-label={t("nav-account-menu", { username: auth.username })}
                >
                  <Avatar className="size-8 shrink-0 rounded-lg">
                    <AvatarFallback className="rounded-lg">{initials(auth.username)}</AvatarFallback>
                  </Avatar>
                  <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">{auth.username}</span>
                    <span className="truncate text-xs">{auth.role}</span>
                  </div>
                  <ChevronsUpDown className="ml-auto size-4" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side={isMobile ? "bottom" : "right"} align="end" sideOffset={4} className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg">
                <DropdownMenuLabel className="p-0 font-normal">
                  <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                    <Avatar className="size-8 shrink-0 rounded-lg">
                      <AvatarFallback className="rounded-lg">{initials(auth.username)}</AvatarFallback>
                    </Avatar>
                    <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
                      <span className="truncate font-medium">{auth.username}</span>
                      <span className="truncate text-xs">{auth.role}</span>
                    </div>
                  </div>
                </DropdownMenuLabel>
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
                <DropdownMenuItem
                  onClick={async () => {
                    if (location.pathname !== "/settings" || location.search !== "?tab=connection") {
                      if (!await confirmDiscardUnsavedChanges()) return;
                      nav("/settings?tab=connection");
                    }
                    onClose();
                  }}
                >
                  <ActiveConnection />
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
      <SidebarRail />
    </SidebarRoot>
  );
}
