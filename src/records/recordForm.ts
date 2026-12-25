import { invoke } from "@tauri-apps/api/core";
import type { CanvasOutcome, Step } from "@/shared/keybindings/keybindings";

export type RecordFormMode = "nor" | "ins" | "sel";
export type RecordFormSelection = null | { kind: "chars"; anchorField: number; anchorCursor: number } | { kind: "lines"; anchorField: number };

export type RecordFormSync = {
  rowId: string;
  fields: { name: string; dataKey: string; dataType: string; scriptComputed: boolean; locked: boolean; readOnly: boolean }[];
  values: string[];
  active: number;
  leftInsertAt: number | null;
  phoneCountry: string;
};

export type RecordFormResponse = {
  outcome: CanvasOutcome;
  mode: RecordFormMode;
  field: number;
  cursor: number;
  selection: RecordFormSelection;
  values?: string[];
};

export const recordFormApi = {
  key: (buffer: number, step: Step, sync?: RecordFormSync) => invoke<RecordFormResponse>("record_form_key", { buffer, step, sync }),
  abandonSequence: (buffer: number) => invoke<void>("record_form_abandon_sequence", { buffer }),
  close: (buffer: number) => invoke<void>("record_form_close", { buffer }),
};
