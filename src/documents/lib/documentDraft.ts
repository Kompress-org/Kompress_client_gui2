import { parseTree, type Node, type ParseError } from "jsonc-parser";

export type DraftChange = { field: Node; value: string; invalid?: boolean };
export type DraftChanges = ReadonlyMap<number, DraftChange>;

export function draftTree(source: string) {
  const errors: ParseError[] = [];
  const root = parseTree(source, errors, { disallowComments: true });
  return root?.type === "object" && !errors.length ? root : null;
}

export function fieldText(source: string, field: Node): string {
  if (field.type === "number") return source.slice(field.offset, field.offset + field.length);
  return String(field.value ?? "");
}

export function validNumber(value: string) {
  return /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value) && Number.isFinite(Number(value));
}

// Replace only edited leaves. A JSON.parse/stringify round trip would round large numeric IDs.
export function draftContent(source: string, changes: DraftChanges): string | null {
  let result = "";
  let start = 0;
  for (const { field, value, invalid } of [...changes.values()].sort((a, b) => a.field.offset - b.field.offset)) {
    if (invalid) return null;
    if (field.type === "number" && !validNumber(value)) return null;
    if (field.type === "boolean" && value !== "true" && value !== "false") return null;
    result += source.slice(start, field.offset);
    result += field.type === "number" || field.type === "boolean" ? value : JSON.stringify(value);
    start = field.offset + field.length;
  }
  return result + source.slice(start);
}
