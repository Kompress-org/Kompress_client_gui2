import { matchesConfiguredAction } from "@/lib/keybindings";

export type RecordKeyboardIntent = "leave" | "save" | null;

export type RecordReadCommand = "edit" | "new" | "find" | "previous" | "next" | "saveNext" | "discard" | "commands"
  | "nextField" | "previousField" | "view" | "panel" | "leader" | "dismissNew" | "refresh";

export type RecordKeyboardEvent = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

export type RecordFieldEditability = { computed: boolean; filterLocked: boolean };

export function firstEditableField(fields: readonly RecordFieldEditability[]): number | null {
  const index = fields.findIndex((field) => !field.computed && !field.filterLocked);
  return index >= 0 ? index : null;
}

export function adjacentEditableField(
  current: number,
  fields: readonly RecordFieldEditability[],
  direction: -1 | 1,
): number | null {
  for (let index = current + direction; index >= 0 && index < fields.length; index += direction) {
    if (!fields[index].computed && !fields[index].filterLocked) return index;
  }
  return null;
}

export function recordKeyboardIntent(
  event: RecordKeyboardEvent,
  state: { editing: boolean; busy: boolean; dirty: boolean },
): RecordKeyboardIntent {
  if (state.busy) return null;
  if (state.editing && matchesConfiguredAction(event, "exit", ["general", "common"], ["esc"])) return "leave";
  if (state.dirty && matchesConfiguredAction(event, "save", ["common", "general"], ["ctrl+s", "meta+s"])) return "save";
  return null;
}

// Keys of the record page outside edit mode. Space starts a two-key command, as in the TUI.
export function recordReadCommand(event: RecordKeyboardEvent, afterLeader: boolean): RecordReadCommand | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (afterLeader) return event.key === "g" ? "view" : event.key === "l" ? "panel" : null;
  switch (event.key) {
    case "i": return "edit";
    case "n": return "new";
    case "/": return "find";
    case ":": return "commands";
    case "PageUp": return "previous";
    case "PageDown": return "next";
    case "Home": return "saveNext";
    case "End": return "discard";
    case "Escape": return "dismissNew";
    case "F5": return "refresh";
    case "j": case "ArrowDown": return "nextField";
    case "k": case "ArrowUp": return "previousField";
    case " ": return "leader";
    default: return null;
  }
}
