import type { ValueMode } from "../../shared/api/generated/types/desktop/record_review.ts";
import type { CellValueKind } from "../../shared/api/generated/types/proto/common.ts";
import type { RecordFieldKindName } from "../../shared/api/generated/types/proto/tables_data.ts";

// The native bridge sends 64-bit integers as decimal strings inside their
// variant. A captured NULL is Empty. An absent cell has no historical value.
export type RecordCell = CellValueKind;
export type RecordFieldKind = RecordFieldKindName;
export type RecordValueMode = ValueMode;
export type { RecordChange, ValueChange } from "../../shared/api/generated/types/desktop/record_review.ts";

export function sameCell(a: RecordCell | null, b: RecordCell | null) {
  if (a === b) return true;
  if (!a || !b) return false;
  if ("Money" in a) return "Money" in b && a.Money.amount === b.Money.amount && a.Money.currency === b.Money.currency;
  if ("Link" in a) return "Link" in b && a.Link.id === b.Link.id;
  if ("Empty" in a) return "Empty" in b;
  if ("Text" in a) return "Text" in b && a.Text === b.Text;
  if ("Temporal" in a) return "Temporal" in b && a.Temporal === b.Temporal;
  if ("Integer" in a) return "Integer" in b && a.Integer === b.Integer;
  if ("Decimal" in a) return "Decimal" in b && a.Decimal === b.Decimal;
  return "Boolean" in b && a.Boolean === b.Boolean;
}
