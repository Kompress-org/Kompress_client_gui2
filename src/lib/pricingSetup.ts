import type { PricingCatalogColumn, PricingCatalogTable } from "./pricing.ts";

export type SetupColumn = { id: string; label: string; target: string | null };
export type SetupDate = { value: string; label: string; via: string | null; column: string };
export type SaleChoices = { items: SetupColumn[]; customers: SetupColumn[]; quantities: SetupColumn[]; prices: SetupColumn[]; dates: SetupDate[] };

export const MissingPrice = { AllowManual: "allow_manual", RequireMatch: "require_match" } as const;
export type MissingPrice = typeof MissingPrice[keyof typeof MissingPrice];
export const ManualPrice = { Allowed: "allowed", Forbidden: "forbidden" } as const;
export type ManualPrice = typeof ManualPrice[keyof typeof ManualPrice];

const QUANTITY_TYPES = new Set(["numeric", "int", "bigint"]);

export function linkTarget(column: PricingCatalogColumn): string | null {
  const match = /^link\((.+)\)$/.exec(column.logical_type);
  return match ? match[1] : null;
}

function plain(column: PricingCatalogColumn): SetupColumn {
  return { id: column.id, label: column.name, target: linkTarget(column) };
}

/** Sale tables are those that can hold a priced line: an item link, a quantity and a money column. */
export function saleTables(tables: readonly PricingCatalogTable[]): PricingCatalogTable[] {
  return tables.filter((table) => !table.global && table.columns.some((column) => column.logical_type === "money")
    && table.columns.some((column) => QUANTITY_TYPES.has(column.logical_type))
    && table.columns.some((column) => linkTarget(column) !== null));
}

export function saleChoices(table: PricingCatalogTable, tables: readonly PricingCatalogTable[]): SaleChoices {
  const links = table.columns.filter((column) => linkTarget(column) !== null);
  const dates: SetupDate[] = table.columns.filter((column) => column.logical_type === "date")
    .map((column) => ({ value: `:${column.id}`, label: column.name, via: null, column: column.id }));
  for (const link of links) {
    const target = tables.find((candidate) => candidate.table_name === linkTarget(link));
    for (const column of target?.columns.filter((column) => column.logical_type === "date") ?? []) {
      dates.push({ value: `${link.id}:${column.id}`, label: `${link.name} → ${column.name}`, via: link.id, column: column.id });
    }
  }
  return {
    items: links.map(plain),
    customers: links.map(plain),
    quantities: table.columns.filter((column) => QUANTITY_TYPES.has(column.logical_type)).map(plain),
    prices: table.columns.filter((column) => column.logical_type === "money").map(plain),
    dates,
  };
}

/** The only candidate, or "" when the user has to choose. */
export function onlyChoice(choices: readonly { id: string }[]): string {
  return choices.length === 1 ? choices[0].id : "";
}

export type PricingSetupForm = {
  saleTable: PricingCatalogTable;
  item: string; customer: string; quantity: string; price: string; date: SetupDate;
  listName: string; missing: MissingPrice; manual: ManualPrice; requireReason: boolean;
};

export function setupIssue(form: Partial<Omit<PricingSetupForm, "saleTable">> & { saleTable?: PricingCatalogTable }): string | null {
  if (!form.saleTable) return "pricing-setup-need-table";
  if (!form.item) return "pricing-setup-need-item";
  if (!form.quantity) return "pricing-setup-need-quantity";
  if (!form.price) return "pricing-setup-need-price";
  if (!form.date) return "pricing-setup-need-date";
  if (form.customer && form.customer === form.item) return "pricing-setup-same-column";
  if (!form.listName?.trim()) return "pricing-setup-need-list";
  return null;
}

export function priceColumn(form: PricingSetupForm): PricingCatalogColumn {
  const column = form.saleTable.columns.find((candidate) => candidate.id === form.price);
  if (!column) throw new Error("pricing-setup-need-price");
  return column;
}

export function targetTableId(form: PricingSetupForm, tables: readonly PricingCatalogTable[], columnId: string): string {
  const column = form.saleTable.columns.find((candidate) => candidate.id === columnId);
  const target = column && linkTarget(column);
  const table = tables.find((candidate) => candidate.table_name === target);
  if (!table) throw new Error("pricing-setup-need-item");
  return table.id;
}

export const policyRow = (form: PricingSetupForm) => ({
  name: form.saleTable.table_name, selection_strategy: "customer_then_quantity", missing_price: form.missing,
  manual_price: form.manual, require_manual_reason: form.requireReason, rounding: "half_up",
});

export const listRow = (form: PricingSetupForm, sourceId: string) => ({ name: form.listName.trim(), source_id: sourceId, publication: "draft" });

export function bindingRow(form: PricingSetupForm, ids: { source: string; policy: string; list: string }) {
  return {
    name: form.saleTable.table_name, source_id: ids.source, policy_id: ids.policy, default_list_id: ids.list,
    sale_table_id: form.saleTable.id, item_column_id: form.item, quantity_column_id: form.quantity, price_column_id: form.price,
    date_column_id: form.date.column, ...(form.date.via ? { date_link_column_id: form.date.via } : {}),
    ...(form.customer ? { customer_column_id: form.customer } : {}), enabled: true,
  };
}
