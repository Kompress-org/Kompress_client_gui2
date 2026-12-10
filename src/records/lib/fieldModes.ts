import { useEffect, useRef } from "react";
import { actionIn, registerActions, useKeymapModes, type KeymapMode } from "@/shared/keybindings/keybindings";

/** What a screen of fields does when its NOR/INS keys are pressed. */
export type FieldModesScreen = {
  /** INS when true, NOR when false. */
  editing: boolean;
  /** Moves the cursor in NOR; ±Infinity asks for the first or last field. */
  move?: (direction: number) => void;
  enterEdit?: () => void;
  leaveEdit: () => void;
  /** Moves the open editor to the next or previous field while typing. */
  moveEditor: (direction: -1 | 1) => void;
};

/**
 * NOR/INS for any screen of fields: the key modes, the cursor moves, entering and leaving typing.
 * `modes` pushes the mode stack; `keys` turns the key handlers on; `extraModes` go on top of the stack.
 */
export function useFieldModes(screen: FieldModesScreen, options: { modes: boolean; keys: boolean; extraModes?: KeymapMode[]; selecting?: boolean }) {
  const { modes, keys, extraModes = [], selecting = false } = options;
  const { editing } = screen;
  const screenRef = useRef(screen);
  screenRef.current = screen;
  useKeymapModes([...extraModes, ...(editing ? ["ins", "tauri", "general", "common", "global"] as KeymapMode[] : selecting
    ? ["sel", "common", "global"] as KeymapMode[] : ["nor", "tauri", "general", "common", "global"] as KeymapMode[])], modes, { text: editing });

  const normalKeys = !!screen.move && !!screen.enterEdit;
  useEffect(() => {
    if (!keys) return;
    if (editing) return registerActions({ exit: () => screenRef.current.leaveEdit() });
    if (!normalKeys) return;
    const enter = () => screenRef.current.enterEdit?.();
    const move = (direction: number) => () => screenRef.current.move?.(direction);
    return registerActions({
      enter_edit_mode_before: enter, enter_edit_mode_after: enter, enter_edit_mode_line_start: enter, enter_edit_mode_line_end: enter,
      move_down: move(1), move_up: move(-1), next_field: move(1), prev_field: move(-1),
      move_first_line: move(-Infinity), move_last_line: move(Infinity),
    });
  }, [keys, editing, normalKeys]);

  // While typing, the field keys move the open editor; a textarea keeps Enter for new lines,
  // except a WrappingInput, which is one line that only wraps.
  useEffect(() => {
    if (!keys || !editing) return;
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const target = event.target;
      if (!(target instanceof Element) || !target.closest("[data-record-field-editor]")) return;
      const action = actionIn(event, "ins");
      if (action !== "next_field" && action !== "prev_field") return;
      if (action === "next_field" && event.key === "Enter" && target instanceof HTMLTextAreaElement && target.dataset.slot !== "wrapping-input") return;
      event.preventDefault();
      screenRef.current.moveEditor(action === "prev_field" ? -1 : 1);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [keys, editing]);
}
