import { canonicalTableName } from "../../tables/lib/tableNames.ts";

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

export type InvoiceCollectionScope = {
  collectionPath: string;
  collectionKey: string;
  tableName: string;
  parentTableName: string;
  parentCollectionPath: string | null;
  depth: number;
};

export type InvoiceFieldBinding = {
  fieldPath: string;
  collectionPath: string;
  columnName: string;
  sourceTableName: string;
  sourceColumnName: string;
};

function setNestedValue(target: Record<string, unknown>, path: string[], value: unknown) {
  let current = target;
  for (const segment of path.slice(0, -1)) {
    const existing = current[segment];
    if (!existing || typeof existing !== "object" || Array.isArray(existing)) current[segment] = {};
    current = current[segment] as Record<string, unknown>;
  }
  const leaf = path.at(-1);
  if (leaf) current[leaf] = value;
}

export function projectInvoiceTemplateData(data: Record<string, unknown>, bindings: InvoiceFieldBinding[]): Record<string, unknown> {
  if (bindings.length === 0) return data;
  const projected: Record<string, unknown> = {};
  for (const binding of bindings) {
    const collections = binding.collectionPath ? pathSegments(binding.collectionPath).map((segment) => segment.replace(/\[\]$/, "")) : [];
    const relativePath = pathSegments(binding.fieldPath).slice(collections.length).map((segment) => segment.replace(/\[\]$/, ""));
    const apply = (source: Record<string, unknown>, target: Record<string, unknown>, depth: number) => {
      if (depth < collections.length) {
        const key = collections[depth];
        const rows = Array.isArray(source[key]) ? source[key] as Array<Record<string, unknown>> : [];
        const output: Array<Record<string, unknown>> = Array.isArray(target[key]) ? target[key] as Array<Record<string, unknown>> : [];
        target[key] = output;
        rows.forEach((row, index) => {
          const item = output[index] ?? {};
          output[index] = item;
          apply(row, item, depth + 1);
        });
        return;
      }
      const linked = source[binding.columnName];
      const value = binding.sourceTableName
        ? linked && typeof linked === "object" && !Array.isArray(linked) ? (linked as Record<string, unknown>)[binding.sourceColumnName] : undefined
        : linked;
      setNestedValue(target, relativePath, value);
    };
    apply(data, projected, 0);
  }
  return projected;
}

export function invoiceCollectionParentColumn(table: unknown, parentTableName: string): string {
  if (!table || typeof table !== "object") return "";
  const columns = Array.isArray((table as any).columns) ? (table as any).columns : [];
  const matches = columns.filter((column: any) => {
    const fieldType = String(column?.field_type ?? column?.fieldType ?? "");
    const target = fieldType.match(/^link\(([^()]+)\)$/i)?.[1]?.trim();
    return target !== undefined && canonicalTableName(target) === canonicalTableName(parentTableName);
  });
  if (matches.length === 1) return String(matches[0].name ?? "").trim();
  const conventionalName = canonicalTableName(`${parentTableName}_id`);
  const conventional = matches.filter((column: any) => canonicalTableName(String(column?.name ?? "").trim()) === conventionalName);
  if (conventional.length === 1) return conventionalName;
  const required = matches.filter((column: any) => column?.required === true);
  return required.length === 1 ? String(required[0].name ?? "").trim() : "";
}

export function hasInvoiceRenderFunction(source: string): boolean {
  return /#let\s+kompress_render\s*\(/m.test(source);
}

export function invoiceContractPaths(source: string): string[] {
  const declaration = /#let\s+kompress_fields\s*=/.exec(source);
  if (!declaration) return [];
  let offset = declaration.index + declaration[0].length;
  while (/\s/.test(source[offset] ?? "")) offset += 1;
  if (source[offset] !== "(") return [];
  offset += 1;
  const paths: string[] = [];
  let depth = 1;
  while (offset < source.length && depth > 0) {
    const character = source[offset];
    if (character === '"') {
      const start = offset;
      offset += 1;
      let escaped = false;
      while (offset < source.length) {
        const next = source[offset++];
        if (escaped) escaped = false;
        else if (next === "\\") escaped = true;
        else if (next === '"') break;
      }
      try {
        const path = JSON.parse(source.slice(start, offset));
        if (typeof path === "string" && path.trim()) paths.push(path.trim());
      } catch { return []; }
      continue;
    }
    if (character === "/" && source[offset + 1] === "/") {
      offset = source.indexOf("\n", offset + 2);
      if (offset < 0) break;
      continue;
    }
    if (character === "/" && source[offset + 1] === "*") {
      const end = source.indexOf("*/", offset + 2);
      if (end < 0) return [];
      offset = end + 2;
      continue;
    }
    if (character === "(") depth += 1;
    else if (character === ")") depth -= 1;
    offset += 1;
  }
  return depth === 0 ? paths : [];
}

export function invoiceCollectionScopes(source: string, rootTable: string): InvoiceCollectionScope[] {
  const scopes = new Map<string, InvoiceCollectionScope>();
  for (const path of invoiceContractPaths(source)) {
    const segments = path.split(".");
    const collections: string[] = [];
    for (const segment of segments) {
      if (!segment.endsWith("[]")) continue;
      collections.push(segment.slice(0, -2));
      const collectionPath = collections.map((name) => `${name}[]`).join(".");
      if (scopes.has(collectionPath)) continue;
      const parentCollections = collections.slice(0, -1);
      scopes.set(collectionPath, {
        collectionPath,
        collectionKey: collections[collections.length - 1],
        tableName: [rootTable, ...collections].join("_"),
        parentTableName: [rootTable, ...parentCollections].join("_"),
        parentCollectionPath: parentCollections.length
          ? parentCollections.map((name) => `${name}[]`).join(".")
          : null,
        depth: collections.length,
      });
    }
  }
  return [...scopes.values()].sort((left, right) => left.depth - right.depth);
}

export function rowFromSearchHit(hit: any): Record<string, unknown> | null {
  try {
    const row = typeof hit?.content_json === "string"
      ? JSON.parse(hit.content_json)
      : typeof hit?.contentJson === "string"
        ? JSON.parse(hit.contentJson)
        : hit?.data;
    if (!row || typeof row !== "object" || Array.isArray(row)) return null;
    if (row.id == null && hit?.id != null) row.id = String(hit.id);
    return row;
  } catch { return null; }
}
