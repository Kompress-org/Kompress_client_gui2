import { keysFor } from "@/shared/keybindings/keybindings";
import { useKeybindingSettings } from "@/shared/keybindings/keybindingSettings";
import { commandLineLabel, typedCommandValue, useCommandLine, type CommandLineAction } from "@/shared/keybindings/commandLine";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ChevronsLeft, ChevronsRight, FileText, MoreHorizontal, Pencil, Plus, Search, Table2, Trash2 } from "lucide-react";

import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/shared/ui/command";
import { Input } from "@/shared/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import { createSlot, memoEvents } from "@/shared/utils/memoParts";
import { usePageMark } from "@/shared/utils/pageMarks";

export type RecordCommandGroup = "record" | "navigate" | "view" | "tabs" | "danger";

export type RecordCommand = {
  id: string;
  label: string;
  keys?: string;
  icon?: ReactNode;
  inBar?: boolean;
  primary?: boolean;
  blocked?: string;
  /** Where the phone command sheet lists it; ungrouped commands go with the record ones. */
  group?: RecordCommandGroup;
  run: () => void;
};

export type RecordBarMode = "read" | "edit" | "unsaved" | "confirm";
export type RecordStatusTone = "plain" | "good" | "warning" | "error";

export type RecordBarConfirm = {
  text: string;
  yesLabel: string;
  keepLabel: string;
  onYes: () => void;
  onKeep: () => void;
};

/** Phones only: state for the click-only bottom bar (no clipped horizontal command scroll). */
export type RecordPhoneNav = {
  kind: "form-read" | "form-edit" | "form-unsaved" | "filter" | "grid";
  editing: boolean;
  dirty?: boolean;
  /** Short place shown on the pill, e.g. `12/340`. */
  position?: string;
  /** The full place, e.g. `3/12 matches`. */
  positionLabel?: string;
  /** What the jump box takes: a record ID, or a match number while filtered. */
  jumpLabel?: string;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  viewingSavedVersion?: boolean;
};

const commandGroups: RecordCommandGroup[] = ["record", "navigate", "view", "tabs", "danger"];

function groupLabel(group: RecordCommandGroup): string {
  switch (group) {
    case "record": return tr("record-command-group-record");
    case "navigate": return tr("record-command-group-navigate");
    case "view": return tr("record-command-group-view");
    case "tabs": return tr("record-command-group-tabs");
    case "danger": return tr("record-command-group-danger");
  }
}

// Blocked commands stay tappable so a tap can say why they are blocked.
function blockedProps(command: RecordCommand | undefined) {
  return { "aria-disabled": !!command?.blocked || undefined, "data-blocked": command?.blocked ? "" : undefined, title: command?.blocked };
}

/** What the desktop bar shows about the active field, and its record navigation. */
export const RecordBarDetails = createSlot();
export const RecordBarNavigation = createSlot();

export const RecordCommandBar = memoEvents(function RecordCommandBar({ busy = false, isPhone = false, compactDesktop = false, phoneNav, mode, badge, status, tone, noticeCount, confirm, commands, commandsOpen, onCommandsOpenChange, onNotices, onRun, onRunCommandLine }: {
  busy?: boolean;
  isPhone?: boolean;
  compactDesktop?: boolean;
  phoneNav?: RecordPhoneNav;
  mode: RecordBarMode;
  badge: string;
  status: string;
  tone: RecordStatusTone;
  noticeCount: number;
  confirm: RecordBarConfirm | null;
  commands: RecordCommand[];
  commandsOpen: boolean;
  onCommandsOpenChange: (open: boolean) => void;
  onNotices: () => void;
  onRun: (id: string) => void;
  onRunCommandLine: (action: CommandLineAction) => void;
}) {
  useKeybindingSettings();
  const commandLine = useCommandLine(commandsOpen);
  const barCommands = commands.filter((command) => command.inBar);
  const [jumpOpen, setJumpOpen] = useState(false);
  useEffect(() => {
    if (phoneNav?.editing || (phoneNav?.kind !== "form-read" && phoneNav?.kind !== "form-unsaved")) setJumpOpen(false);
  }, [phoneNav?.editing, phoneNav?.kind]);
  const byId = (id: string) => commands.find((command) => command.id === id);
  // Keeps the field editor focused, so stepping between fields leaves the keyboard up.
  const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault();
  const navButton = (id: string, label: string, icon: ReactNode, holdFocus = false) => {
    const command = byId(id);
    if (!command) return null;
    return (
      <button type="button" className="record-command record-bar-step" aria-label={label} {...blockedProps(command)} title={command.blocked ?? label}
        onMouseDown={holdFocus ? keepFocus : undefined} onPointerDown={holdFocus ? keepFocus : undefined} onClick={() => onRun(id)}>
        {icon}
      </button>
    );
  };
  const phoneActionButton = (id: string, options?: { label?: string; icon?: ReactNode; primary?: boolean; iconOnly?: boolean; grow?: boolean; className?: string }) => {
    const command = byId(id);
    if (!command) return null;
    const label = options?.label ?? command.label;
    const icon = options?.icon !== undefined ? options.icon : command.icon;
    return (
      <button
        key={id}
        type="button"
        className={`record-command ${options?.iconOnly ? "record-bar-step" : "record-phone-btn"} ${options?.grow ? "record-phone-grow" : ""} ${options?.className ?? ""}`}
        data-primary={options?.primary ? "" : undefined}
        aria-label={options?.iconOnly ? label : undefined}
        {...blockedProps(command)}
        title={command.blocked ?? label}
        onClick={() => onRun(id)}
      >
        {icon}
        {!options?.iconOnly && <span className="min-w-0 truncate">{label}</span>}
      </button>
    );
  };
  const moreButton = (
    <button type="button" className="record-command record-bar-more" aria-label={tr("record-all-commands")} title={tr("record-all-commands")} aria-haspopup="dialog" onClick={() => onCommandsOpenChange(true)}>
      <MoreHorizontal className="size-4" />
      {!isPhone && keysFor("enter_command_mode") && <kbd>{keysFor("enter_command_mode")}</kbd>}
    </button>
  );

  const phoneShowStatus = Boolean(
    isPhone && phoneNav && (
      tone === "error"
      || noticeCount > 0
      || phoneNav.viewingSavedVersion
      || (status && status !== tr("record-edit-hint"))
    )
  );
  const canJump = Boolean(phoneNav && (phoneNav.kind === "form-read" || phoneNav.kind === "form-unsaved") && phoneNav.position);
  const phoneBar = Boolean(isPhone && phoneNav);
  usePageMark("record-bar", true);
  usePageMark("record-phone-bar", phoneBar);
  usePageMark("record-phone-status", phoneBar && !confirm && phoneShowStatus);
  usePageMark("record-phone-nav", phoneBar && !confirm && canJump);

  return (
    <>
      <div className="record-bar" data-mode={mode} data-busy={busy || undefined} data-phone-bar={phoneBar ? "" : undefined} aria-busy={busy}>
        {confirm ? (
          <>
            <span className="record-bar-status" role="status">{confirm.text}</span>
            <button type="button" className="record-command" data-danger onClick={confirm.onYes}>{confirm.yesLabel}<kbd>y</kbd></button>
            <button type="button" className="record-command" autoFocus onClick={confirm.onKeep}>{confirm.keepLabel}<kbd>n</kbd></button>
          </>
        ) : isPhone && phoneNav ? (
          <div className="record-phone-stack">
            {phoneShowStatus && (
              <div className="record-phone-status" data-tone={tone}>
                {phoneNav.viewingSavedVersion && <span className="record-bar-badge">{badge}</span>}
                {tone === "error" ? (
                  <button type="button" className="record-bar-status" data-tone={tone} title={status} onClick={onNotices}>{status}</button>
                ) : status ? (
                  <span className="record-bar-status" data-tone={tone} role="status" title={status}>{status}</span>
                ) : null}
                {noticeCount > 0 && <button type="button" className="record-bar-notices" onClick={onNotices}>{tr("record-notices", { count: noticeCount })}</button>}
              </div>
            )}
            {canJump && (
              <div className="record-phone-nav">
                {navButton("first", tr("record-command-first"), <ChevronsLeft className="size-4" />)}
                {navButton("previous", tr("record-command-previous"), <ChevronLeft className="size-5" />)}
                <button type="button" className="record-command record-bar-position record-phone-grow" aria-haspopup="dialog"
                  aria-label={`${tr("record-command-go-to")}: ${phoneNav.positionLabel ?? phoneNav.position}`} title={phoneNav.positionLabel ?? phoneNav.position} onClick={() => setJumpOpen(true)}>
                  <span className="min-w-0 truncate">{phoneNav.position}</span>
                  <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden="true" />
                </button>
                {navButton("next", tr("record-command-next"), <ChevronRight className="size-5" />)}
                {navButton("last", tr("record-command-last"), <ChevronsRight className="size-4" />)}
              </div>
            )}
            <div className="record-phone-actions">
              {phoneNav.kind === "form-read" && (
                <>
                  {phoneNav.canEdit && phoneActionButton("edit", { icon: <Pencil className="size-4 shrink-0" />, primary: true, grow: true })}
                  {phoneNav.canCreate && phoneActionButton("new", { icon: <Plus className="size-4 shrink-0" />, grow: true })}
                  {!phoneNav.canEdit && !phoneNav.canCreate && phoneActionButton("refresh", { grow: true })}
                  {!phoneNav.canEdit && !phoneNav.canCreate && phoneActionButton("view", { grow: true })}
                  {(phoneNav.canEdit || phoneNav.canCreate) && phoneActionButton("refresh", { iconOnly: true })}
                  {phoneNav.canDelete && phoneActionButton("delete", { icon: <Trash2 className="size-4 shrink-0" />, iconOnly: true })}
                  {moreButton}
                </>
              )}
              {phoneNav.kind === "form-edit" && (
                <>
                  {navButton("previousField", tr("keybindings-action-move-up"), <ChevronUp className="size-5" />, true)}
                  {navButton("nextField", tr("keybindings-action-move-down"), <ChevronDown className="size-5" />, true)}
                  {phoneNav.dirty
                    ? phoneActionButton("discard", { label: tr("common-discard") })
                    : phoneActionButton("done", { label: tr("common-cancel") })}
                  {phoneActionButton("save", { primary: true, grow: true })}
                  {phoneNav.dirty && phoneActionButton("saveNext", { className: "record-phone-save-next" })}
                  {moreButton}
                </>
              )}
              {phoneNav.kind === "form-unsaved" && (
                <>
                  {phoneActionButton("edit", { icon: <Pencil className="size-4 shrink-0" />, iconOnly: true })}
                  {phoneActionButton("discard")}
                  {phoneActionButton("save", { primary: true, grow: true })}
                  {phoneActionButton("saveNext", { className: "record-phone-save-next" })}
                  {moreButton}
                </>
              )}
              {phoneNav.kind === "filter" && (
                <>
                  {navButton("previousField", tr("keybindings-action-move-up"), <ChevronUp className="size-5" />, true)}
                  {navButton("nextField", tr("keybindings-action-move-down"), <ChevronDown className="size-5" />, true)}
                  {phoneActionButton("cancelFilter")}
                  {phoneActionButton("applyFilter", { label: tr("record-filter-on"), primary: true, grow: true })}
                </>
              )}
              {phoneNav.kind === "grid" && (
                <>
                  {phoneActionButton("view", { icon: <FileText className="size-4 shrink-0" />, grow: true })}
                  {phoneActionButton("find", { icon: <Search className="size-4 shrink-0" />, grow: true })}
                  {phoneActionButton("findTables", { icon: <Table2 className="size-4 shrink-0" />, grow: true })}
                  {moreButton}
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            <span className="record-bar-badge">{badge}</span>
            {compactDesktop && <RecordBarDetails.Slot />}
            {tone === "error" ? (
              <button type="button" className="record-bar-status" data-tone={tone} title={status} onClick={onNotices}>{status}</button>
            ) : (
              <span className="record-bar-status" data-tone={tone} role="status" title={status}>{status}</span>
            )}
            {noticeCount > 0 && <button type="button" className="record-bar-notices" onClick={onNotices}>{tr("record-notices", { count: noticeCount })}</button>}
            {/* Takes no box of its own on wide screens; phones use the dedicated phone stack above. */}
            <div className="record-bar-row contents">
            {!compactDesktop && (
              <div className="record-bar-commands contents">
              {barCommands.map((command) => (
                <button key={command.id} type="button" className="record-command" data-primary={command.primary || undefined}
                  {...blockedProps(command)} onClick={() => onRun(command.id)}>
                  {command.icon}
                  {command.label}
                  {command.keys && <kbd>{command.keys}</kbd>}
                </button>
              ))}
              </div>
            )}
            {compactDesktop ? <RecordBarNavigation.Slot /> : moreButton}
            </div>
          </>
        )}
      </div>
      {canJump && phoneNav && (
        <RecordJumpSheet open={jumpOpen && !phoneNav.editing} onOpenChange={setJumpOpen} nav={phoneNav} byId={byId} onRun={onRun} onRunCommandLine={onRunCommandLine} />
      )}
      {isPhone ? (
        <RecordCommandSheet open={commandsOpen} onOpenChange={onCommandsOpenChange} commands={commands} commandLine={commandLine} onRun={onRun} onRunCommandLine={onRunCommandLine} />
      ) : (
      <CommandDialog open={commandsOpen} onOpenChange={onCommandsOpenChange} title={tr("record-all-commands")} description={tr("record-all-commands")}
        commandProps={{ value: commandLine.selection, onValueChange: commandLine.setSelection }}>
        {commandsOpen && (
          <>
            <CommandInput placeholder={tr("record-all-commands")} value={commandLine.input} onValueChange={commandLine.changeInput} />
            {commandLine.message && <div className="px-3 py-2 text-sm text-muted-foreground" role="status">{commandLine.message}</div>}
            <CommandList>
              {commandLine.action ? (
                <CommandGroup forceMount value="typed-command">
                  <CommandItem forceMount value={typedCommandValue} onSelect={() => {
                    if (!commandLine.action) return;
                    onCommandsOpenChange(false);
                    onRunCommandLine(commandLine.action);
                  }}>
                    <span>{commandLineLabel(commandLine.action)}</span>
                    <span className="text-muted-foreground">{commandLine.input}</span>
                  </CommandItem>
                </CommandGroup>
              ) : <CommandEmpty>{tr("msg-no-results")}</CommandEmpty>}
              <CommandGroup>
                {commands.map((command) => (
                  <CommandItem key={command.id} value={command.label} disabled={!!command.blocked} onSelect={() => { onCommandsOpenChange(false); onRun(command.id); }}>
                    <span className="min-w-0 truncate">{command.label}</span>
                    {command.blocked && <span className="min-w-0 truncate text-xs text-muted-foreground">{command.blocked}</span>}
                    {command.keys && <CommandShortcut>{command.keys}</CommandShortcut>}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </>
        )}
      </CommandDialog>
      )}
    </>
  );
});

/** Phones: First, Last, New and a jump box, opened from the position pill. */
function RecordJumpSheet({ open, onOpenChange, nav, byId, onRun, onRunCommandLine }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nav: RecordPhoneNav;
  byId: (id: string) => RecordCommand | undefined;
  onRun: (id: string) => void;
  onRunCommandLine: (action: CommandLineAction) => void;
}) {
  const [target, setTarget] = useState("");
  const value = target.trim();
  const valid = /^\d+$/.test(value) && Number(value) > 0;
  const run = (id: string) => { onOpenChange(false); onRun(id); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    onOpenChange(false);
    setTarget("");
    // The same path as typing `:n`: the n-th match while filtered, otherwise record n.
    onRunCommandLine({ kind: "jump_to_row", id: value });
  };
  const quick = (id: string) => {
    const command = byId(id);
    if (!command) return null;
    return (
      <Button type="button" variant="outline" className="h-auto min-h-11 flex-col gap-0.5 whitespace-normal text-base aria-disabled:opacity-60"
        {...blockedProps(command)} onClick={() => run(id)}>
        <span>{command.label}</span>
        {command.blocked && <span className="text-xs font-normal text-muted-foreground">{command.blocked}</span>}
      </Button>
    );
  };
  return (
    <Sheet open={open} onOpenChange={(next) => { onOpenChange(next); if (!next) setTarget(""); }}>
      {/* No field takes focus on open: the keyboard comes up only when the jump box is tapped. */}
      <SheetContent side="bottom" className="gap-3 px-4" onOpenAutoFocus={(event) => event.preventDefault()}>
        {open && (
          <>
            <SheetHeader className="p-0 pt-2 pr-12">
              <SheetTitle>{tr("record-command-go-to")}</SheetTitle>
              <SheetDescription className="font-mono tabular-nums">{nav.positionLabel}</SheetDescription>
            </SheetHeader>
            <div className="grid grid-cols-2 gap-2">
              {quick("first")}
              {quick("last")}
              {nav.canCreate && <div className="col-span-2 grid">{quick("new")}</div>}
            </div>
            <form className="grid gap-1.5" onSubmit={submit}>
              <label htmlFor="record-jump-target" className="text-sm font-medium">{nav.jumpLabel}</label>
              <div className="flex gap-2">
                <Input id="record-jump-target" inputMode="numeric" pattern="[0-9]*" enterKeyHint="go" autoComplete="off"
                  className="h-11 text-[max(1rem,16px)] md:text-[max(1rem,16px)]" value={target} aria-invalid={value !== "" && !valid ? true : undefined}
                  onChange={(event) => setTarget(event.target.value)} />
                <Button type="submit" className="h-11 min-w-16 text-base" disabled={!valid}>{tr("ui-go")}</Button>
              </div>
            </form>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Phones: every command in a bottom sheet, grouped, with rows big enough to tap. */
function RecordCommandSheet({ open, onOpenChange, commands, commandLine, onRun, onRunCommandLine }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commands: RecordCommand[];
  commandLine: ReturnType<typeof useCommandLine>;
  onRun: (id: string) => void;
  onRunCommandLine: (action: CommandLineAction) => void;
}) {
  const query = open ? commandLine.input.trim().replace(/^:/, "").toLowerCase() : "";
  const shown = open ? (query ? commands.filter((command) => command.label.toLowerCase().includes(query)) : commands) : [];
  const runTyped = () => {
    if (!commandLine.action) return;
    onOpenChange(false);
    onRunCommandLine(commandLine.action);
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {/* Nothing is focused on open, so the keyboard stays down for a plain tap on a command. */}
      <SheetContent side="bottom" className="gap-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]" onOpenAutoFocus={(event) => event.preventDefault()}>
        {open && (
          <>
            <SheetHeader className="px-4 pt-2 pb-2 pr-14">
              <SheetTitle>{tr("record-all-commands")}</SheetTitle>
              <SheetDescription className="sr-only">{tr("record-all-commands")}</SheetDescription>
            </SheetHeader>
            <form className="px-4 pb-2" onSubmit={(event) => { event.preventDefault(); runTyped(); }}>
              <Input type="search" enterKeyHint="go" autoComplete="off" autoCapitalize="off" spellCheck={false}
                className="h-11 text-[max(1rem,16px)] md:text-[max(1rem,16px)]" aria-label={tr("record-all-commands")} placeholder={tr("record-all-commands")}
                value={commandLine.input} onChange={(event) => commandLine.changeInput(event.target.value)} />
            </form>
            {commandLine.message && <div className="px-4 py-2 text-sm text-muted-foreground" role="status">{commandLine.message}</div>}
            <div className="px-2">
              {commandLine.action && (
                <button type="button" className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 py-2 text-left text-base hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring" onClick={runTyped}>
                  <span className="min-w-0 truncate">{commandLineLabel(commandLine.action)}</span>
                  <span className="min-w-0 truncate text-muted-foreground">{commandLine.input}</span>
                </button>
              )}
              {!commandLine.action && shown.length === 0 && <div className="px-3 py-6 text-center text-sm text-muted-foreground">{tr("msg-no-results")}</div>}
              {commandGroups.map((group) => {
                const items = shown.filter((command) => (command.group ?? "record") === group);
                if (!items.length) return null;
                return (
                  <section key={group} aria-label={groupLabel(group)} className="py-1">
                    <h3 className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">{groupLabel(group)}</h3>
                    {items.map((command) => (
                      <button key={command.id} type="button" {...blockedProps(command)}
                        className={`flex min-h-11 w-full flex-col items-start justify-center rounded-md px-3 py-2 text-left text-base hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring aria-disabled:hover:bg-transparent ${group === "danger" && !command.blocked ? "text-destructive-text" : ""}`}
                        onClick={() => { onOpenChange(false); onRun(command.id); }}>
                        <span className={`flex w-full min-w-0 items-center gap-2 ${command.blocked ? "opacity-60" : ""}`}>
                          {command.icon}
                          <span className="min-w-0 truncate">{command.label}</span>
                        </span>
                        {command.blocked && <span className="text-xs text-muted-foreground">{command.blocked}</span>}
                      </button>
                    ))}
                  </section>
                );
              })}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
