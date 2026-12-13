import { create } from "zustand";
import {
  readPinnedLinkFields,
  readRecordInspectorPreference,
  readRecordViewPreference,
  resolveInitialInspectorOpen,
  writePinnedLinkFields,
  writeRecordInspectorPreference,
  writeRecordViewPreference,
  type PinnedLinkFieldsByTable,
  type RecordViewPreference,
} from "@/records/lib/recordViewPreference";

const RECORD_PHONE_MEDIA = "(max-width: 47.9375rem), (max-width: 59.9375rem) and (max-height: 30rem) and (pointer: coarse)";

export type RecordLayoutState = {
  /** User-chosen record view mode synced across all record tabs. Default: "form". */
  viewMode: RecordViewPreference;
  /** Most recent non-grid view ("form" or "split") so returning from grid restores it. */
  lastFormView: "form" | "split";
  /** Monotonic revision bumped whenever the user switches view mode. */
  viewRevision: number;
  /** User-chosen inspector open state synced across all record tabs. Default: false (collapsed). */
  inspectorOpen: boolean;
  /** Per-table pinned linked-record columns shown in the bottom-right corner strip. */
  pinnedLinkFields: PinnedLinkFieldsByTable;
  setPreferredView: (view: RecordViewPreference) => void;
  setInspectorOpen: (open: boolean | ((current: boolean) => boolean)) => void;
  toggleInspector: () => void;
  togglePinnedLinkField: (tableKey: string, linkColumn: string, sourceColumn: string) => void;
};

const initialPhone = typeof window !== "undefined" && !!window.matchMedia?.(RECORD_PHONE_MEDIA).matches;
const initialView: RecordViewPreference = readRecordViewPreference() ?? "form";
const initialInspectorOpen = resolveInitialInspectorOpen({
  stored: readRecordInspectorPreference(),
  isPhone: initialPhone,
});

export const useRecordLayout = create<RecordLayoutState>((set) => ({
  viewMode: initialView,
  lastFormView: initialView === "split" ? "split" : "form",
  viewRevision: 0,
  inspectorOpen: initialInspectorOpen,
  pinnedLinkFields: readPinnedLinkFields(),
  setPreferredView: (view) =>
    set((state) => {
      writeRecordViewPreference(view);
      return {
        viewMode: view,
        lastFormView: view === "grid" ? state.lastFormView : view,
        viewRevision: state.viewRevision + 1,
      };
    }),
  setInspectorOpen: (open) =>
    set((state) => {
      const next = typeof open === "function" ? open(state.inspectorOpen) : open;
      if (next === state.inspectorOpen) return state;
      writeRecordInspectorPreference(next);
      return { inspectorOpen: next };
    }),
  toggleInspector: () =>
    set((state) => {
      const next = !state.inspectorOpen;
      writeRecordInspectorPreference(next);
      return { inspectorOpen: next };
    }),
  togglePinnedLinkField: (tableKey, linkColumn, sourceColumn) =>
    set((state) => {
      const current = state.pinnedLinkFields[tableKey] ?? [];
      const exists = current.some((p) => p.linkColumn === linkColumn && p.sourceColumn === sourceColumn);
      const nextList = exists
        ? current.filter((p) => !(p.linkColumn === linkColumn && p.sourceColumn === sourceColumn))
        : [...current, { linkColumn, sourceColumn }];
      const nextMap = { ...state.pinnedLinkFields };
      if (nextList.length > 0) nextMap[tableKey] = nextList;
      else delete nextMap[tableKey];
      writePinnedLinkFields(nextMap);
      return { pinnedLinkFields: nextMap };
    }),
}));
