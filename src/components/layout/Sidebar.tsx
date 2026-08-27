import { NavLink, useNavigate } from "react-router-dom";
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
  Ellipsis, ChevronsDown, ChevronsUp, PanelLeftClose, PanelLeftOpen, Settings, LogOut, ChevronDown, LayoutDashboard,
} from "lucide-react";
import { useState } from "react";

type NavItem = { to: string; label: string; icon: any; needTable?: boolean; admin?: boolean; match?: string[] };

const primary: NavItem[] = [
  { to: "/home", label: "Home", icon: House },
  { to: "/tables", label: "Tables", icon: Table2 },
  { to: "/record", label: "Record", icon: Database, needTable: true },
];

const tools: NavItem[] = [
  { to: "/search", label: "Search", icon: Search },
  { to: "/import", label: "Import CSV", icon: FileInput },
  { to: "/export", label: "Export CSV", icon: FileOutput },
  { to: "/documents", label: "Documents", icon: Files },
  { to: "/history", label: "History", icon: History },
  { to: "/print", label: "Print", icon: Printer },
];

const admin: NavItem[] = [
  { to: "/admin", label: "Admin", icon: LayoutDashboard, admin: true },
  { to: "/permissions", label: "Permissions", icon: ShieldCheck, admin: true },
  { to: "/design", label: "Design", icon: Palette, admin: true },
  { to: "/create-table", label: "Create table", icon: TableProperties, admin: true },
  { to: "/logic", label: "Table logic", icon: Workflow, admin: true },
  { to: "/validation", label: "Validations", icon: ListChecks, admin: true },
  { to: "/exchange-rates", label: "Exchange rates", icon: ArrowLeftRight, admin: true },
  { to: "/analytics", label: "Analytics", icon: ChartNoAxesCombined, admin: true },
];

function NavRow({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const ws = useWorkspace();
  const disabled = !!item.needTable && !ws.selectedTable;
  const Icon = item.icon;
  const link = (
    <NavLink
      to={item.to}
      onClick={(e) => disabled && e.preventDefault()}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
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
  if (!collapsed) return link;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>
  );
}

export function Sidebar() {
  const auth = useAuth();
  const ui = useUi();
  const ws = useWorkspace();
  const nav = useNavigate();
  const [moreOpen, setMoreOpenRaw] = useState(() => {
    try {
      const raw = localStorage.getItem("ui:sidebarMoreOpen");
      return raw === null ? true : raw === "true";
    } catch {
      return true;
    }
  });
  const collapsed = ui.sidebarCollapsed;
  const toggleMoreOpen = () => {
    setMoreOpenRaw((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("ui:sidebarMoreOpen", String(next));
      } catch {}
      return next;
    });
  };

  const isAdmin = auth.role === "admin" || auth.role === "superadmin";

  if (collapsed) {
    return (
      <Button
        variant="outline"
        size="icon"
        aria-label="Expand sidebar"
        title="Expand sidebar"
        className="fixed left-2 top-2 z-50 h-8 w-8 bg-background shadow-sm"
        onClick={() => ui.toggleSidebar()}
      >
        <PanelLeftOpen className="h-4 w-4" />
      </Button>
    );
  }

  return (
    <aside className={cn("flex shrink-0 flex-col border-r bg-[hsl(var(--sidebar))] text-sidebar-foreground w-[260px]")}>
      <div className="flex h-14 items-center gap-2 border-b border-white/10 px-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-white text-[hsl(var(--sidebar))] font-bold">k</div>
        <span className="text-sm font-semibold tracking-tight">komp_ac</span>
        <Button variant="ghost" size="icon" aria-label="Collapse sidebar" title="Collapse sidebar" className="ml-auto h-7 w-7 text-sidebar-foreground hover:bg-white/10 hover:text-sidebar-foreground" onClick={() => ui.toggleSidebar()}>
          <PanelLeftClose className="h-4 w-4" />
        </Button>
      </div>

      <ScrollArea className="flex-1">
        <div className="space-y-4 p-2">
          <nav className="space-y-1">
            {primary.map((i) => <NavRow key={i.to} item={i} collapsed={false} />)}
          </nav>

          <Separator className="bg-white/10" />

          <div>
            <button onClick={toggleMoreOpen} className="flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-sidebar-foreground/60 hover:text-sidebar-foreground">
              <Ellipsis className="h-3 w-3" /> More {moreOpen ? <ChevronsUp className="ml-auto h-3 w-3" /> : <ChevronsDown className="ml-auto h-3 w-3" />}
            </button>
            {moreOpen && (
              <nav className="mt-1 space-y-1">
                {tools.map((i) => <NavRow key={i.to} item={i} collapsed={false} />)}
              </nav>
            )}
          </div>

          {isAdmin && (
            <>
              <Separator className="bg-white/10" />
              <div className="px-3 py-1 text-xs font-semibold uppercase tracking-wider text-sidebar-foreground/60">Management</div>
              <nav className="space-y-1">
                {admin.map((i) => <NavRow key={i.to} item={i} collapsed={false} />)}
              </nav>
            </>
          )}
        </div>
      </ScrollArea>

      <div className="border-t border-white/10 p-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className={cn("flex w-full items-center gap-3 rounded-md px-2 py-2 hover:bg-white/10")}>
              <Avatar className="h-8 w-8"><AvatarFallback className="bg-white/15 text-sidebar-foreground text-xs">{initials(auth.username)}</AvatarFallback></Avatar>
              <>
                <div className="min-w-0 text-left">
                  <div className="truncate text-sm font-medium leading-none">{auth.username}</div>
                  <div className="truncate text-xs opacity-60">{auth.role}</div>
                </div>
                <ChevronDown className="ml-auto h-4 w-4 opacity-60" />
              </>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end" className="w-56">
            <DropdownMenuLabel>Signed in as {auth.username}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => nav("/settings")}><Settings className="mr-2 h-4 w-4" />Settings</DropdownMenuItem>
            <DropdownMenuItem onClick={() => nav("/change-password")}><ShieldCheck className="mr-2 h-4 w-4" />Change password</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={async () => { await api.logout(); auth.setAuthenticated(false); nav("/login"); }}>
              <LogOut className="mr-2 h-4 w-4" />Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  );
}
