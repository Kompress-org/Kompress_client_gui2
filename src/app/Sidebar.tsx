import { useCustomEshopAvailability } from "@/modules/eshop/useCustomEshopAvailability";
import { NavLink, useLocation, useMatch, useNavigate } from "react-router-dom";
import { initials } from "@/shared/utils/utils";
import { useAuth } from "@/auth/store";
import { useWorkspace } from "@/workspace/store";
import { ActiveConnection } from "@/connection_management/ActiveConnection";
import { appApi, type NavFacts } from "@/app/api";
import { authApi } from "@/auth/api";
import type { Availability } from "@/shared/api/transport";
import { useEnabledModules, useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { allModuleNavItems, type NavItem } from "@/app/moduleNav";
import { HiddenChip, type HiddenEntry } from "@/shared/layout/HiddenChip";
import { moduleScope } from "@/modules/shared/modules";
import { Button } from "@/shared/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { ProfileSelector } from "@/workspace/ProfileSelector";
import {
  Sidebar as SidebarRoot, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarRail, useSidebar,
} from "@/shared/ui/sidebar";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import {
  House, Table2, Database, FileInput, FileOutput, Files, History, Printer,
  ShieldCheck, SlidersHorizontal, TableProperties, Workflow, ListChecks, ChartNoAxesCombined, ServerCog, CircleAlert,
  Settings, LogOut, ChevronDown, ChevronsUpDown, LayoutDashboard,
} from "lucide-react";
import { useEffect, useState, useMemo } from "react";
import {
  canManage,
  canOpenPermissions,
  canTransferAnything,
  STRUCT_SCRIPT,
  STRUCT_TABLE,
  STRUCT_PROFILE,
  STRUCT_VALIDATION,
} from "@/auth/authz";
import { confirmDiscardUnsavedChanges, confirmDiscardWorkspaceChanges } from "@/shared/utils/unsaved";
import { useTranslation } from "@/i18n";

const primary: NavItem[] = [
  { to: "/home", labelKey: "nav-home", icon: House },
  { to: "/tables", labelKey: "nav-tables", icon: Table2 },
  {
    to: "/record", labelKey: "nav-record", icon: Database,
    settingsTo: ({ table, profile }) => table && profile ? `/table-settings/data-entry?${new URLSearchParams({ profile, table })}` : null,
  },
];

const tools: NavItem[] = [
  { to: "/documents", labelKey: "nav-documents", icon: Files },
  { to: "/history", labelKey: "nav-history", icon: History },
  { to: "/print", labelKey: "nav-print", icon: Printer },
];

const accountantTools: NavItem[] = [
  { to: "/import", labelKey: "nav-import", icon: FileInput, needPerm: (p) => canTransferAnything(p, "import") },
  { to: "/export", labelKey: "nav-export", icon: FileOutput, needPerm: (p) => canTransferAnything(p, "export") },
  { to: "/analytics", labelKey: "nav-analytics", icon: ChartNoAxesCombined },
];

const diagnostics: NavItem[] = [
  { to: "/diagnostics/keybindings", labelKey: "nav-keybindings", icon: CircleAlert },
];

const admin: NavItem[] = [
  { to: "/admin", labelKey: "nav-admin", icon: LayoutDashboard },
  { to: "/permissions", labelKey: "nav-permissions", icon: ShieldCheck, needPerm: canOpenPermissions },
  { to: "/table-settings", labelKey: "nav-design", icon: SlidersHorizontal, needPerm: (p) => canManage(p, STRUCT_TABLE) },
  { to: "/profile-settings", labelKey: "nav-profile-settings", icon: SlidersHorizontal, needPerm: (p) => canManage(p, STRUCT_PROFILE) },
  { to: "/create-table", labelKey: "nav-create-table", icon: TableProperties, needPerm: (p) => canManage(p, STRUCT_TABLE) },
  { to: "/logic", labelKey: "nav-table-logic", icon: Workflow, needPerm: (p) => canManage(p, STRUCT_SCRIPT) },
  { to: "/validation", labelKey: "nav-validations", icon: ListChecks, needPerm: (p) => canManage(p, STRUCT_VALIDATION) },
  { to: "/errors", labelKey: "nav-errors", icon: CircleAlert },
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
  const settingsTo = item.settingsTo?.({ table: ws.selectedTable, profile: ws.selectedProfileForTable });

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
      {item.settingsTo && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          disabled={disabled || !settingsTo}
          aria-label={t("nav-item-settings", { item: label })}
          title={t("nav-item-settings", { item: label })}
          onClick={async () => {
            if (settingsTo && await confirmDiscardUnsavedChanges()) {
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

function NavSection({ label, storageKey, items, hidden = [], onNavigate }: {
  label: string;
  storageKey: string;
  items: NavItem[];
  hidden?: HiddenEntry[];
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

  if (items.length === 0 && !hidden.some((entry) => entry.availability.state !== "ready")) return null;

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
            <HiddenChip entries={hidden} />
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

  const customEshopAvailable = useCustomEshopAvailability();
  const enabledModules = useEnabledModules(ws.selectedProfile);
  const visibleTools = useMemo(() => tools, []);
  // Only profile managers learn which modules the server offers; others see no module they cannot be offered.
  const offeredModules = useModuleConfiguration(moduleScope(ws.selectedProfile)).configuration?.available_modules;
  const canManageProfile = canManage(auth.permissions, STRUCT_PROFILE);
  const candidates = useMemo(() => {
    const permitted = (item: NavItem) => !item.needPerm || (item.to === "/permissions" && auth.role === "superadmin") || item.needPerm(auth.permissions);
    const entry = (section: "data" | "management", item: NavItem, moduleEnabled: boolean | null) => ({ section, item, facts: { permitted: permitted(item), moduleEnabled } satisfies NavFacts });
    const modules = (section: "data" | "management") => allModuleNavItems(section)
      .filter((item) => enabledModules.includes(item.module) || !!offeredModules?.includes(item.module))
      .map((item) => entry(section, item, enabledModules.includes(item.module)));
    return [
      ...modules("data"),
      ...accountantTools.map((item) => entry("data", item, null)),
      ...admin.filter((item) => !item.superadmin || auth.role === "superadmin").map((item) => entry("management", item, null)),
      ...modules("management"),
    ].filter((candidate) => candidate.item.to !== "/eshop" || customEshopAvailable);
  }, [auth.permissions, auth.role, customEshopAvailable, enabledModules, offeredModules]);
  // Keyed by route, so entries keep their place while a changed fact is being decided.
  const [availability, setAvailability] = useState<ReadonlyMap<string, Availability>>(new Map());
  useEffect(() => {
    let cancelled = false;
    void appApi.navAvailability(candidates.map((candidate) => candidate.facts), canManageProfile)
      .then((result) => { if (!cancelled) setAvailability(new Map(candidates.map((candidate, index) => [candidate.item.to, result[index]]))); });
    return () => { cancelled = true; };
  }, [candidates, canManageProfile]);
  const navSection = (section: "data" | "management") => {
    const rows = candidates.flatMap((candidate) => {
      const decided = availability.get(candidate.item.to);
      return candidate.section === section && decided ? [{ ...candidate, availability: decided }] : [];
    });
    return {
      items: rows.filter((row) => row.availability.state === "ready").map((row) => row.item),
      hidden: rows.map((row) => ({ label: t(row.item.labelKey), availability: row.availability })),
    };
  };
  const dataSection = navSection("data");
  const managementSection = navSection("management");

  return (
    <SidebarRoot variant="sidebar">
      {/* Narrow phones leave the profile out of the top bar on the record page, so it is always here. */}
      <SidebarHeader className="gap-1 border-b sm:hidden">
        <SidebarGroupLabel className="h-6">{t("analytics-profile")}</SidebarGroupLabel>
        <div className="flex min-w-0 items-center px-2">
          <ProfileSelector />
        </div>
      </SidebarHeader>
      <SidebarContent className="gap-1 overflow-x-hidden py-1">
        <SidebarGroup className="shrink-0 py-1">
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {primary.map((item) => <NavRow key={item.to} item={item} onNavigate={onClose} />)}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <NavSection label={t("nav-workspace")} storageKey="ui:sidebarMoreOpen" items={visibleTools} onNavigate={onClose} />
        <NavSection label={t("nav-data-reports")} storageKey="ui:sidebarDataOpen" items={dataSection.items} hidden={dataSection.hidden} onNavigate={onClose} />
        <NavSection label={t("nav-diagnostics")} storageKey="ui:sidebarDiagnosticsOpen" items={diagnostics} onNavigate={onClose} />
        <NavSection label={t("nav-management")} storageKey="ui:sidebarManagementOpen" items={managementSection.items} hidden={managementSection.hidden} onNavigate={onClose} />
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
                    if (!await confirmDiscardWorkspaceChanges()) return;
                    await authApi.logout();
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
