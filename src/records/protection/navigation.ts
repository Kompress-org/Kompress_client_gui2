import { useWorkspace } from "@/workspace/store";
import { canOpenRecord, openInProfile } from "@/workspace/profile_switch/profileSwitch";
import type { ProtectedRecord } from "./model";

/** Calls `opened` unless the person decides to stay in their profile. */
export async function openRecord({ profile, table, id }: ProtectedRecord, opened: () => void) {
  if (!canOpenRecord(profile, table, id)) throw { i18n_key: "msg-cannot-open-the-selected-record" };
  if (await openInProfile(profile, () => useWorkspace.getState().openExactRecord(profile, table, id))) opened();
}
