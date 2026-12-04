import { keysFor } from "@/lib/keybindings";
import { commandLineLabel, typedCommandValue, useCommandLine, type CommandLineAction } from "@/lib/commandLine";
import type { ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";

import { translate as tr } from "@/i18n";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";

export type RecordCommand = {
  id: string;
  label: string;
  keys?: string;
  icon?: ReactNode;
  inBar?: boolean;
  primary?: boolean;
  blocked?: string;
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

export function RecordCommandBar({ busy = false, mode, badge, status, tone, noticeCount, confirm, commands, commandsOpen, onCommandsOpenChange, onNotices, onRun, onRunCommandLine }: {
  busy?: boolean;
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
  const commandLine = useCommandLine(commandsOpen);
  const barCommands = commands.filter((command) => command.inBar);
  return (
    <>
      <div className="record-bar" data-mode={mode} data-busy={busy || undefined} aria-busy={busy}>
        {confirm ? (
          <>
            <span className="record-bar-status" role="status">{confirm.text}</span>
            <button type="button" className="record-command" data-danger onClick={confirm.onYes}>{confirm.yesLabel}<kbd>y</kbd></button>
            <button type="button" className="record-command" autoFocus onClick={confirm.onKeep}>{confirm.keepLabel}<kbd>n</kbd></button>
          </>
        ) : (
          <>
            <span className="record-bar-badge">{badge}</span>
            {tone === "error" ? (
              <button type="button" className="record-bar-status" data-tone={tone} title={status} onClick={onNotices}>{status}</button>
            ) : (
              <span className="record-bar-status" data-tone={tone} role="status" title={status}>{status}</span>
            )}
            {noticeCount > 0 && <button type="button" className="record-bar-notices" onClick={onNotices}>{tr("record-notices", { count: noticeCount })}</button>}
            {/* Takes no box of its own on wide screens; phones turn it into a row of commands that scrolls sideways. */}
            <div className="record-bar-commands contents">
            {barCommands.map((command) => (
              <button key={command.id} type="button" className="record-command" data-primary={command.primary || undefined}
                disabled={!!command.blocked} title={command.blocked} onClick={() => onRun(command.id)}>
                {command.icon}
                {command.label}
                {command.keys && <kbd>{command.keys}</kbd>}
              </button>
            ))}
            <button type="button" className="record-command" aria-label={tr("record-all-commands")} title={tr("record-all-commands")} onClick={() => onCommandsOpenChange(true)}>
              <MoreHorizontal className="size-4" />
              {keysFor("enter_command_mode") && <kbd>{keysFor("enter_command_mode")}</kbd>}
            </button>
            </div>
          </>
        )}
      </div>
      <CommandDialog open={commandsOpen} onOpenChange={onCommandsOpenChange} title={tr("record-all-commands")} description={tr("record-all-commands")}
        commandProps={{ value: commandLine.selection, onValueChange: commandLine.setSelection }}>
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
      </CommandDialog>
    </>
  );
}
