import { isCompanyTable } from "./companies.ts";
import { sameAmount } from "./computedScripts.ts";
import type { RecordCell, RecordChange, RecordFieldKind, ValueChange } from "./recordCell.ts";

export type CopiedField = {
  column: string;
  field_type: RecordFieldKind;
  source_table: string;
  source_id: string;
  source_revision: string;
  latest_revision: string;
  source_entry_id: string | null;
  latest_entry_id: string | null;
  copied: RecordCell | null;
  manual: RecordCell | null;
  latest: RecordCell | null;
  after: RecordCell | null;
  /** The field may hold a manual value over its copy. */
  overridable: boolean;
};

export type CopiedSelection = {
  column: string;
  action: "refresh" | "reset_override" | "refresh_replace_override" | "keep_as_manual";
};

export type CopiedPreview = {
  fields: CopiedField[];
  preview_token: string;
  changes: ValueChange[];
  ledgers: RecordChange[];
};

export type CopiedChoice = "keep" | CopiedSelection["action"];

const noValue = (cell: RecordCell) => "Empty" in cell || ("Text" in cell && cell.Text === "");

/** Compares two values of one field as the server does: amounts by size, and an empty text is no value. */
function sameCell(a: RecordCell, b: RecordCell): boolean {
  if (noValue(a) || noValue(b)) return noValue(a) && noValue(b);
  if ("Money" in a && "Money" in b) return a.Money.currency === b.Money.currency && sameAmount(a.Money.amount, b.Money.amount);
  if ("Decimal" in a && "Decimal" in b) return sameAmount(a.Decimal, b.Decimal);
  if ("Link" in a && "Link" in b) return a.Link.id === b.Link.id;
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Whether the field is automatic and its copy differs from the source, so the old value can be kept as manual.
 * A value equal to its source is never an override, a strict copy takes none, and a company is accepted as a whole.
 */
export function isStaleCopy(field: CopiedField): boolean {
  return field.overridable && field.manual == null && !isCompanyTable(field.source_table)
    && !!field.copied && !!field.latest && !sameCell(field.copied, field.latest);
}

function allowsChoice(field: CopiedField, action: CopiedSelection["action"]): boolean {
  switch (action) {
    case "refresh": return true;
    case "keep_as_manual": return isStaleCopy(field);
    case "reset_override":
    case "refresh_replace_override": return field.manual != null;
  }
}

export function chooseCopiedField(
  selections: CopiedSelection[], field: CopiedField, choice: CopiedChoice,
): CopiedSelection[] {
  const others = selections.filter(item => item.column !== field.column);
  if (choice === "keep" || !allowsChoice(field, choice)) return others;
  return [...others, { column: field.column, action: choice }];
}

export function canApplyCopiedFields(review: CopiedPreview, selections: CopiedSelection[]) {
  return !!review.preview_token && selections.length > 0
    && !review.ledgers.some(ledger => ledger.blocked_columns.length > 0)
    && selections.every(selection => review.fields.some(field => field.column === selection.column
      && allowsChoice(field, selection.action)));
}
