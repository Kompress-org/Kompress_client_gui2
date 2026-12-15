export function textColumnPath(table: string, column: string): string {
  const name = /[.":]/.test(column) ? JSON.stringify(column) : column;
  return `${table}.${name}`;
}

export function pathSegments(fieldPath: string): string[] {
  const segments: string[] = [];
  let start = 0;
  for (let index = fieldPath.indexOf("."); index !== -1; index = fieldPath.indexOf(".", index + 1)) {
    if (fieldPath[start] === '"' || index + 1 === fieldPath.length) break;
    segments.push(fieldPath.slice(start, index));
    start = index + 1;
  }
  const leaf = fieldPath.slice(start);
  segments.push(leaf.startsWith('"') ? JSON.parse(leaf) : leaf);
  return segments;
}

export function linkedParentPath(tag: { path: string; link: { column: string } | null }): string | null {
  if (!tag.link) return null;
  const parts = pathSegments(tag.path);
  return parts.pop() === tag.link.column ? parts.join(".") : null;
}

export function hasInvoiceRenderFunction(source: string): boolean {
  return /#let\s+kompress_render\s*\(/m.test(source);
}
