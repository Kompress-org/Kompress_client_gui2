import { registerActions, useKeymapModes } from "@/shared/keybindings/keybindings";
import { translate as tr } from "@/i18n";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/store";
import { useWorkspace } from "@/workspace/store";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/shared/ui/command";
import { Button } from "@/shared/ui/button";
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
  Sparkles,
} from "lucide-react";
import {
  canManage,
  canOpenPermissions,
  canOpenAccounting,
  canReadExchangeRates,
  canListInternalErrors,
  canTransferAnything,
  STRUCT_SCRIPT,
  STRUCT_TABLE,
  STRUCT_PROFILE,
  STRUCT_VALIDATION,
} from "@/auth/authz";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { commandLineLabel, typedCommandValue, useCommandLine } from "@/shared/keybindings/commandLine";
import { useAiHelper } from "@/ai_helper/store";

type Entry = { label: string; to: string; icon: any; needPerm?: (p: { object: string; action: string }[]) => boolean };

type CommandPaletteProps = {
  shortcutDisabled?: boolean;
};

export function CommandPalette({ shortcutDisabled = false }: CommandPaletteProps) {
  const [open, setOpen] = useState(false);
  const commandLine = useCommandLine(open);
  const triggerSlotRef = useRef<HTMLDivElement>(null);
  const triggerMeasureRef = useRef<HTMLButtonElement>(null);
  const [compactTrigger, setCompactTrigger] = useState(false);

  useLayoutEffect(() => {
    const slot = triggerSlotRef.current;
    const measureButton = triggerMeasureRef.current;
    if (!slot || !measureButton) return;
    const actions = slot.parentElement;
    const topbar = slot.closest<HTMLElement>('[data-slot="topbar"]');
    if (!actions || !topbar) return;
    // Wrappers with `display: contents` take no room of their own; their children are laid out in their place.
    const laidOut = (parent: Element): Element[] => Array.from(parent.children)
      .flatMap((child) => getComputedStyle(child).display === "contents" ? laidOut(child) : [child]);
    const measure = () => {
      const required = Math.ceil(measureButton.getBoundingClientRect().width);
      const barStyle = getComputedStyle(topbar);
      const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
      // On phones the selectors wrap onto a full-width row of their own and do not share the trigger's row.
      const row = laidOut(topbar).filter((child) => getComputedStyle(child).flexBasis !== "100%");
      let available = topbar.clientWidth - parseFloat(barStyle.paddingLeft) - parseFloat(barStyle.paddingRight)
        - parseFloat(barStyle.columnGap) * (row.length - 1);
      for (const child of row) {
        if (child === slot) continue;
        if (child === actions) {
          const items = laidOut(actions);
          available -= parseFloat(getComputedStyle(actions).columnGap) * (items.length - 1);
          for (const item of items) {
            if (item !== slot) available -= item.getBoundingClientRect().width;
          }
          continue;
        }
        available -= child.getAttribute("data-slot") === "topbar-breadcrumbs"
          ? Math.min(8 * rootSize, topbar.clientWidth * 0.2)
          : child.getBoundingClientRect().width;
      }
      setCompactTrigger(available < required);
    };
    const observer = new ResizeObserver(measure);
    const attach = () => {
      observer.disconnect();
      observer.observe(topbar);
      observer.observe(measureButton);
      for (const child of laidOut(actions)) {
        if (child !== slot) observer.observe(child);
      }
      measure();
    };
    const phoneQuery = window.matchMedia("(max-width: 39.99rem)");
    phoneQuery.addEventListener("change", attach);
    attach();
    return () => {
      phoneQuery.removeEventListener("change", attach);
      observer.disconnect();
    };
  }, []);
  useKeymapModes(["palette", "command"], open, { text: true });
  const location = useLocation();
  const nav = useNavigate();
  const permissions = useAuth((state) => state.permissions);
  const activeBuffer = useWorkspace((state) => state.activeRecordBufferKey);
  const role = useAuth((state) => state.role);

  useEffect(() => {
    if (shortcutDisabled) setOpen(false);
  }, [shortcutDisabled]);

  useEffect(() => {
    if (shortcutDisabled) return;
    const openPalette = () => setOpen(true);
    return registerActions(location.pathname !== "/record" || !activeBuffer ? { enter_command_mode: openPalette } : {});
  }, [shortcutDisabled, location.pathname, activeBuffer]);

  const core: Entry[] = [
    { label: tr("msg-home"), to: "/home", icon: House },
    { label: tr("msg-tables-3"), to: "/tables", icon: Table2 },
    { label: tr("msg-record-2"), to: "/record", icon: Database },
    { label: tr("msg-search"), to: "/record?search=1", icon: Search },
    { label: tr("msg-documents"), to: "/documents", icon: Files },
    { label: tr("msg-history"), to: "/history", icon: History },
    { label: tr("msg-print"), to: "/print", icon: Printer },
    { label: tr("msg-settings"), to: "/settings", icon: Settings },
  ];

  const data: Entry[] = [
    { label: tr("nav-accounting"), to: "/accounting", icon: BookOpenCheck, needPerm: canOpenAccounting },
    { label: tr("msg-import-csv"), to: "/import", icon: FileInput, needPerm: (p) => canTransferAnything(p, "import") },
    { label: tr("msg-export-csv"), to: "/export", icon: FileOutput, needPerm: (p) => canTransferAnything(p, "export") },
    { label: tr("msg-analytics"), to: "/analytics", icon: ChartNoAxesCombined },
  ];

  const manage: Entry[] = [
    { label: tr("msg-admin"), to: "/admin", icon: LayoutDashboard },
    { label: tr("msg-permissions"), to: "/permissions", icon: ShieldCheck, needPerm: (p) => role === "superadmin" || canOpenPermissions(p) },
    { label: tr("msg-design"), to: "/table-settings", icon: SlidersHorizontal, needPerm: (p) => canManage(p, STRUCT_TABLE) },
    { label: tr("nav-profile-settings"), to: "/profile-settings", icon: SlidersHorizontal, needPerm: (p) => canManage(p, STRUCT_PROFILE) },
    { label: tr("msg-create-table"), to: "/create-table", icon: TableProperties, needPerm: (p) => canManage(p, STRUCT_TABLE) },
    { label: tr("msg-table-logic"), to: "/logic", icon: Workflow, needPerm: (p) => canManage(p, STRUCT_SCRIPT) },
    { label: tr("msg-validations"), to: "/validation", icon: ListChecks, needPerm: (p) => canManage(p, STRUCT_VALIDATION) },
    { label: tr("msg-exchange-rates"), to: "/exchange-rates", icon: ArrowLeftRight, needPerm: canReadExchangeRates },
    { label: tr("nav-keybindings"), to: "/diagnostics/keybindings", icon: CircleAlert },
    { label: tr("nav-errors"), to: "/errors", icon: CircleAlert, needPerm: () => canListInternalErrors(role) },
    { label: tr("nav-server"), to: "/server", icon: ServerCog },
  ];

  const filtered = (list: Entry[]) => list.filter((e) => !e.needPerm || e.needPerm(permissions));

  const dataVisible = useMemo(() => filtered(data), [permissions]);
  const manageVisible = useMemo(() => filtered(manage), [permissions, role]);

  const go = async (to: string) => {
    const stayingOnRecords = location.pathname === "/record" && (to === "/record" || to === "/record?search=1");
    if (!stayingOnRecords && !await confirmDiscardUnsavedChanges()) return;
    setOpen(false);
    nav(to);
  };

  return (
    <>
      <div ref={triggerSlotRef} className="relative flex shrink-0">
        <Button
          ref={triggerMeasureRef}
          variant="outline"
          size="sm"
          tabIndex={-1}
          aria-hidden="true"
          className="invisible pointer-events-none absolute w-max font-normal"
        >
          <Search />
          <span>{tr("gui-search-commands")}</span>
        </Button>
        <Button
          variant="outline"
          size={compactTrigger ? "icon-sm" : "sm"}
          onClick={() => setOpen(true)}
          className="font-normal text-muted-foreground"
          aria-label={tr("gui-open-command-palette")}
        >
          <Search />
          {!compactTrigger && <>
            <span>{tr("gui-search-commands")}</span>
          </>}
        </Button>
      </div>
      <CommandDialog open={open} onOpenChange={setOpen} showCloseButton={false}
        commandProps={{ value: commandLine.selection, onValueChange: commandLine.setSelection }}>
        <CommandInput placeholder={tr("gui-go-to-tables-import-admin")} value={commandLine.input} onValueChange={commandLine.changeInput} />
        {commandLine.message && <div className="px-3 py-2 text-sm text-muted-foreground" role="status">{commandLine.message}</div>}
        <CommandList>
          {commandLine.action ? (
            <CommandGroup forceMount value="typed-command">
              <CommandItem forceMount value={typedCommandValue} onSelect={() => {
                switch (commandLine.action?.kind) {
                  case "print": void go("/print"); break;
                  case "keybindings": void go("/diagnostics/keybindings"); break;
                  default: commandLine.setMessage(tr("msg-command-not-available-here"));
                }
              }}>
                <span>{commandLineLabel(commandLine.action)}</span>
                <span className="text-muted-foreground">{commandLine.input}</span>
              </CommandItem>
            </CommandGroup>
          ) : <CommandEmpty>{tr("gui-no-results-try-tables-or-settings")}</CommandEmpty>}
          <CommandGroup heading={tr("ui-go")}>
            {core.map((e) => (
              <CommandItem key={e.to} onSelect={() => go(e.to)}>
                <e.icon  />
                {e.label}
              </CommandItem>
            ))}
          </CommandGroup>
          {dataVisible.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading={tr("nav-data-reports")}>
                {dataVisible.map((e) => (
                  <CommandItem key={e.to} onSelect={() => go(e.to)}>
                    <e.icon  />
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
                    <e.icon  />
                    {e.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}
          <CommandSeparator />
          <CommandGroup heading={tr("settings-tab-account")}>
            <CommandItem onSelect={() => go("/settings")}>
              <Settings />
              {" "}
              {tr("nav-settings")}
            </CommandItem>
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading={tr("ai-helper-title")}>
            <CommandItem onSelect={() => {
              setOpen(false);
              useAiHelper.getState().setOpen(true);
            }}>
              <Sparkles />
              {tr("ai-helper-open")}
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
