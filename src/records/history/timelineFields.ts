import { sameCell, type PinnedField, type RecordCell, type RecordFieldKind } from "../lib/recordCell.ts";

export type RecordPoint = { table: string; id: string; version: string };
export type TimelineLink = RecordPoint & { column: string };
export type TimelineField = {
  key: string;
  name: string;
  currentName: string | null;
  fieldType: RecordFieldKind;
  value: RecordCell | null;
  unavailable: boolean;
};
export type TimelineRow = {
  fields: TimelineField[];
  versions: { version: string; savedAt: string }[];
  links: TimelineLink[];
  currentVersion: string;
  schemaCaptured: boolean;
};

export function fieldsAtPosition(fields: TimelineField[], pinned?: Record<string, PinnedField>) {
  if (!pinned) return fields;
  return fields.map((field) => {
    if (field.unavailable || !Object.hasOwn(pinned, field.key)) return field;
    return { ...field, ...pinned[field.key] };
  });
}

// Names can be reused after a drop. Only the server's column identity survives renames.
export function compareFields(left: TimelineField[], right: TimelineField[]) {
  const before = new Map(left.map((field) => [field.key, field]));
  const after = new Map(right.map((field) => [field.key, field]));
  return [...new Set([...before.keys(), ...after.keys()])].map((key) => {
    const first = before.get(key);
    const second = after.get(key);
    const changed = !first || !second || !sameCell(first.value, second.value) ||
      first.name !== second.name || first.unavailable !== second.unavailable ||
      first.fieldType !== second.fieldType;
    return { key, first, second, changed };
  });
}
