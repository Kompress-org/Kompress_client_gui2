import { toast } from "sonner";
import { translateError } from "@/i18n";
import { protectionApi } from "./api";
import { askProtection } from "./questions";
import { sendSave, type Save } from "./retry";
import { RecordViews } from "./views";

export const recordViews = new RecordViews(protectionApi.relock, error => toast.error(translateError(error)));

export function recoverSave<T>(save: Save, send: () => Promise<T>) {
  return sendSave(save, send, recordViews, askProtection);
}
