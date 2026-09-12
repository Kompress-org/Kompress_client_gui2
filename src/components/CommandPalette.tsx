import { translate as tr } from "@/i18n";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth, useWorkspace } from "@/stores/app";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import {
  House,
  Table2,
  Database,
  Search,
  Files,
  History,
  Printer,
  FileInput,
  FileOutput,
  ChartNoAxesCombined,
  ShieldCheck,
  LayoutDashboard,
  SlidersHorizontal,
  TableProperties,
  Workflow,
  ListChecks,
  ArrowLeftRight,
  ServerCog,
  CircleAlert,
  Settings,
  BookOpenCheck,
} from "lucide-react";
import {
  canManage,
  canOpenAdmin,
  canOpenPermissions,
  canOpenAccounting,
  canReadExchangeRates,
  canListInternalErrors,
  canTransferAnything,
  STRUCT_SCRIPT,
  STRUCT_TABLE,
  STRUCT_PROFILE,
  STRUCT_VALIDATION,
} from "@/lib/authz";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";

type Entry = { label: string; to: string; icon: any; needPerm?: (p: { object: string; action: string }[]) => boolean };

type CommandPaletteProps = {
  shortcutDisabled?: boolean;
};

export function CommandPalette({ shortcutDisabled = false }: CommandPaletteProps) {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const nav = useNavigate();
  const permissions = useAuth((state) => state.permissions);
  const role = useAuth((state) => state.role);
  const selectedTable = useWorkspace((state) => state.selectedTable);

  useEffect(() => {
    if (shortcutDisabled) setOpen(false);
  }, [shortcutDisabled]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (!shortcutDisabled && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [shortcutDisabled]);

  const core: Entry[] = [
    { label: tr("msg-home"), to: "/home", icon: House },
    { label: tr("msg-tables-3"), to: "/tables", icon: Table2 },
    { label: tr("msg-record-2"), to: "/record", icon: Database },
    { label: tr("msg-search"), to: "/search", icon: Search },
    { label: tr("msg-documents"), to: "/documents", icon: Files },
    { label: tr("msg-history"), to: "/history", icon: History },
    { label: tr("msg-print"), to: "/print", icon: Printer },
    { label: tr("msg-settings"), to: "/settings", icon: Settings },
  ];

  const data: Entry[] = [
    { label: tr("nav-accounting"), to: "/accounting", icon: BookOpenCheck, needPerm: canOpenAccounting },
    { label: tr("msg-import-csv"), to: "/import", icon: FileInput, needPerm: (p) => canTransferAnything(p, "import") },
    { label: tr("msg-export-csv"), to: "/export", icon: FileOutput, needPerm: (p) => canTransferAnything(p, "export") },
    { label: tr("msg-analytics"), to: "/analytics", icon: ChartNoAxesCombined, needPerm: (p) => p.some((x) => x.object.startsWith("data:") && x.action === "read") },
  ];

  const manage: Entry[] = [
    { label: tr("msg-admin"), to: "/admin", icon: LayoutDashboard, needPerm: canOpenAdmin },
    { label: tr("msg-permissions"), to: "/permissions", icon: ShieldCheck, needPerm: canOpenPermissions },
    { label: tr("msg-design"), to: "/table-settings", icon: SlidersHorizontal, needPerm: (p) => canManage(p, STRUCT_TABLE) },
    { label: tr("nav-profile-settings"), to: "/profile-settings", icon: SlidersHorizontal, needPerm: (p) => canManage(p, STRUCT_PROFILE) },
    { label: tr("msg-create-table"), to: "/create-table", icon: TableProperties, needPerm: (p) => canManage(p, STRUCT_TABLE) },
    { label: tr("msg-table-logic"), to: "/logic", icon: Workflow, needPerm: (p) => canManage(p, STRUCT_SCRIPT) },
    { label: tr("msg-validations"), to: "/validation", icon: ListChecks, needPerm: (p) => canManage(p, STRUCT_VALIDATION) },
    { label: tr("msg-exchange-rates"), to: "/exchange-rates", icon: ArrowLeftRight, needPerm: canReadExchangeRates },
    { label: tr("nav-errors"), to: "/errors", icon: CircleAlert, needPerm: () => canListInternalErrors(role) },
    { label: tr("nav-server"), to: "/server", icon: ServerCog },
  ];

  const filtered = (list: Entry[]) => list.filter((e) => !e.needPerm || e.needPerm(permissions));

  const dataVisible = useMemo(() => filtered(data), [permissions]);
  const manageVisible = useMemo(() => filtered(manage), [permissions, role]);

  const go = (to: string) => {
    if ((to !== "/record" || location.pathname !== "/record") && !confirmDiscardUnsavedChanges()) return;
    setOpen(false);
    nav(to);
  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="h-8 min-w-0 max-w-full shrink justify-center bg-muted/30 px-2 text-xs text-muted-foreground md:w-72 md:justify-start md:px-3"
        aria-label={tr("gui-open-command-palette")}
      >
        <Search className="h-3.5 w-3.5" />
        <span className="hidden md:inline">{tr("gui-search-commands")}</span>
        <kbd className="ml-auto hidden rounded border bg-background px-1.5 py-0.5 font-mono text-[10px] lg:inline">
          {tr("gui-k")}
        </kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} showCloseButton={false}>
        <CommandInput placeholder={tr("gui-go-to-tables-import-admin")} />
        <CommandList>
          <CommandEmpty>{tr("gui-no-results-try-tables-or-settings")}</CommandEmpty>
          <CommandGroup heading={tr("ui-go")}>
            {core.map((e) => (
              <CommandItem key={e.to} onSelect={() => go(e.to)}>
                <e.icon className="mr-2 h-4 w-4" />
                {e.label}
                {e.to === "/record" && !selectedTable && (
                  <span className="ml-auto text-xs text-muted-foreground">{tr("gui-needs-table")}</span>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
          {dataVisible.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading={tr("nav-data-reports")}>
                {dataVisible.map((e) => (
                  <CommandItem key={e.to} onSelect={() => go(e.to)}>
                    <e.icon className="mr-2 h-4 w-4" />
                    {e.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}
          {manageVisible.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading={tr("nav-management")}>
                {manageVisible.map((e) => (
                  <CommandItem key={e.to} onSelect={() => go(e.to)}>
                    <e.icon className="mr-2 h-4 w-4" />
                    {e.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}
          <CommandSeparator />
          <CommandGroup heading={tr("settings-tab-account")}>
            <CommandItem onSelect={() => go("/settings")}>
              <Settings className="mr-2 h-4 w-4" />
              {" "}
              {tr("nav-settings")}
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
