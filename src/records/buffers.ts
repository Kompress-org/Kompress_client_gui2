import type { RowRevision } from "@/records/lib/rowRevision";
import type { ValueOverrideState } from "@/records/lib/computedScripts";
import { invoke } from "@tauri-apps/api/core";
import type { RowKey } from "@/records/lib/rowKey";
import type { DuplicateSource } from "@/records/lib/recordDuplicate";
import type { SaveOperation } from "@/records/lib/saveOperation";
import type { PaneDestination, RecordPaneDirection } from "@/records/panes/workspace";
import type { RecordLayoutState } from "@/records/lib/recordLayoutStore";

/** The unsaved edits of one row, by column name. */
export type RowDraft = {
  valueOverrides?: ValueOverrideState;
  values: Record<string, string>;
  baselineValues: Record<string, string>;
  rowRevision: RowRevision;
  stickyValues: Record<string, string>;
  lastRowValues: Record<string, string>;
  companyQueries: Record<string, string>;
  createOperation?: SaveOperation;
  duplicateSource?: DuplicateSource;
};

/** A row whose unsaved edits were kept when the user moved off it; Tauri holds them in memory.
 * `position` only labels the tab; the row is found by `row`. */
export type KeptEdits = { row: RowKey; position: number; draft: RowDraft };

/** One record buffer as Tauri keeps it (`tui_pages::BufferState`), with its own kept rows. */
export type RecordBufferView = { key: number; profile: string; table: string; kept: KeptEdits[] };
/** One tab; Tauri lists them in the order they were opened, as helix lists buffers. */
export type RecordTab = { kind: "buffer"; key: number } | { kind: "kept"; key: number; row: RowKey };
export type BuffersSnapshot = {
  buffers: RecordBufferView[];
  tabs: RecordTab[];
  active: number | null;
  panes: { direction: RecordPaneDirection; keys: [number, number] } | null;
};
type PaneAction =
  | { kind: "split"; direction: RecordPaneDirection }
  | { kind: "focus"; forward: boolean }
  | { kind: "close" | "reset" }
  | { kind: "beside"; target: PaneDestination };
/** `open` is the kept row the switch landed on, for the active buffer to show. */
export type BufferSwitch = { snapshot: BuffersSnapshot; open: RowKey | null };

export const buffersApi = {
  pane: (action: PaneAction) => invoke<BuffersSnapshot>("buffers_pane", { action }),
  openTable: (profile: string, table: string, protectedKeys: number[] = []) =>
    invoke<BuffersSnapshot>("buffers_open_table", { profile, table, protected: protectedKeys }),
  activate: (key: number, row?: RowKey) => invoke<BuffersSnapshot>("buffers_activate", { key, row: row ?? null }),
  switch: (forward: boolean, profiles: string[], scope: RecordLayoutState["tabScope"]) =>
    invoke<BufferSwitch>("buffers_switch", { forward, profiles, scope }),
  keepRow: (key: number, edits: KeptEdits) => invoke<BuffersSnapshot>("buffers_keep_row", { key, edits }),
  releaseRow: (key: number, row: RowKey) => invoke<BuffersSnapshot>("buffers_release_row", { key, row }),
  forgetShown: (key: number) => invoke<BuffersSnapshot>("buffers_forget_shown", { key }),
  dropKept: () => invoke<BuffersSnapshot>("buffers_drop_kept"),
  close: (key: number, profiles: string[]) => invoke<BuffersSnapshot>("buffers_close", { key, profiles }),
  clear: () => invoke<BuffersSnapshot>("buffers_clear"),
};
