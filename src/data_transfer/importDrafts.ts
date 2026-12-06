import { useCallback, type SetStateAction } from "react";
import { create } from "zustand";
import type { ImportDateFormat, ImportInspection, ImportLinkMatch, ImportPreview, ImportProgress, ImportRowOrder } from "../api/tauri";

type ImportDraft = {
  profile: string;
  table: string;
  csvData: string;
  fileName: string;
  dateFormat: ImportDateFormat;
  rowOrder: ImportRowOrder;
  inspection: ImportInspection | null;
  mapping: Record<string, number | null>;
  expandedDestinations: Record<string, boolean>;
  defaults: Record<string, string>;
  defaultChoices: Record<string, string[]>;
  linkMatches: Record<string, ImportLinkMatch>;
  selectedSources: Set<number>;
  selectionAnchor: number | null;
  preview: (ImportPreview & { existingRows: number }) | null;
  progress: ImportProgress | null;
  csvOpen: boolean;
  preparedCsvOpen: boolean;
};

const emptyDraft: ImportDraft = {
  profile: "",
  table: "",
  csvData: "",
  fileName: "",
  dateFormat: "yyyy-mm-dd",
  rowOrder: { kind: "file" },
  inspection: null,
  mapping: {},
  expandedDestinations: {},
  defaults: {},
  defaultChoices: {},
  linkMatches: {},
  selectedSources: new Set(),
  selectionAnchor: null,
  preview: null,
  progress: null,
  csvOpen: false,
  preparedCsvOpen: false,
};

export const useImportDrafts = create<{
  drafts: Record<string, ImportDraft>;
  setField: <K extends keyof ImportDraft>(scope: string, field: K, value: SetStateAction<ImportDraft[K]>) => void;
}>((set) => ({
  drafts: {},
  setField: (scope, field, value) => set((state) => {
    const draft = state.drafts[scope] ?? emptyDraft;
    const next = typeof value === "function" ? value(draft[field]) : value;
    return { drafts: { ...state.drafts, [scope]: { ...draft, [field]: next } } };
  }),
}));

export function useImportDraftField<K extends keyof ImportDraft>(scope: string, field: K) {
  const value = useImportDrafts((state) => (state.drafts[scope] ?? emptyDraft)[field]);
  const setValue = useCallback((next: SetStateAction<ImportDraft[K]>) => {
    useImportDrafts.getState().setField(scope, field, next);
  }, [scope, field]);
  return [value, setValue] as const;
}
