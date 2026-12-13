import { create } from "zustand";
import {
  readRecordInspectorPreference,
  readRecordViewPreference,
  resolveInitialInspectorOpen,
  writeRecordInspectorPreference,
  writeRecordViewPreference,
  type RecordViewPreference,
} from "@/records/lib/recordViewPreference";
import {
  readDataMenuExpandedPreference,
  readPinnedLinkFields,
  removePinnedLinkFieldFromList,
  togglePinnedLinkFieldInList,
  writeDataMenuExpandedPreference,
  writePinnedLinkFields,
  type PinnedLinkFieldsByTable,
} from "@/records/lib/recordDataMenuPreference";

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
  /** Whether the desktop bottom-right Data Menu is expanded. Default: true. */
  dataMenuExpanded: boolean;
  /** Per-table pinned linked-record fields shown persistently in the Data Menu. */
  pinnedLinkFields: PinnedLinkFieldsByTable;
  setPreferredView: (view: RecordViewPreference) => void;
  setInspectorOpen: (open: boolean | ((current: boolean) => boolean)) => void;
  toggleInspector: () => void;
  setDataMenuExpanded: (expanded: boolean | ((current: boolean) => boolean)) => void;
  toggleDataMenuExpanded: () => void;
  togglePinnedLinkField: (tableKey: string, linkColumn: string, sourceColumn: string) => void;
  unpinLinkField: (tableKey: string, linkColumn: string, sourceColumn: string) => void;
};

const initialPhone = typeof window !== "undefined" && !!window.matchMedia?.(RECORD_PHONE_MEDIA).matches;
const initialView: RecordViewPreference = readRecordViewPreference() ?? "form";
const initialInspectorOpen = resolveInitialInspectorOpen({
  stored: readRecordInspectorPreference(),
  isPhone: initialPhone,
});
const initialDataMenuExpanded = readDataMenuExpandedPreference() ?? true;
const initialPinnedLinkFields = readPinnedLinkFields();

export const useRecordLayout = create<RecordLayoutState>((set) => ({
  viewMode: initialView,
  lastFormView: initialView === "split" ? "split" : "form",
  viewRevision: 0,
  inspectorOpen: initialInspectorOpen,
  dataMenuExpanded: initialDataMenuExpanded,
  pinnedLinkFields: initialPinnedLinkFields,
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
  setDataMenuExpanded: (expanded) =>
    set((state) => {
      const next = typeof expanded === "function" ? expanded(state.dataMenuExpanded) : expanded;
      if (next === state.dataMenuExpanded) return state;
      writeDataMenuExpandedPreference(next);
      return { dataMenuExpanded: next };
    }),
  toggleDataMenuExpanded: () =>
    set((state) => {
      const next = !state.dataMenuExpanded;
      writeDataMenuExpandedPreference(next);
      return { dataMenuExpanded: next };
    }),
  togglePinnedLinkField: (tableKey, linkColumn, sourceColumn) =>
    set((state) => {
      const nextList = togglePinnedLinkFieldInList(state.pinnedLinkFields[tableKey], linkColumn, sourceColumn);
      const nextMap = { ...state.pinnedLinkFields };
      if (nextList.length > 0) nextMap[tableKey] = nextList;
      else delete nextMap[tableKey];
      writePinnedLinkFields(nextMap);
      return { pinnedLinkFields: nextMap };
    }),
  unpinLinkField: (tableKey, linkColumn, sourceColumn) =>
    set((state) => {
      const nextList = removePinnedLinkFieldFromList(state.pinnedLinkFields[tableKey], linkColumn, sourceColumn);
      const nextMap = { ...state.pinnedLinkFields };
      if (nextList.length > 0) nextMap[tableKey] = nextList;
      else delete nextMap[tableKey];
      writePinnedLinkFields(nextMap);
      return { pinnedLinkFields: nextMap };
    }),
}));
