import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { translate as tr } from "@/i18n";

export type CommandLineAction =
  | { kind: "save" }
  | { kind: "save_and_next_entry" }
  | { kind: "revert" }
  | { kind: "revert_and_previous_entry" }
  | { kind: "delete_entry" }
  | { kind: "save_version" }
  | { kind: "print" }
  | { kind: "keybindings" }
  | { kind: "toggle_filter" }
  | { kind: "next_buffer" }
  | { kind: "previous_buffer" }
  | { kind: "close_buffer" }
  | { kind: "jump_to_row"; id: string };

export function resolveCommandLine(input: string): Promise<CommandLineAction | null> {
  return invoke<CommandLineAction | null>("resolve_command_line", { input });
}

export const typedCommandValue = "__typed_command__";

export function commandLineLabel(action: CommandLineAction): string {
  switch (action.kind) {
    case "save": return tr("common-save");
    case "save_and_next_entry": return tr("gui-save-next");
    case "revert": return tr("keybindings-action-revert");
    case "revert_and_previous_entry": return tr("keybindings-action-revert-and-previous-entry");
    case "delete_entry": return tr("td-tab-delete");
    case "save_version": return tr("gui-save-version");
    case "print": return tr("msg-print");
    case "keybindings": return tr("nav-keybindings");
    case "toggle_filter": return tr("keybindings-action-toggle-filter");
    case "next_buffer": return tr("keybindings-action-next-buffer");
    case "previous_buffer": return tr("keybindings-action-previous-buffer");
    case "close_buffer": return tr("keybindings-action-close-buffer");
    case "jump_to_row": return tr("documents-open-row");
  }
}

export function useCommandLine(open: boolean) {
  const [input, setInput] = useState("");
  const [resolved, setResolved] = useState<{ input: string; action: CommandLineAction } | null>(null);
  const [selection, setSelection] = useState("");
  const [message, setMessage] = useState("");
  const requestRef = useRef(0);

  useEffect(() => {
    if (!open) {
      setInput("");
      setResolved(null);
      setSelection("");
      setMessage("");
      return;
    }
    if (!input.trim()) return;
    const request = ++requestRef.current;
    let current = true;
    void resolveCommandLine(input).then((action) => {
      if (!current || request !== requestRef.current) return;
      setResolved(action ? { input, action } : null);
      if (action) setSelection(typedCommandValue);
    }).catch((error) => {
      if (current && request === requestRef.current) setMessage(String(error));
    });
    return () => { current = false; };
  }, [open, input]);

  function changeInput(value: string) {
    requestRef.current += 1;
    setInput(value);
    setResolved(null);
    setMessage("");
    if (selection === typedCommandValue) setSelection("");
  }

  return {
    input,
    changeInput,
    action: open && resolved?.input === input ? resolved.action : null,
    selection,
    setSelection,
    message,
    setMessage,
  };
}
