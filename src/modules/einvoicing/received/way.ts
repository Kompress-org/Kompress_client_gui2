import { translate as tr } from "@/i18n";
import type { ReceivedDocument } from "../api";
import { documentName } from "./ReceivedLine";
import { invoiceRoute } from "./state";

export function invoiceWay(document: ReceivedDocument) {
  return [
    { label: tr("postman-received"), to: "/einvoicing" },
    { label: documentName(document), to: invoiceRoute(document) },
  ] as const;
}
