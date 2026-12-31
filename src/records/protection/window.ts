import { currentGeneration, isCurrentGeneration } from "@/connection_management/context";
import { askProtection } from "./questions";
import { retryRefusal, type Save } from "./retry";
import { toast } from "sonner";
import { translateError } from "@/i18n";
import { protectionApi } from "./api";
import { RecordViews } from "./views";

export const recordViews = new RecordViews(protectionApi.relock, error => toast.error(translateError(error)));

export function recoverSave<T>(save: Save, send: () => Promise<T>) {
  const generation = currentGeneration();
  return recordViews.during(send().catch(error => retryRefusal(error, save, send, async prompt => {
    if (!isCurrentGeneration(generation)) throw error;
    const answer = await askProtection(prompt);
    if (!isCurrentGeneration(generation)) throw error;
    return answer;
  })));
}
