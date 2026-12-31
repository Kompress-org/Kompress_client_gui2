import { translate as tr } from "@/i18n";
import type { PricingCatalogTable } from "@/modules/pricing/lib/pricing";
import { automaticValue, isExchangeRateField, showsOverride } from "@/records/lib/computedScripts";
import { fieldDisplayValue } from "@/records/lib/fieldPresentation";
import type { RecordValueMode } from "@/records/lib/recordCell";
import type { FieldDefinition, FormStateShape } from "@/records/lib/state";
import { writtenAmount } from "@/shared/utils/money";

/** What a manual value gives way to when it is reset. */
export type OverrideResetTarget = Exclude<RecordValueMode, "manual">;

/** One side of the reset: the canonical value and the text shown for it. */
export type ResetValue = { value: string; text: string };

export type OverrideResetReview = {
  column: string;
  name: string;
  target: OverrideResetTarget;
  before: ResetValue;
  /** Null while the automatic value is not known here and is still to be calculated. */
  after: ResetValue | null;
  /** The server calculates the value again when the record is saved, so it may still differ. */
  serverCalculated: boolean;
};

type OverrideRow = Pick<FormStateShape, "fields" | "values" | "valueOverrides">;
type DisplayOptions = { pricingTables?: readonly PricingCatalogTable[]; linkDisplay?: string };

export function overrideResetTarget(field: FieldDefinition): OverrideResetTarget {
  return field.linkedValue?.overridable ? "copied" : "calculated";
}

/** The currency an amount is in: fixed for the column, or held by another column of the row. */
function currencyOf(row: OverrideRow, field: FieldDefinition): string {
  if (field.columnInfo?.fixed_currency) return field.columnInfo.fixed_currency;
  const index = field.currencyColumn ? row.fields.findIndex((candidate) => candidate.dataKey === field.currencyColumn) : -1;
  return index < 0 ? "" : row.values[index]?.trim().toUpperCase() ?? "";
}

/** A canonical value of the field as it is shown, an amount with its currency. */
export function valueText(row: OverrideRow, field: FieldDefinition, value: string, options: DisplayOptions = {}): string {
  if (value === "") return tr("record-lookup-unset");
  if (field.dataType.toLowerCase().includes("bool")) return value === "true" ? tr("common-yes") : value === "false" ? tr("common-no") : value;
  if (field.isLink) return `#${value}`;
  const currency = currencyOf(row, field);
  if (currency) return `${writtenAmount({ amount: value, currency })} ${currency}`;
  return fieldDisplayValue(field, value, options.pricingTables);
}

/** What resetting the field would change, or null when it holds no manual value or the same one as its copy. */
export function overrideResetReview(row: OverrideRow, index: number, options: DisplayOptions = {}): OverrideResetReview | null {
  const field = row.fields[index];
  const entry = field && row.valueOverrides?.[field.dataKey];
  const current = row.values[index] ?? "";
  if (!entry || !showsOverride(field, entry, current)) return null;
  const target = overrideResetTarget(field);
  const restored = automaticValue(entry);
  // An empty calculated result counts only when a calculation or the server gave it. A copy may simply be empty.
  const known = target === "copied" || restored !== "" || entry.liveExpected !== undefined || entry.savedExpected !== undefined;
  const shown = (value: string): ResetValue => ({
    value,
    text: field.isLink && options.linkDisplay && value !== "" && value === current ? options.linkDisplay : valueText(row, field, value, options),
  });
  return {
    column: field.dataKey,
    name: field.originalDisplayName,
    target,
    before: shown(current),
    after: known ? shown(restored) : null,
    serverCalculated: target === "calculated" && known
      && (field.columnInfo?.script?.client_evaluable === false || isExchangeRateField(field)),
  };
}

/** Whether approving `shown` also approves `latest`. A calculation finished meanwhile only fills in what was announced. */
export function approvesReset(shown: OverrideResetReview, latest: OverrideResetReview): boolean {
  return shown.column === latest.column && shown.target === latest.target && shown.before.value === latest.before.value
    && (shown.after === null || shown.after.value === latest.after?.value);
}

export function resetActionLabel(target: OverrideResetTarget): string {
  return target === "copied" ? tr("record-copied-reset") : tr("record-script-reset");
}

const VALUE_IN_LABEL = 80;

/** The reset action naming the value it brings back, when that is known. */
export function resetActionTitle({ target, after }: OverrideResetReview): string {
  if (!after || after.value === "") return resetActionLabel(target);
  const text = after.text.replace(/\s+/g, " ");
  const value = text.length > VALUE_IN_LABEL ? `${text.slice(0, VALUE_IN_LABEL)}…` : text;
  return target === "copied" ? tr("override-reset-copied-to", { value }) : tr("override-reset-calculated-to", { value });
}
