import { ScriptEnforcement } from "@/shared/utils/protocolEnums";
import { create } from "zustand";

export type LogicDraft = {
  targetColumn: string;
  script: string;
  description: string;
  displayEquation: string;
  enforcement: ScriptEnforcement;
  editingScriptId: number | null;
};

const emptyDraft: LogicDraft = { targetColumn: "", script: "", description: "", displayEquation: "", enforcement: ScriptEnforcement.Strict, editingScriptId: null };
type Scope = { selectedTable: string; drafts: Record<string, LogicDraft> };

export const useLogicDrafts = create<{
  scopes: Record<string, Scope>;
  selectTable: (scope: string, table: string) => void;
  updateDraft: (scope: string, table: string, update: (draft: LogicDraft) => LogicDraft) => void;
}>((set) => ({
  scopes: {},
  selectTable: (scope, table) => set((state) => ({
    scopes: { ...state.scopes, [scope]: { selectedTable: table, drafts: state.scopes[scope]?.drafts ?? {} } },
  })),
  updateDraft: (scope, table, update) => set((state) => {
    const previous = state.scopes[scope];
    return { scopes: { ...state.scopes, [scope]: {
      selectedTable: previous?.selectedTable ?? table,
      drafts: { ...previous?.drafts, [table]: update(previous?.drafts[table] ?? emptyDraft) },
    } } };
  }),
}));

export function logicDraft(scope: string, table: string): LogicDraft {
  return useLogicDrafts.getState().scopes[scope]?.drafts[table] ?? emptyDraft;
}
