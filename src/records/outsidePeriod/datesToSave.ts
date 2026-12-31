import { acceptsOverride, hasManualValue, overrideWriteData } from "../lib/computedScripts.ts";
import type { FieldDefinition, FormStateShape } from "../lib/state.ts";
import { temporalInputType } from "../../shared/temporal/temporal.ts";
import { isCanonicalDate } from "../../shared/temporal/temporalCalendar.ts";

/** A date about to be saved: the field's label and its `YYYY-MM-DD` day. */
export type DateToSave = { label: string; value: string };
export type DateColumn = { name: string; label: string; type: string };

/** The day a canonical date, or date and time, is on. A time is read as written, in the user's zone. */
export function dayOf(value: string): string | null {
  const day = value.slice(0, 10);
  return isCanonicalDate(day) && /^(?:$|[T ])/u.test(value.slice(10)) ? day : null;
}

/** Whether a column holds a calendar date. `instant(3)` also names its precision, which no date depends on. */
export function holdsDate(type: string): boolean {
  return temporalInputType(type.replace(/\s*\(\d+\)/u, "")) !== undefined;
}

/** The fields to ask about. A posting date outside the period is refused by the server, not asked about. */
export function dateColumns(fields: readonly FieldDefinition[]): DateColumn[] {
  return fields
    .filter((field) => holdsDate(field.dataType) && field.generatedFrom?.toLowerCase() !== "accounting")
    .map((field) => ({ name: field.dataKey, label: field.displayName, type: field.dataType }));
}

/** What a save writes, with the values set by hand that a duplicate takes over from its source. */
export function recordWrites(
  data: Record<string, unknown>, form: Pick<FormStateShape, "id" | "duplicateSource" | "fields" | "values" | "valueOverrides">,
): Record<string, unknown> {
  const writes = overrideWriteData(data, form);
  if (form.duplicateSource) form.fields.forEach((field, index) => {
    if (acceptsOverride(field) && !Object.hasOwn(writes, field.dataKey) && hasManualValue(form.valueOverrides?.[field.dataKey])) {
      writes[field.dataKey] = form.values[index];
    }
  });
  return writes;
}

/** A plain value or one set by hand. A value left to the calculation was not entered by anyone. */
function writtenText(write: unknown): string {
  const value = write && typeof write === "object" && "value" in write ? write.value : write;
  return typeof value === "string" ? value : "";
}

/** The dates in `writes` on another day than the record already has. A new record has none, so prefilled dates count too. */
export function datesToSave(
  writes: Readonly<Record<string, unknown>>, columns: readonly DateColumn[], saved: (name: string) => string | undefined = () => undefined,
): Array<DateToSave & { name: string }> {
  return columns.flatMap(({ name, label }) => {
    const value = dayOf(writtenText(writes[name]));
    return value && value !== dayOf(saved(name) ?? "") ? [{ name, label, value }] : [];
  });
}
