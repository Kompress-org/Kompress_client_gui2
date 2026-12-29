import { translate as tr } from "@/i18n";
import { ReceivedKind } from "../../api";

/** The columns of the shipped received tables that the shipped connections put beside the person's own ones. */
const shipped = new Map([
  ["Number", "received-source-number"], ["Seller name", "received-source-seller"], ["Seller registration id", "received-source-company-id"],
  ["Seller electronic address", "received-source-address"], ["VAT rate", "received-source-vat-rate"], ["Taxable amount", "received-source-base"],
  ["Tax amount", "received-source-vat"], ["Item", "received-source-item"], ["Quantity", "received-source-quantity"], ["Unit", "received-source-unit"],
  ["Line amount", "received-source-amount"], ["Original invoice number", "received-source-original"], ["Original issue date", "received-source-original-date"],
]);

/** A readable name for a shipped column. One that a person renamed or added keeps its own. */
export function sourceName(column: string, kind: ReceivedKind) {
  const key = shipped.get(column);
  return key ? tr(key, { kind: kind === ReceivedKind.CreditNote ? "credit" : "invoice" }) : column;
}
export const shippedColumns = [...shipped.keys()];
