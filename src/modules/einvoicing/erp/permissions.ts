import { permitsTable, type Permission } from "../../../auth/authz.ts";
import type { Invoice } from "./draft.ts";
import { invoiceTable, mappingTable } from "./setup.ts";

// The native importer skips empty groups. Do not require access to unused
// tables for a draft without payment instructions, references or adjustments.
export function canImportInvoice(permissions: Permission[], profile: string, draft?: Invoice) {
  const tables = [invoiceTable, "einvoice_parties", "einvoice_lines", "einvoice_vat"];
  if (draft?.references.length) tables.push("einvoice_references");
  if (draft?.payments.length) tables.push("einvoice_payments");
  if (draft?.adjustments.length) tables.push("einvoice_adjustments");
  if (draft?.lineAdjustments?.some(rows => rows.length)) tables.push("einvoice_line_adjustments");
  return permitsTable(permissions, profile, mappingTable, "read")
    && tables.every(table => permitsTable(permissions, profile, table, "read") && permitsTable(permissions, profile, table, "import"));
}
