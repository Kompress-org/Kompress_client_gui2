import type { FieldDefinition } from "../lib/state.ts";

/** What the author of a table wrote about filling in one of its columns. */
export type FieldGuide = {
  dataKey: string;
  name: string;
  /** The descriptions of the column's validation and script and of the script it is copied from, with their own line breaks. */
  texts: string[];
  choices: { value: string; label: string }[];
};

/**
 * The guide of a column, or `null` when nothing describes it. A column read through a link is also
 * explained by the script of its source column, so both tables show the same guide.
 */
export function fieldGuide(field: FieldDefinition): FieldGuide | null {
  const info = field.columnInfo;
  const validation = info?.validation;
  const texts = [
    validation?.pattern_description,
    info?.script?.description,
    info?.linked_value?.source_script?.description,
  ].flatMap((text) => text?.trim() || []);
  if (!texts.length) return null;
  const choices = (validation?.allowed_values ?? []).filter((value) => value !== "" && !field.reservedOptions?.includes(value));
  return {
    dataKey: field.dataKey,
    name: field.originalDisplayName,
    texts: [...new Set(texts)],
    choices: [...new Set(choices)].map((value) => ({ value, label: field.enumLabels?.[value] ?? "" })),
  };
}

export function fieldGuides(fields: readonly FieldDefinition[]): FieldGuide[] {
  return fields.flatMap((field) => fieldGuide(field) ?? []);
}

/** Whether the searched text, already in lower case, is anywhere in the guide. */
export function guideMatches(guide: FieldGuide, needle: string): boolean {
  return [guide.name, guide.dataKey, ...guide.texts, ...guide.choices.flatMap(({ value, label }) => [value, label])]
    .some((text) => text.toLocaleLowerCase().includes(needle));
}
