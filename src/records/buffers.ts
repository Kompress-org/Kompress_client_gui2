import type { RowRevision } from "@/records/lib/rowRevision";
import type { ScriptOverrideState } from "@/records/lib/computedScripts";
import { invoke } from "@tauri-apps/api/core";
import type { RowKey } from "@/records/lib/rowKey";
import type { DuplicateSource } from "@/records/lib/recordDuplicate";
import type { SaveOperation } from "@/records/lib/saveOperation";

/** The unsaved edits of one row, by column name. */
export type RowDraft = {
  scriptOverrides?: ScriptOverrideState;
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

/** One record buffer as Tauri keeps it (`tui_pages::BufferState`), with its table's kept rows. */
export type RecordBufferView = { key: number; profile: string; table: string; kept: KeptEdits[] };
/** One tab; Tauri lists them in the order they were opened, as helix lists buffers. */
export type RecordTab = { kind: "buffer"; key: number } | { kind: "kept"; key: number; row: RowKey };
export type BuffersSnapshot = { buffers: RecordBufferView[]; tabs: RecordTab[]; active: number | null };
/** `open` is the kept row the switch landed on, for the active buffer to show. */
export type BufferSwitch = { snapshot: BuffersSnapshot; open: RowKey | null };

export const buffersApi = {
  openTable: (profile: string, table: string) => invoke<BuffersSnapshot>("buffers_open_table", { profile, table }),
  activate: (key: number, row?: RowKey) => invoke<BuffersSnapshot>("buffers_activate", { key, row: row ?? null }),
  switch: (forward: boolean, profiles: string[]) => invoke<BufferSwitch>("buffers_switch", { forward, profiles }),
  keepRow: (profile: string, table: string, edits: KeptEdits) => invoke<BuffersSnapshot>("buffers_keep_row", { profile, table, edits }),
  releaseRow: (profile: string, table: string, row: RowKey) => invoke<BuffersSnapshot>("buffers_release_row", { profile, table, row }),
  forgetShown: (profile: string, table: string) => invoke<BuffersSnapshot>("buffers_forget_shown", { profile, table }),
  dropKept: () => invoke<BuffersSnapshot>("buffers_drop_kept"),
  close: (key: number, profiles: string[]) => invoke<BuffersSnapshot>("buffers_close", { key, profiles }),
  clear: () => invoke<BuffersSnapshot>("buffers_clear"),
};
