// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as desktop_record from "../desktop/record.ts";
import type * as desktop_record_duplicate from "../desktop/record_duplicate.ts";

export type BufferSwitch = {
  snapshot: BuffersSnapshot;
  open: RowKey | null;
};

export type BufferView = {
  kept: KeptEdits[];
} & RecordView;

export type BuffersSnapshot = {
  buffers: BufferView[];
  tabs: Tab[];
  active: number | null;
  panes: RecordPanes | null;
};

export type CloseReason = "tab" | "focusedBuffer" | { unusedView: SharedTab[] };

export type KeptEdits = {
  row: RowKey;
  position: number;
  draft: RowDraft;
};

export type KeptEditsInput = {
  row: RowKey;
  position: number;
  draft: RowDraftInput;
};

export type PaneAction = {
  kind: "split";
  direction: PaneDirection;
} | {
  kind: "focus";
  forward: boolean;
} | { kind: "close" } | { kind: "unsplit" } | { kind: "reset" } | {
  kind: "beside";
  target: PaneTarget;
};

export type PaneDirection = "vertical" | "horizontal";

export type PaneTarget = {
  kind: "buffer";
  key: number;
} | {
  kind: "table";
  profile: string;
  table: string;
};

export type RecordPanes = {
  direction: PaneDirection;
  keys: number[];
};

export type RecordView = {
  key: number;
  profile: string;
  table: string;
};

export type RowDraft = {
  valueOverrides?: Record<string, ValueOverrideEntry> | null;
  values: Record<string, string>;
  baselineValues: Record<string, string>;
  rowRevision: Int64;
  stickyValues: Record<string, string>;
  lastRowValues: Record<string, string>;
  companyQueries: Record<string, string>;
  createOperation: desktop_record.SaveOperation | null;
  duplicateSource?: desktop_record_duplicate.DuplicateSource | null;
};

export type RowDraftInput = {
  valueOverrides?: Record<string, ValueOverrideEntryInput> | null;
  values: Record<string, string>;
  baselineValues: Record<string, string>;
  rowRevision: Int64;
  stickyValues: Record<string, string>;
  lastRowValues: Record<string, string>;
  companyQueries: Record<string, string>;
  createOperation?: desktop_record.SaveOperation | null;
  duplicateSource?: desktop_record_duplicate.DuplicateSourceInput | null;
};

export type RowKey = {
  kind: "record";
  id: Int64;
} | { kind: "new" };

export type SharedTab = {
  key: number;
  members: number[];
};

export type StoredMode = "manual" | "automatic";

export type Tab = {
  kind: "buffer";
  key: number;
} | {
  kind: "kept";
  key: number;
  row: RowKey;
};

export type TabScope = "all" | "focusedPane";

export type ValueIntent = "omitted" | "automatic" | "manual" | "reset";

export type ValueOverrideEntry = {
  intent: ValueIntent;
  baseline: StoredMode;
  expected?: string | null;
  actual?: string | null;
  overriddenAt?: string | null;
  overriddenBy?: string | null;
  liveExpected?: string | null;
  savedExpected?: string | null;
  given?: boolean | null;
};

export type ValueOverrideEntryInput = {
  intent: ValueIntent;
  baseline: StoredMode;
  expected?: string | null;
  actual?: string | null;
  overriddenAt?: string | null;
  overriddenBy?: string | null;
  liveExpected?: string | null;
  savedExpected?: string | null;
  given?: boolean | null;
};
