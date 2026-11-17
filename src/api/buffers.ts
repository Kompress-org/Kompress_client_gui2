import { invoke } from "@tauri-apps/api/core";

/** One record buffer as Tauri keeps it (`tui_pages::BufferState`). */
export type RecordBufferView = { key: number; profile: string; table: string };
export type BuffersSnapshot = { buffers: RecordBufferView[]; active: number | null };

export const buffersApi = {
  openTable: (profile: string, table: string) => invoke<BuffersSnapshot>("buffers_open_table", { profile, table }),
  activate: (key: number) => invoke<BuffersSnapshot>("buffers_activate", { key }),
  switch: (forward: boolean, profiles: string[]) => invoke<BuffersSnapshot>("buffers_switch", { forward, profiles }),
  close: (key: number) => invoke<BuffersSnapshot>("buffers_close", { key }),
  clear: () => invoke<BuffersSnapshot>("buffers_clear"),
};
