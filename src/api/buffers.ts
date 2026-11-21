import { invoke } from "@tauri-apps/api/core";
import type { RowKey } from "@/lib/forms/rowKey";

/** A row whose unsaved edits were kept when the user moved off it.
 * `position` only labels the tab; the row is found by `row`. */
export type KeptEdits = { row: RowKey; position: number };

/** One record buffer as Tauri keeps it (`tui_pages::BufferState`), with its table's kept rows. */
export type RecordBufferView = { key: number; profile: string; table: string; kept: KeptEdits[] };
export type BuffersSnapshot = { buffers: RecordBufferView[]; active: number | null };
/** `open` is the kept row the switch landed on, for the active buffer to show. */
export type BufferSwitch = { snapshot: BuffersSnapshot; open: RowKey | null };

export const buffersApi = {
  openTable: (profile: string, table: string) => invoke<BuffersSnapshot>("buffers_open_table", { profile, table }),
  activate: (key: number) => invoke<BuffersSnapshot>("buffers_activate", { key }),
  switch: (forward: boolean, profiles: string[]) => invoke<BufferSwitch>("buffers_switch", { forward, profiles }),
  keepRow: (profile: string, table: string, edits: KeptEdits) => invoke<BuffersSnapshot>("buffers_keep_row", { profile, table, edits }),
  releaseRow: (profile: string, table: string, row: RowKey) => invoke<BuffersSnapshot>("buffers_release_row", { profile, table, row }),
  close: (key: number) => invoke<BuffersSnapshot>("buffers_close", { key }),
  clear: () => invoke<BuffersSnapshot>("buffers_clear"),
};
