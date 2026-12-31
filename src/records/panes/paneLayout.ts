import type { GuideSurface } from "@/shared/keybindings/keybindings";
import type { WorkspaceState } from "@/workspace/store";
import type { RecordPaneDirection } from "./workspace";

export type PaneLimits = Record<RecordPaneDirection, number | null>;

/** Available space in rem, measured inside the sidebar and the tab strip. */
export function paneLimits(width: number, height: number): PaneLimits {
  const minimum = (available: number, panel: number) => {
    const size = available - 0.5;
    return size < panel * 2 ? null : Math.ceil(100 * panel / size);
  };
  return {
    vertical: height >= 20 ? minimum(width, 25) : null,
    horizontal: width >= 48 ? minimum(height, 17) : null,
  };
}

export function panePercent(requested: number, minimum: number) {
  return Math.max(minimum, Math.min(100 - minimum, Math.round(requested)));
}

export function resizeKey(direction: RecordPaneDirection, key: string, current: number, minimum: number) {
  const vertical = direction === "vertical";
  if (key === (vertical ? "ArrowLeft" : "ArrowUp")) return panePercent(current - 5, minimum);
  if (key === (vertical ? "ArrowRight" : "ArrowDown")) return panePercent(current + 5, minimum);
  if (key === "Home") return minimum;
  if (key === "End") return 100 - minimum;
  if (key === "Enter") return 50;
}

type PaneActions = Pick<WorkspaceState, "splitRecordPane" | "focusRecordPane" | "closeRecordPane">;

/** The pressed split button closes the split; the other one only turns it. */
export function pressPaneButton(
  actions: Pick<WorkspaceState, "splitRecordPane" | "unsplitRecordPanes">,
  button: RecordPaneDirection, shown: RecordPaneDirection | undefined,
) {
  if (button === shown) actions.unsplitRecordPanes();
  else actions.splitRecordPane(button);
}

/** A mounted input keeps its caret when focus returns. Only resume the active field. */
export function focusRecordPane(panel: HTMLElement) {
  const editor = panel.querySelector<HTMLElement>('.record-shell[data-mode="edit"] [data-active="true"] [data-record-field-editor]');
  const input = editor?.querySelector<HTMLElement>('input:not([type="hidden"]):enabled, textarea:enabled, [contenteditable="true"]');
  const control = input ?? (editor?.matches("button:enabled") ? editor : editor?.querySelector<HTMLElement>("button:enabled"));
  (control ?? panel).focus({ preventScroll: true });
}

/** Modified presets can use editing keys such as Ctrl+W. Remove those candidates while typing. */
export function acceptsPaneKeys({ modes, typing, dialog, list }: Pick<GuideSurface, "modes" | "typing" | "dialog" | "list">) {
  return (modes[0] === "nor" || modes[0] === "sel") && !typing && !dialog && !list;
}

export function paneBindings(actions: PaneActions, limits: PaneLimits, split: boolean) {
  const handlers: Record<string, () => void> = {};
  if (limits.vertical !== null) handlers.split_vertical = () => actions.splitRecordPane("vertical");
  if (limits.horizontal !== null) handlers.split_horizontal = () => actions.splitRecordPane("horizontal");
  if (split) {
    handlers.focus_next_pane = () => actions.focusRecordPane(true);
    handlers.focus_prev_pane = () => actions.focusRecordPane(false);
    handlers.close_pane = () => actions.closeRecordPane();
  }
  return handlers;
}
