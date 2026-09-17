import { useWorkspace } from "@/stores/app";
import type { AccountingRecordContext } from "./accountingWorkspace";

export function openAccountingRecords(profile: string, table: string, context: AccountingRecordContext, id?: string): boolean {
  const workspace = useWorkspace.getState();
  const opened = id ? workspace.openExactRecord(profile, table, id) : workspace.openRecordBuffer(profile, table, false, undefined, context);
  if (!opened) return false;
  const key = useWorkspace.getState().activeRecordBufferKey;
  workspace.updateRecordBuffer(key, { accountingContext: context });
  return true;
}
