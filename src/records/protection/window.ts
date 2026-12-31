import { useAuth } from "@/auth/store";
import { connectionOutage } from "@/shared/api/transport";
import { protectionApi } from "./api";
import { askProtection } from "./questions";
import { sendSave, type Save } from "./retry";
import { RecordViews } from "./views";

// A session that ended closes every view. Then the time limit locks the records again.
export const recordViews = new RecordViews(async (record, unlockId) => {
  if (useAuth.getState().authenticated) await protectionApi.relock(record, unlockId);
});

/** Before signing out. Without a connection there is nobody to ask. */
export async function leaveRecords() {
  if (!connectionOutage.active()) await recordViews.leaveAll();
}

export function recoverSave<T>(save: Save, send: () => Promise<T>) {
  return sendSave(save, send, recordViews, askProtection);
}
