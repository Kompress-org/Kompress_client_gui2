import { permitsTable, type Permission } from "../../../auth/authz.ts";
import { invoiceTable } from "./setup.ts";

// Access to an invoice covers its lines, VAT, payments, references and
// adjustments. The parties are a table of their own.
export function canCreateInvoice(permissions: Permission[], profile: string) {
  return [invoiceTable, "einvoice_parties"].every(table => permitsTable(permissions, profile, table, "insert"));
}
