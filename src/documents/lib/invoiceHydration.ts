export type TextSourceTable = {
  name: string;
  profileName?: string;
  columns: Array<{ name: string; fieldType: string; linkTarget?: string }>;
};

export function textColumnPath(table: string, column: string): string {
  const name = /[.":]/.test(column) ? JSON.stringify(column) : column;
  return `${table}.${name}`;
}

export function pathSegments(fieldPath: string): string[] {
  const segments: string[] = [];
  let tail = fieldPath;
  while (tail) {
    const quoted = /^"(?:[^"\\]|\\.)*"/.exec(tail)?.[0];
    const dot = tail.indexOf(".");
    const end = quoted?.length ?? (dot < 0 || dot === tail.length - 1 ? tail.length : dot);
    segments.push(quoted ? JSON.parse(quoted) : tail.slice(0, end));
    tail = tail.slice(end + 1);
  }
  return segments;
}

export function textColumnCompletion(tables: TextSourceTable[], partial: string) {
  const root = tables.find((candidate) => partial.startsWith(candidate.name + "."));
  if (!root) return null;
  let table: TextSourceTable = root;
  let prefix = table.name;
  while (true) {
    const link = table.columns.find((column) =>
      column.linkTarget && partial.startsWith(textColumnPath(prefix, column.name) + "."));
    if (!link) return { table, prefix };
    const target = tables.find((candidate) => candidate.name === link.linkTarget);
    if (!target) return null;
    prefix = textColumnPath(prefix, link.name);
    table = target;
  }
}

export function textSourceRoute(tables: TextSourceTable[], relative: string) {
  const [name, ...columns] = pathSegments(relative);
  const root = tables.find((candidate) => candidate.name === name);
  if (!root || columns.length < 2) return null;
  let table: TextSourceTable = root;
  const steps: Array<{ column: string; target: TextSourceTable }> = [];
  for (const column of columns.slice(0, -1)) {
    const link = table.columns.find((candidate) => candidate.name === column);
    const target = tables.find((candidate) => candidate.name === link?.linkTarget);
    if (!target) return { kind: "invalid" as const };
    steps.push({ column, target });
    table = target;
  }
  const leaf = columns.at(-1)!;
  if (!table.columns.some((column) => column.name === leaf)) return { kind: "invalid" as const };
  return { kind: "linked" as const, table: name, column: leaf, steps };
}

export function linkedParentPath(tag: { path: string; relative: string; link: { table: string } | null }): string | null {
  if (!tag.link) return null;
  return tag.path.slice(0, -tag.relative.length) + tag.link.table;
}

export function hasInvoiceRenderFunction(source: string): boolean {
  return /#let\s+kompress_render\s*\(/m.test(source);
}
