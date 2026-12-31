import { connectionOutage } from "@/shared/api/transport";
import { protectionApi } from "./api";
import { askProtection } from "./questions";
import { sendSave, type Save } from "./retry";
import { RecordViews } from "./views";

export const recordViews = new RecordViews(protectionApi.relock);

/** Before signing out. Without a connection the time limit locks the records again. */
export async function leaveRecords() {
  if (!connectionOutage.active()) await recordViews.leaveAll();
}

export function recoverSave<T>(save: Save, send: () => Promise<T>) {
  return sendSave(save, send, recordViews, askProtection);
}
