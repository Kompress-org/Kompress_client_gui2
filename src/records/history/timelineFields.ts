export type RecordPoint = { table: string; id: string; version: string };
export type TimelineLink = RecordPoint & { column: string };
export type TimelineField = {
  key: string;
  name: string;
  currentName: string | null;
  fieldType: string;
  value: string | null;
  currency: string | null;
  unavailable: boolean;
};
export type TimelineRow = {
  fields: TimelineField[];
  versions: { version: string; savedAt: string }[];
  links: TimelineLink[];
  currentVersion: string;
  schemaCaptured: boolean;
};

export function fieldsAtPosition(fields: TimelineField[], pinned?: Record<string, string>) {
  if (!pinned) return fields;
  return fields.map((field) => {
    const name = field.currentName;
    if (!name || field.unavailable || !Object.hasOwn(pinned, name)) return field;
    return { ...field, value: pinned[name] };
  });
}

// Names can be reused after a drop. Only the server's column identity survives renames.
export function compareFields(left: TimelineField[], right: TimelineField[]) {
  const before = new Map(left.map((field) => [field.key, field]));
  const after = new Map(right.map((field) => [field.key, field]));
  return [...new Set([...before.keys(), ...after.keys()])].map((key) => {
    const first = before.get(key);
    const second = after.get(key);
    const changed = !first || !second || first.value !== second.value ||
      first.name !== second.name || first.unavailable !== second.unavailable ||
      first.fieldType !== second.fieldType || first.currency !== second.currency;
    return { key, first, second, changed };
  });
}
