import { create } from "zustand";
import {
  readDataMenus,
  readRecordInspectorPreference,
  readRecordViewPreference,
  resolveInitialInspectorOpen,
  writeDataMenus,
  writeRecordInspectorPreference,
  writeRecordViewPreference,
  type DataMenuPreference,
  type DataMenuPreferences,
  type RecordViewPreference,
} from "@/records/lib/recordViewPreference";

export const RECORD_PHONE_MEDIA = "(max-width: 47.9375rem), (max-width: 59.9375rem) and (max-height: 30rem) and (pointer: coarse)";

export type RecordLayoutState = {
  /** Only exclude a sibling from tab cycling while both panes fit on screen. */
  tabScope: "all" | "focusedPane";
  /** User-chosen record view mode synced across all record tabs. Default: "form". */
  viewMode: RecordViewPreference;
  /** Most recent non-grid view ("form" or "split") so returning from grid restores it. */
  lastFormView: "form" | "split";
  /** Monotonic revision bumped whenever the user switches view mode. */
  viewRevision: number;
  /** User-chosen inspector open state synced across all record tabs. Default: false (collapsed). */
  inspectorOpen: boolean;
  dataMenus: DataMenuPreferences;
  setPreferredView: (view: RecordViewPreference) => void;
  setInspectorOpen: (open: boolean | ((current: boolean) => boolean)) => void;
  toggleInspector: () => void;
  setDataMenu: (key: string, preference: DataMenuPreference | undefined) => void;
};

const initialPhone = typeof window !== "undefined" && !!window.matchMedia?.(RECORD_PHONE_MEDIA).matches;
const initialView: RecordViewPreference = readRecordViewPreference() ?? "form";
const initialInspectorOpen = resolveInitialInspectorOpen({
  stored: readRecordInspectorPreference(),
  isPhone: initialPhone,
});

export const useRecordLayout = create<RecordLayoutState>((set) => ({
  tabScope: "all",
  viewMode: initialView,
  lastFormView: initialView === "split" ? "split" : "form",
  viewRevision: 0,
  inspectorOpen: initialInspectorOpen,
  dataMenus: readDataMenus(),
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
  setDataMenu: (key, preference) =>
    set((state) => {
      const dataMenus = { ...state.dataMenus };
      if (preference) dataMenus[key] = preference;
      else delete dataMenus[key];
      writeDataMenus(dataMenus);
      return { dataMenus };
    }),
}));
