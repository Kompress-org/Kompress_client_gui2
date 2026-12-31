import type { NavigateFunction } from "react-router-dom";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { navigationHistoryStore, sameNavigationTarget } from "@/workspace/navigationHistory";
import { useWorkspace } from "@/workspace/store";
import { openInProfile } from "./profileSwitch";

/** One step with the history arrows. Declining a question leaves the arrows, the profile and the page as they were. */
export async function stepHistory(direction: "back" | "forward", navigate: NavigateFunction): Promise<void> {
  const neighbour = () => navigationHistoryStore.getState()[direction === "back" ? "previousEntry" : "nextEntry"];
  const target = neighbour();
  if (!target) return;
  // The history can change while a question is open. The answer counts only for the entry it was asked about.
  const unchanged = () => sameNavigationTarget(neighbour(), target);
  const leave = async () => unchanged() && await confirmDiscardUnsavedChanges() && unchanged();

  if ("route" in target) {
    if (!await leave()) return;
    navigationHistoryStore.getState()[direction]();
    navigate(target.route, { state: { way: target.way } });
    return;
  }
  const { profile, table, recordId } = target;
  const opened = await openInProfile(profile, () => {
    const history = navigationHistoryStore.getState();
    const way = history[direction]()?.way;
    const workspace = useWorkspace.getState();
    return history.withoutRecording(() => recordId
      ? workspace.openExactRecord(profile, table, recordId, undefined, way)
      : workspace.openRecordBuffer(profile, table, !!way, undefined, undefined, way));
  }, leave);
  if (opened) navigate("/record");
}
