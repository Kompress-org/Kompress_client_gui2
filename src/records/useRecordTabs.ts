import { useRef } from "react";
import { useWorkspace, type RecordBuffer } from "@/workspace/store";

function sameTab(before: RecordBuffer, now: RecordBuffer) {
  const names = Object.keys(now) as (keyof RecordBuffer)[];
  return names.length === Object.keys(before).length && names.every((name) => name === "label" || Object.is(before[name], now[name]));
}

/** The open tabs. A tab's label follows every typed letter, but only the breadcrumbs show it, so a new label alone changes nothing here. */
export function useRecordTabs(): RecordBuffer[] {
  const shown = useRef<RecordBuffer[]>([]);
  return useWorkspace(({ recordBuffers }) => {
    if (recordBuffers.length !== shown.current.length || !recordBuffers.every((buffer, index) => sameTab(shown.current[index], buffer))) shown.current = recordBuffers;
    return shown.current;
  });
}

/** Tabs are still on their way and the profile has none open yet. With a tab on screen nothing waits for them. */
export const useNoTabYet = () => useWorkspace((state) => state.buffersPending > 0
  && !state.recordBuffers.some((buffer) => buffer.profile === "global" || buffer.profile === state.selectedProfile));
