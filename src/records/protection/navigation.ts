import { useWorkspace } from "@/workspace/store";
import type { ProtectedRecord } from "./model";

export function openRecord(target: ProtectedRecord) {
  const workspace = useWorkspace.getState();
  if (target.profile !== "global") workspace.setSelectedProfile(target.profile);
  return workspace.openExactRecord(target.profile, target.table, target.id);
}
