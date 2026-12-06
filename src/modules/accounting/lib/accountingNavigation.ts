import { useWorkspace } from "@/workspace/store";
import type { AccountingRecordContext } from "./accountingWorkspace";

export function openAccountingRecords(profile: string, table: string, context: AccountingRecordContext, id?: string): boolean {
  const workspace = useWorkspace.getState();
  return id ? workspace.openExactRecord(profile, table, id, undefined, context) : workspace.openRecordBuffer(profile, table, false, undefined, context);
}
