import { useCallback, type SetStateAction } from "react";
import { create } from "zustand";
import type { ImportContractChange, ImportDateFormat, ImportInspection, ImportLinkMatch, ImportPreview, ImportProgress, ImportRowOrder } from "./api";

type ImportDraft = {
  profile: string;
  table: string;
  csvData: string;
  fileName: string;
  dateFormat: ImportDateFormat;
  rowOrder: ImportRowOrder;
  inspection: ImportInspection | null;
  /** Set once the table is no longer the one the columns were read from. Only reading them again clears it. */
  contractChange: ImportContractChange | null;
  mapping: Record<string, number | null>;
  expandedDestinations: Record<string, boolean>;
  defaults: Record<string, string>;
  defaultChoices: Record<string, string[]>;
  linkMatches: Record<string, ImportLinkMatch>;
  selectedSources: Set<number>;
  selectionAnchor: number | null;
  preview: (ImportPreview & { existingRows: number }) | null;
  progress: ImportProgress | null;
  /** The draft the running import was started from. */
  startedFrom: string;
  csvOpen: boolean;
  preparedCsvOpen: boolean;
};

const noFile = {
  csvData: "",
  fileName: "",
  rowOrder: { kind: "file" },
  inspection: null,
  contractChange: null,
  mapping: {},
  expandedDestinations: {},
  defaults: {},
  defaultChoices: {},
  linkMatches: {},
  selectedSources: new Set<number>(),
  selectionAnchor: null,
  preview: null,
} satisfies Partial<ImportDraft>;

const emptyDraft: ImportDraft = {
  profile: "",
  table: "",
  dateFormat: "yyyy-mm-dd",
  ...noFile,
  progress: null,
  startedFrom: "",
  csvOpen: false,
  preparedCsvOpen: false,
};

export const useImportDrafts = create<{
  drafts: Record<string, ImportDraft>;
  setField: <K extends keyof ImportDraft>(scope: string, field: K, value: SetStateAction<ImportDraft[K]>) => void;
  /** After the file was imported. The chosen table stays. */
  clearFile: (scope: string) => void;
  /** A file chosen before any table is not tied to a profile yet, so it goes along to the next one. */
  takeFile: (from: string, to: string) => void;
}>((set) => ({
  drafts: {},
  setField: (scope, field, value) => set((state) => {
    const draft = state.drafts[scope] ?? emptyDraft;
    const next = typeof value === "function" ? value(draft[field]) : value;
    return { drafts: { ...state.drafts, [scope]: { ...draft, [field]: next } } };
  }),
  clearFile: (scope) => set((state) => state.drafts[scope]
    ? { drafts: { ...state.drafts, [scope]: { ...state.drafts[scope], ...noFile } } } : state),
  takeFile: (from, to) => set((state) => {
    const source = state.drafts[from];
    const target = state.drafts[to] ?? emptyDraft;
    if (!source?.csvData || source.table || target.csvData || target.table) return state;
    const { csvData, fileName, dateFormat } = source;
    return { drafts: { ...state.drafts, [to]: { ...target, csvData, fileName, dateFormat } } };
  }),
}));

export function useImportDraftField<K extends keyof ImportDraft>(scope: string, field: K) {
  const value = useImportDrafts((state) => (state.drafts[scope] ?? emptyDraft)[field]);
  const setValue = useCallback((next: SetStateAction<ImportDraft[K]>) => {
    useImportDrafts.getState().setField(scope, field, next);
  }, [scope, field]);
  return [value, setValue] as const;
}
