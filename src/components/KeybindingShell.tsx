import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { translate as tr } from "@/i18n";
import { formatStep, installKeymapListener, registerActions, showKeyHints, subscribePending, type PendingKeybindings } from "@/lib/keybindings";
import { useKeybindingSettings } from "@/lib/keybindingSettings";
import { useAuth, useWorkspace } from "@/stores/app";
import { useSidebar } from "@/components/ui/sidebar";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useEnabledModules } from "@/hooks/useModuleConfiguration";
import { canOpenAccounting } from "@/lib/authz";
import { confirmDiscardUnsavedChanges, confirmUnsavedChanges, discardRecordBuffer } from "@/lib/unsaved";
import { recordTabCanClose } from "@/lib/forms/recordTabStatus";

export function keybindingLabel(action: string): string {
  const labels: Record<string, () => string> = {
    confirm_yes: () => tr("keybindings-action-confirm-yes"),
    confirm_no: () => tr("keybindings-action-confirm-no"),
    edit_field: () => tr("keybindings-action-edit-field"),
    command_autocomplete: () => tr("keybindings-action-command-autocomplete"),
    command_autocomplete_previous: () => tr("keybindings-action-command-autocomplete-previous"),
    accept_company_completion: () => tr("keybindings-action-accept-company-completion"),
    next_buffer: () => tr("keybindings-action-next-buffer"),
    previous_buffer: () => tr("keybindings-action-previous-buffer"),
    close_buffer: () => tr("keybindings-action-close-buffer"),
    toggle_sidebar: () => tr("keybindings-action-toggle-sidebar"),
    picker_toggle: () => tr("keybindings-action-picker-toggle"),
    enter_command_mode: () => tr("keybindings-action-enter-command-mode"),
    keybindings_picker: () => tr("keybindings-action-keybindings-picker"),
    accounting: () => tr("keybindings-action-accounting"),
    enter_edit_mode_before: () => tr("keybindings-action-enter-edit-mode-before"),
    enter_edit_mode_after: () => tr("keybindings-action-enter-edit-mode-before"),
    enter_edit_mode_line_start: () => tr("keybindings-action-enter-edit-mode-before"),
    enter_edit_mode_line_end: () => tr("keybindings-action-enter-edit-mode-before"),
    new_entry: () => tr("keybindings-action-new-entry"),
    form_search: () => tr("keybindings-action-form-search"),
    previous_entry: () => tr("keybindings-action-previous-entry"),
    next_entry: () => tr("keybindings-action-next-entry"),
    save_and_next_entry: () => tr("keybindings-action-save-and-next-entry"),
    revert_and_previous_entry: () => tr("keybindings-action-revert-and-previous-entry"),
    revert: () => tr("keybindings-action-revert"),
    exit: () => tr("keybindings-action-exit"),
    toggle_grid_view: () => tr("keybindings-action-toggle-grid-view"),
    refresh: () => tr("keybindings-action-refresh"),
    record_panel: () => tr("keybindings-action-record-panel"),
    move_down: () => tr("keybindings-action-move-down"),
    move_up: () => tr("keybindings-action-move-up"),
    next_field: () => tr("keybindings-action-move-down"),
    prev_field: () => tr("keybindings-action-move-up"),
    move_first_line: () => tr("keybindings-action-move-first-line"),
    move_last_line: () => tr("keybindings-action-move-last-line"),
    save: () => tr("keybindings-action-save"),
    split_vertical: () => tr("keybindings-action-split-vertical"),
    split_horizontal: () => tr("keybindings-action-split-horizontal"),
    close_pane: () => tr("keybindings-action-close-pane"),
    focus_next_pane: () => tr("keybindings-action-focus-next-pane"),
    focus_prev_pane: () => tr("keybindings-action-focus-prev-pane"),
    picker_toggle_current: () => tr("keybindings-action-picker-toggle-current"),
    toggle_buffer_list: () => tr("keybindings-action-toggle-buffer-list"),
    nav_up: () => tr("keybindings-action-nav-up"),
    nav_down: () => tr("keybindings-action-nav-down"),
    nav_left: () => tr("keybindings-action-nav-left"),
    nav_right: () => tr("keybindings-action-nav-right"),
    move_next: () => tr("keybindings-action-move-next"),
    move_previous: () => tr("keybindings-action-move-previous"),
    select: () => tr("keybindings-action-select"),
    save_and_quit: () => tr("keybindings-action-save-and-quit"),
    go_to_definition: () => tr("keybindings-action-go-to-definition"),
  };
  return labels[action]?.() ?? action;
}

function keybindingModeLabel(mode: string): string {
  const labels: Record<string, string> = {
    carry_fields: "keybindings-mode-carry_fields",
    confirm: "keybindings-mode-confirm",
    general: "keybindings-mode-general",
    global: "keybindings-mode-global",
    common: "keybindings-mode-common",
    nor: "keybindings-mode-nor",
    ins: "keybindings-mode-ins",
    tauri: "keybindings-mode-tauri",
    command: "keybindings-mode-command",
    palette: "keybindings-mode-palette",
    picker: "keybindings-mode-picker",
    carry: "keybindings-mode-carry",
    form_search: "keybindings-mode-form_search",
    company_completion: "keybindings-mode-company_completion",
    company_completion_end: "keybindings-mode-company_completion_end",
  };
  return labels[mode] ? tr(labels[mode]) : mode;
}

export function KeybindingShell() {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<PendingKeybindings>({ pending: [], continuations: [] });
  const settings = useKeybindingSettings((state) => state.value);
  const profile = useWorkspace((state) => state.selectedProfile);
  const permissions = useAuth((state) => state.permissions);
  const modules = useEnabledModules(profile);
  const { toggleSidebar } = useSidebar();
  const nav = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => installKeymapListener(window), []);
  useEffect(() => subscribePending(setPending), []);
  useEffect(() => {
    const cycle = (direction: number) => {
      const ws = useWorkspace.getState();
      if (!ws.recordBuffers.length) return;
      const current = ws.recordBuffers.findIndex((buffer) => buffer.key === ws.activeRecordBufferKey);
      ws.activateRecordBuffer(ws.recordBuffers[(current + direction + ws.recordBuffers.length) % ws.recordBuffers.length].key);
    };
    const close = async () => {
      if (pathname !== "/record") {
        if (await confirmDiscardUnsavedChanges(document.querySelector("[data-dirty='true']") !== null)) nav(-1);
        return;
      }
      const ws = useWorkspace.getState();
      const buffer = ws.recordBuffers.find((buffer) => buffer.key === ws.activeRecordBufferKey);
      if (!buffer || !recordTabCanClose(buffer) || !await confirmUnsavedChanges(buffer.dirty)) return;
      discardRecordBuffer(buffer.key);
      ws.closeRecordBuffer(buffer.key);
    };
    const handlers: Record<string, () => void> = {
      close_buffer: () => { void close(); },
      toggle_sidebar: toggleSidebar, keybindings_picker: () => setOpen(true),
    };
    if (pathname === "/record") {
      handlers.next_buffer = () => cycle(1);
      handlers.previous_buffer = () => cycle(-1);
    }
    if (modules.includes("accounting") && canOpenAccounting(permissions)) handlers.accounting = () => {
      void confirmDiscardUnsavedChanges().then((confirmed) => { if (confirmed) nav("/accounting"); });
    };
    return registerActions(handlers);
  }, [modules, permissions, toggleSidebar, nav, pathname]);

  return <>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[80dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>{tr("keybindings-title")}</DialogTitle></DialogHeader>
        {!!settings?.conflicts.length && <section className="space-y-2 text-sm">
          <h3 className="font-semibold">{tr("keybindings-conflicts")}</h3>
          {settings.conflicts.map((conflict, index) => <div key={index}>
            {keybindingModeLabel(conflict.mode)}: <kbd>{conflict.key}</kbd> — {keybindingLabel(conflict.first_action)} / {keybindingLabel(conflict.second_action)}
          </div>)}
        </section>}
        {!!settings?.issues.length && <section className="space-y-2 text-sm">
          <h3 className="font-semibold">{tr("keybindings-issues")}</h3>
          {settings.issues.map((issue, index) => <div key={index}>{issue}</div>)}
        </section>}
        {Object.entries(settings?.modes ?? {}).filter(([, bindings]) => bindings.length > 0).map(([mode, bindings]) => <section key={mode} className="space-y-2">
          <h3 className="text-sm font-semibold">{keybindingModeLabel(mode)}</h3>
          {bindings.map(({ action, sequences }) => <div key={action} className="flex justify-between gap-4 text-sm">
            <span>{keybindingLabel(action)}</span><kbd>{sequences.map((sequence) => sequence.map(formatStep).join(" ")).join(" / ")}</kbd>
          </div>)}
        </section>)}
      </DialogContent>
    </Dialog>
    {pending.pending.length > 0 && showKeyHints() && <div className="pointer-events-none fixed right-4 bottom-4 z-50 max-w-sm rounded-md border bg-popover p-3 text-popover-foreground shadow-md" aria-live="polite">
      <div className="mb-2 font-mono text-sm">{pending.pending.map(formatStep).join(" ")}</div>
      {pending.continuations.map(({ step, action }, index) => <div key={`${action}-${index}`} className="flex justify-between gap-4 text-sm">
        <kbd>{formatStep(step)}</kbd><span>{keybindingLabel(action)}</span>
      </div>)}
    </div>}
  </>;
}
