import { canonicalTableName } from "../../tables/lib/tableNames.ts";
import { sameCell, type PinnedField, type RecordCell, type RecordFieldKind } from "../lib/recordCell.ts";

export type RecordPoint = { table: string; id: string; version: string };
export type SourcePoint = RecordPoint & { profile: string };
export type SourcePath = SourcePoint & { path: string[]; sourcePathIds?: string[] };

export function linkSourcePath(source: SourcePoint & { via?: SourcePath }, alias: string): SourcePath {
  const { profile, table, id, version } = source;
  const origin = source.via ?? { profile, table, id, version, path: [] };
  return { ...origin, path: [...origin.path, alias] };
}

export function samePosition(expected: RecordPoint, actual: RecordPoint | null) {
  return !!actual && expected.id === actual.id && expected.version === actual.version
    && canonicalTableName(expected.table) === canonicalTableName(actual.table);
}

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

// A retained reference can outlive its target. Its own cells are the entire readable row.
export function referencedRow(pinned: Record<string, PinnedField>): TimelineRow {
  const fields = Object.entries(pinned).flatMap(([key, { name, fieldType, value }]) =>
    name ? [{ key, name, currentName: name, fieldType, value, unavailable: false }] : []);
  return { fields, links: [], versions: [], currentVersion: "0", schemaCaptured: true };
}

export function fieldsAtPosition(fields: TimelineField[], pinned?: Record<string, PinnedField>) {
  if (!pinned) return fields;
  return fields.map((field) => {
    if (field.unavailable || !Object.hasOwn(pinned, field.key)) return field;
    const { fieldType, value } = pinned[field.key];
    return { ...field, fieldType, value };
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
