import { toast } from "sonner";
import { translateError } from "@/i18n";
import { protectionApi } from "./api";
import { RecordViews } from "./views";

export const recordViews = new RecordViews(protectionApi.relock, error => toast.error(translateError(error)));
