import { normalizeRecordId } from "../../records/lib/openExactRecord.ts";
import type { LinkMode } from "./linkMode.ts";
import type { AccountingDefinition, ExchangeRateDefinition, LedgerPostingDefinition, LinkedValueDefinition, RowCurrencyDefinition } from "@/tables/api";

export type PhysicalColumn = {
  column_id: string;
  name: string;
  field_type: string;
  link_mode?: LinkMode;
  generated_from: string;
  linked_value?: LinkedValueDefinition;
  system: boolean;
  removable: boolean;
};

export type NewPhysicalColumn = {
  link_conditions?: import("../api").LinkCondition[];
  name: string;
  field_type: string;
  link_mode?: LinkMode;
  linked_value: LinkedValueDefinition | null;
  indexed: boolean;
  quantity_ledger: boolean;
  allow_negative_balance?: boolean;
  boolean_ledger: 0 | 1 | 2;
  required: boolean;
  unique: boolean;
  rounded: boolean;
  currency: string;
  row_currency?: RowCurrencyDefinition | null;
  accounting?: AccountingDefinition | null;
  exchange_rate?: ExchangeRateDefinition | null;
  ledger_postings?: LedgerPostingDefinition[];
  /** UI only: "Push to ledger" was ticked; the ledgers are chosen on the staged column. */
  pushes?: boolean;
};

export type PhysicalEntry =
  | { kind: "existing"; key: string; column: PhysicalColumn }
  | { kind: "new"; key: string; column: NewPhysicalColumn };

export function physicalRoot(column: PhysicalColumn, columns: PhysicalColumn[]): PhysicalColumn {
  const seen = new Set<string>();
  let current = column;
  while (current.generated_from && !seen.has(current.column_id)) {
    seen.add(current.column_id);
    const parent = columns.find((candidate) => candidate.name === current.generated_from
      && (!current.linked_value || candidate.linked_value?.link_column === current.linked_value.link_column));
    if (!parent) break;
    current = parent;
  }
  return current;
}

export function initialPhysicalEntries(columns: PhysicalColumn[]): PhysicalEntry[] {
  return columns.filter((column) => !column.system && physicalRoot(column, columns).column_id === column.column_id)
    .map((column) => ({ kind: "existing", key: `existing:${column.column_id}`, column }));
}

export function nonnegativeLedgerColumns(columns: ReadonlyArray<{
  name: string; quantity_ledger: boolean; allow_negative_balance?: boolean;
}>) {
  return columns.filter((column) => column.quantity_ledger && !column.allow_negative_balance)
    .map((column) => column.name);
}

export function physicalColumnDefinition(column: NewPhysicalColumn) {
  return column.linked_value
    ? { name: column.name, linked_value: column.linked_value, required: column.required }
    : { name: column.name, field_type: column.field_type, link_conditions: column.link_conditions, ...(column.link_mode !== undefined ? { link_mode: column.link_mode } : {}), quantity_ledger: column.quantity_ledger, boolean_ledger: column.boolean_ledger,
        currency: column.currency, ...(column.row_currency ? { row_currency: column.row_currency } : {}),
        ...(column.accounting ? { accounting: column.accounting } : {}),
        ...(column.exchange_rate ? { exchange_rate: column.exchange_rate } : {}),
        ...(column.ledger_postings?.length ? { ledger_postings: column.ledger_postings } : {}), required: column.required,
        ...(column.unique ? { unique: true } : {}), rounding: column.rounded ? 1 : 0 };
}

export function physicalReplacement(rows: PhysicalEntry[]) {
  const ids = new Set<string>();
  return {
    columns: rows.map((row) => {
      if (row.kind === "new") return { column: { NewColumn: physicalColumnDefinition(row.column) } };
      const id = row.column.column_id;
      if (normalizeRecordId(id) !== id || ids.has(id)) throw new Error("physical-invalid-identity");
      ids.add(id);
      // The native command deserializes Rust serde, not protobuf JSON.
      return { column: { ExistingColumnId: id } };
    }),
  };
}
