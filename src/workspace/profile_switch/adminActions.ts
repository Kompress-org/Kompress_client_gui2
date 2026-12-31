import type { NavigateFunction } from "react-router-dom";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { useWorkspace } from "@/workspace/store";
import { canOpenRecord, openInProfile, switchProfile, switchRecordProfile } from "./profileSwitch";

/** Admin can show another profile than the selected one. Its buttons act on what it shows, so they ask before they switch. */
type ShownTable = { ownerProfile: string; name: string };

export async function openShownTable({ ownerProfile, name }: ShownTable, navigate: NavigateFunction): Promise<void> {
  if (!canOpenRecord(ownerProfile, name)) return;
  const open = () => useWorkspace.getState().openRecordBuffer(ownerProfile, name);
  if (await openInProfile(ownerProfile, open, confirmDiscardUnsavedChanges)) navigate("/record");
}

/** Opens a tool that works on the selected table, such as Import or Logic. */
export async function openTableTool(route: string, { ownerProfile, name }: ShownTable, navigate: NavigateFunction): Promise<void> {
  if (!await switchRecordProfile(ownerProfile, confirmDiscardUnsavedChanges)) return;
  const workspace = useWorkspace.getState();
  if (workspace.selectedTable !== name || workspace.selectedProfileForTable !== ownerProfile) workspace.setSelectedTable(name, ownerProfile);
  navigate(route);
}

/** Search covers the selected profile together with the shared tables, so shared tables need no switch once one is selected. */
export async function searchShownProfile(profile: string, navigate: NavigateFunction): Promise<void> {
  const change = useWorkspace.getState().selectedProfile ? switchRecordProfile : switchProfile;
  if (profile && !await change(profile, confirmDiscardUnsavedChanges)) return;
  navigate("/record?search=1");
}
