import { translate as tr } from "@/i18n";
import type { ReceivedDocument } from "../api";
import { documentName } from "./ReceivedLine";
import { invoiceRoute } from "./state";

export function receivedWay() {
  return [{ label: tr("postman-received"), to: "/einvoicing" }] as const;
}

export function invoiceWay(document: ReceivedDocument) {
  return [
    ...receivedWay(),
    { label: documentName(document), to: invoiceRoute(document) },
  ] as const;
}
