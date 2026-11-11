import { keybindingLabel, keybindingModeLabel } from "@/lib/keybindingLabels";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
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
    } else {
      // The record page owns the pickers; from anywhere else the keys go there and open them.
      const openPicker = (mode: "tables" | "data") => () => {
        void confirmDiscardUnsavedChanges().then((confirmed) => { if (confirmed) nav(`/record?search=1&search_mode=${mode}`); });
      };
      handlers.picker_toggle = openPicker("tables");
      handlers.picker_toggle_current = openPicker("data");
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
        {!!settings && settings.issues.length + settings.conflicts.length > 0 && <p className="text-sm">
          <Link className="text-primary-text underline" to="/diagnostics/keybindings" onClick={() => setOpen(false)}>{tr("keybindings-diagnostics-link", { count: settings.issues.length + settings.conflicts.length })}</Link>
        </p>}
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
