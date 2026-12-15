export function pathSegments(fieldPath: string): string[] {
  const segments: string[] = [];
  let start = 0;
  for (let index = fieldPath.indexOf("."); index !== -1; index = fieldPath.indexOf(".", index + 1)) {
    if (index + 1 === fieldPath.length) break;
    segments.push(fieldPath.slice(start, index));
    start = index + 1;
  }
  segments.push(fieldPath.slice(start));
  return segments;
}

export function linkedParentPath(tag: { path: string; link: { column: string } | null }): string | null {
  if (!tag.link) return null;
  const suffix = `.${tag.link.column}`;
  return tag.path.endsWith(suffix) ? tag.path.slice(0, -suffix.length) : null;
}

export function hasInvoiceRenderFunction(source: string): boolean {
  return /#let\s+kompress_render\s*\(/m.test(source);
}
