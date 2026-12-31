import type { TextSourceTable } from "@/documents/lib/invoiceHydration";
import { invoiceTableRole, type InvoiceTables } from "@/modules/einvoicing/printed/tables";
import { ManagedTableKind, parseManagedTableKind } from "@/shared/utils/protocolEnums";

/** The tables of a profile as a template sees them. `issued` names the shared invoice tables. */
export function templateSourceTables(details: { tables?: any[] }, profile: string, issued?: InvoiceTables): TextSourceTable[] {
  return (details.tables ?? []).map(candidate => {
    const owner = candidate.owner_link_column ?? candidate.ownerLinkColumn;
    return {
      name: String(candidate.name),
      profileName: candidate.profile_name || (candidate.global ? "global" : profile),
      linkOnly: parseManagedTableKind(candidate.table_kind ?? candidate.tableKind) !== ManagedTableKind.Dynamic,
      issued: issued && invoiceTableRole(issued, candidate.profile_name, candidate.name),
      ...(owner ? { ownerLink: String(owner) } : {}),
      rowDisplay: candidate.row_display_columns ?? [],
      columns: (candidate.columns ?? []).filter((column: any) => !column.child_reference)
        .map((column: any) => ({ name: String(column.name), fieldType: String(column.field_type ?? column.fieldType ?? "text"), linkTarget: column.link_target ?? undefined, linkedValue: column.linked_value ?? undefined,
          ...(column.row_currency ? { currency: { column: column.row_currency.column || "currency" } } : column.currency ? { currency: { code: String(column.currency) } } : {}) })),
    };
  });
}
