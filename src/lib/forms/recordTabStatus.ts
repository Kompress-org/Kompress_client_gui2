export type RecordTabStatus = "clean" | "dirty" | "saving" | "error";

type RecordTabState = {
  dirty: boolean;
  saving: boolean;
  saveError: string;
};

export function recordTabStatus(state: RecordTabState): RecordTabStatus {
  if (state.saving) return "saving";
  if (state.saveError.trim()) return "error";
  if (state.dirty) return "dirty";
  return "clean";
}

export function recordTabCanClose(state: Pick<RecordTabState, "saving">): boolean {
  return !state.saving;
}
