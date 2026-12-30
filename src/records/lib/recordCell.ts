import type { Money } from "../../shared/utils/money.ts";

// The native bridge sends 64-bit integers as decimal strings inside their
// variant. A captured NULL is Empty. An absent cell has no historical value.
export type RecordCell =
  | { Empty: Record<string, never> }
  | { Text: string }
  | { Boolean: boolean }
  | { Integer: string }
  | { Decimal: string }
  | { Money: Money }
  | { Temporal: string }
  | { Link: { id: string; version: string | null } };

export type RecordFieldKind =
  | "text" | "boolean" | "integer" | "big_integer" | "decimal" | "money" | "link"
  | "date" | "instant" | "raw_datetime" | "time" | "duration" | "period" | "currency" | "enum_ledger";

export type PinnedField = { name?: string; fieldType: RecordFieldKind; value: RecordCell };

export type RecordValueMode = "manual" | "calculated" | "copied";

export type ValueChange = {
  column: string; field_type: RecordFieldKind; before: RecordCell | null; after: RecordCell | null;
  retained_manual?: RecordCell | null;
  mode_before?: RecordValueMode | null;
  mode_after?: RecordValueMode | null;
};

export type RecordChange = {
  table_name: string; id: string; changes: ValueChange[]; blocked_columns: string[];
};

export function sameCell(a: RecordCell | null, b: RecordCell | null) {
  if (a === b) return true;
  if (!a || !b) return false;
  if ("Money" in a) return "Money" in b && a.Money.amount === b.Money.amount && a.Money.currency === b.Money.currency;
  if ("Link" in a) return "Link" in b && a.Link.id === b.Link.id && a.Link.version === b.Link.version;
  if ("Empty" in a) return "Empty" in b;
  if ("Text" in a) return "Text" in b && a.Text === b.Text;
  if ("Temporal" in a) return "Temporal" in b && a.Temporal === b.Temporal;
  if ("Integer" in a) return "Integer" in b && a.Integer === b.Integer;
  if ("Decimal" in a) return "Decimal" in b && a.Decimal === b.Decimal;
  return "Boolean" in b && a.Boolean === b.Boolean;
}
