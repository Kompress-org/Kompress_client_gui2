import type { ConversionDefinition, LedgerPostingDefinition, RowCurrencyDefinition, SourcedValueDefinition } from "@/api/tauri";

export type PhysicalColumn = {
  column_id: string;
  name: string;
  field_type: string;
  generated_from: string;
  sourced_value?: SourcedValueDefinition | null;
  linked_value?: { link_column: string; source_column: string };
  system: boolean;
  removable: boolean;
};

export type NewPhysicalColumn = {
  name: string;
  field_type: string;
  sourced_value?: SourcedValueDefinition | null;
  linked_value: { link_column: string; source_column: string } | null;
  indexed: boolean;
  quantity_ledger: boolean;
  boolean_ledger: 0 | 1 | 2;
  required: boolean;
  rounded: boolean;
  currency: string;
  row_currency?: RowCurrencyDefinition | null;
  conversion?: ConversionDefinition | null;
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

export function physicalColumnDefinition(column: NewPhysicalColumn) {
  return column.linked_value
    ? { name: column.name, linked_value: column.linked_value, required: column.required }
    : { name: column.name, field_type: column.field_type, quantity_ledger: column.quantity_ledger, boolean_ledger: column.boolean_ledger,
        ...(column.sourced_value ? { sourced_value: column.sourced_value } : {}),
        currency: column.currency, ...(column.row_currency ? { row_currency: column.row_currency } : {}),
        ...(column.conversion ? { conversion: column.conversion } : {}),
        ...(column.ledger_postings?.length ? { ledger_postings: column.ledger_postings } : {}), required: column.required, rounding: column.rounded ? 1 : 0 };
}

export function physicalReplacement(rows: PhysicalEntry[]) {
  const ids = new Set<number>();
  return {
    columns: rows.map((row) => {
      if (row.kind === "new") return { column: { NewColumn: physicalColumnDefinition(row.column) } };
      const id = Number(row.column.column_id);
      if (!Number.isSafeInteger(id) || id <= 0 || ids.has(id)) throw new Error("physical-invalid-identity");
      ids.add(id);
      // The native command deserializes Rust serde, not protobuf JSON.
      return { column: { ExistingColumnId: id } };
    }),
  };
}
