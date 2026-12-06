export const SALES_MODULE = "sales";
export const DocumentKind = { Quote: 1, Order: 2 } as const;
export type DocumentKind = typeof DocumentKind[keyof typeof DocumentKind];
export type SaleState = "draft" | "sent" | "accepted" | "confirmed" | "cancelled";
export type Binding = { table_id: string; state_column_id: string; customer_column_id: string; total_column_id: string; kind: DocumentKind; line_link_column_ids: string[] };
export type Column = { id: string; name: string; field_type: string; linked_table_id: string; required: boolean; required_by: string[]; calculated: boolean; currency: string };
export type Table = { id: string; name: string; columns: Column[] };
export const CONFIGURATION_TABLES = ["sales_rules", "sales_line_rules"] as const;
export type Setup = { enabled: boolean; bindings: Binding[]; tables: Table[]; configuration_tables: string[] };
const id = (value: unknown): value is string => typeof value === "string" && /^[1-9]\d*$/.test(value);
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
export function parseBinding(value: unknown): Binding {
  if (!object(value) || !id(value.table_id) || !id(value.state_column_id) || !id(value.customer_column_id) || !id(value.total_column_id)
    || ![1, 2].includes(value.kind as number) || !Array.isArray(value.line_link_column_ids)
    || !value.line_link_column_ids.every(id) || new Set(value.line_link_column_ids).size !== value.line_link_column_ids.length) throw new Error("Invalid Sales binding");
  return value as Binding;
}
export function parseSetup(value: unknown): Setup {
  if (!object(value) || typeof value.enabled !== "boolean" || !Array.isArray(value.bindings) || !Array.isArray(value.tables)
    || !Array.isArray(value.configuration_tables) || !value.configuration_tables.every(name => CONFIGURATION_TABLES.includes(name))) throw new Error("Invalid Sales setup");
  value.bindings.forEach(parseBinding);
  for (const table of value.tables) {
    if (!object(table) || !id(table.id) || typeof table.name !== "string" || !Array.isArray(table.columns)) throw new Error("Invalid Sales table");
    for (const column of table.columns) {
      if (!object(column) || !id(column.id) || typeof column.name !== "string" || typeof column.field_type !== "string"
        || typeof column.required !== "boolean" || typeof column.calculated !== "boolean" || typeof column.currency !== "string"
        || (column.linked_table_id !== "" && !id(column.linked_table_id))) throw new Error("Invalid Sales column");
    }
  }
  return value as Setup;
}
export type BusinessSetupIssue = "sales-customer-missing" | "sales-customer-required" | "sales-total-missing";
export function businessSetupIssues(binding: Binding, table: Table): BusinessSetupIssue[] {
  const issues: BusinessSetupIssue[] = [];
  const customer = table.columns.find(column => column.id === binding.customer_column_id);
  const total = table.columns.find(column => column.id === binding.total_column_id);
  if (!customer?.linked_table_id) issues.push("sales-customer-missing");
  else if (!customer.required) issues.push("sales-customer-required");
  if (total?.field_type.toLowerCase() !== "money" || !total.currency) issues.push("sales-total-missing");
  return issues;
}
export function businessSetupWarnings(binding: Binding, table: Table): "sales-total-calculation-warning"[] {
  const total = table.columns.find(column => column.id === binding.total_column_id);
  return total?.field_type.toLowerCase() === "money" && !!total.currency && !total.calculated ? ["sales-total-calculation-warning"] : [];
}
export function transitions(kind: DocumentKind, state: string): SaleState[] {
  if (kind === DocumentKind.Quote) {
    if (state === "draft") return ["sent", "cancelled"];
    if (state === "sent") return ["draft", "accepted", "cancelled"];
  }
  if (kind === DocumentKind.Order) {
    if (state === "draft") return ["confirmed", "cancelled"];
    if (state === "confirmed") return ["cancelled"];
  }
  return [];
}
