import type { TextTemplateAttachment, TextTemplateOutline, TextTemplateTag } from "../api";
import type { recordsApi } from "../../records/api";
import { normalizeRecordId, recordIdFromResponse } from "../../records/lib/openExactRecord.ts";
import { fieldScope, linkedParentPath, matchTextTemplateTables, parentScope, pathSegments, startTable, textSourceRoute, textTemplateAttachment, type TextSourceTable } from "../lib/invoiceHydration.ts";

type Reader = Pick<typeof recordsApi, "getRecord" | "searchTableByColumn">;
type Data = Record<string, unknown>;
type Context = {
  profile: string;
  tables: TextSourceTable[];
  outline: TextTemplateOutline;
  signal: AbortSignal;
};

function unavailable(): never {
  throw { i18n_key: "text-workspace-record-unavailable" };
}

function object(): Data {
  return Object.create(null);
}

function put(row: Data, path: string[], value: unknown) {
  for (const key of path.slice(0, -1)) {
    if (!Object.hasOwn(row, key)) row[key] = object();
    const child = row[key];
    if (!child || typeof child !== "object" || Array.isArray(child)) unavailable();
    row = child as Data;
  }
  const last = path[path.length - 1];
  if (Object.hasOwn(row, last)) unavailable();
  row[last] = value;
}

function recordReader(api: Reader, { signal, profile }: Context) {
  const rows = new Map<string, Promise<Data>>();
  return (table: TextSourceTable, id: string) => {
    signal.throwIfAborted();
    const owner = table.profileName ?? profile;
    const key = JSON.stringify([owner, table.name, id]);
    let row = rows.get(key);
    if (!row) {
      row = api.getRecord(owner, table.name, id).then(response => {
        signal.throwIfAborted();
        const data = response?.row?.data ?? response?.data;
        if (!data || recordIdFromResponse(response) !== id || normalizeRecordId(data.id) !== id) unavailable();
        return data as Data;
      });
      rows.set(key, row);
    }
    return row;
  };
}

async function fieldValue(context: Context, read: ReturnType<typeof recordReader>, data: Data, tag: TextTemplateTag) {
  const route = textSourceRoute(context.tables, tag.relative, context.profile);
  if (!tag.link || route?.kind === "invalid") unavailable();
  for (const step of route?.steps ?? []) {
    if (!Object.hasOwn(data, step.column)) unavailable();
    const value = data[step.column];
    if (value === "" || value === null) return "";
    const id = normalizeRecordId(value);
    if (!id) unavailable();
    data = await read(step.target, id);
  }
  if (!Object.hasOwn(data, tag.link.column)) unavailable();
  return data[tag.link.column];
}

// Resolve the current rows, never a document, an edition, or the user's example values.
export async function readRecordPreview(api: Reader, context: Context, root: string, id: string, saved?: TextTemplateAttachment) {
  const { tables, profile, outline, signal } = context;
  const table = startTable(tables, root, profile);
  if (!table || table.issued === "list" || normalizeRecordId(id) !== id || outline.problem) unavailable();
  const collections = outline.tags.filter(tag => tag.kind === "open").map(tag => tag.path);
  const match = matchTextTemplateTables(outline.fields, profile, tables, collections);
  const attachment = match.kind === "existing" ? textTemplateAttachment(match, {}, saved) : undefined;
  if ((outline.fields.length || collections.length) && attachment?.root_table !== root) {
    throw { i18n_key: "text-workspace-record-bindings" };
  }

  const read = recordReader(api, context);
  const fields = new Map<string, TextTemplateTag>();
  for (const tag of outline.tags) if (tag.kind === "field") fields.set(tag.path, tag);
  async function fill(scope: string, recordId: string, data: Data): Promise<Data> {
    const row = object();
    for (const tag of fields.values()) {
      if (fieldScope(tag.path) !== scope) continue;
      put(row, pathSegments(tag.relative), await fieldValue(context, read, data, tag));
    }
    for (const list of attachment?.lists ?? []) {
      if (parentScope(list.collection_path) !== scope) continue;
      const child = startTable(tables, list.table_name, profile);
      if (!child) unavailable();
      signal.throwIfAborted();
      const response = await api.searchTableByColumn(child.profileName ?? profile, child.name, list.parent_link, recordId, 200);
      signal.throwIfAborted();
      if (response.total_count !== response.hits.length) {
        throw { i18n_key: "text-workspace-record-incomplete", args: { table: child.name } };
      }
      const children: Data[] = [];
      const seen = new Set<string>();
      for (const hit of response.hits) {
        const childId = normalizeRecordId(hit.id);
        if (!childId || seen.has(childId)) unavailable();
        seen.add(childId);
        const childData = await read(child, childId);
        if (normalizeRecordId(childData[list.parent_link]) !== recordId) unavailable();
        children.push(await fill(list.collection_path, childId, childData));
      }
      const relative = list.collection_path.slice(scope ? scope.length + 1 : 0, -2);
      put(row, pathSegments(relative), children);
    }
    return row;
  }
  const rootData = await read(table, id);
  const label = table.rowDisplay?.map(column => Object.hasOwn(rootData, column) ? rootData[column] : "")
    .filter(value => typeof value === "string" && value.trim()).join(" · ");
  return { data: await fill("", id, rootData), label };
}

// One successful read per editor and binding. Literal text, widths, tag
// offsets, and page settings do not affect the data needed by the renderer.
export function recordPreviewReader(api: Reader) {
  let last: { key: string; tables: TextSourceTable[]; result: Awaited<ReturnType<typeof readRecordPreview>> } | undefined;
  return async (context: Context, root: string, id: string, saved?: TextTemplateAttachment) => {
    context.signal.throwIfAborted();
    const { tables, outline, profile } = context;
    const lists = outline.tags.filter(tag => tag.kind === "open").map(tag => tag.path);
    const key = JSON.stringify([profile, root, id, saved, outline.fields, lists]);
    if (!outline.problem && last?.tables === tables && last.key === key) return last.result;
    last = undefined;
    const result = await readRecordPreview(api, context, root, id, saved);
    context.signal.throwIfAborted();
    last = { key, tables, result };
    return result;
  };
}

// Test data can deliberately combine unrelated example rows. Keep this path
// separate from the record preview and report any fallback to placeholder names.
type ExampleReader = Reader & Pick<typeof recordsApi, "getRecordAtPosition">;

export function exampleRowsReader(api: ExampleReader, positions: Record<string, number>) {
  let last: { key: string; result: Awaited<ReturnType<typeof readExampleRows>> } | undefined;
  return async (context: Context) => {
    context.signal.throwIfAborted();
    const key = JSON.stringify(context.outline.fields);
    if (last?.key === key) return last.result;
    last = undefined;
    const result = await readExampleRows(api, context, positions);
    context.signal.throwIfAborted();
    if (!result.placeholders) last = { key, result };
    return result;
  };
}

async function readExampleRows(api: ExampleReader,
  context: Context, positions: Record<string, number>) {
  const { signal, profile, tables, outline } = context;
  const read = recordReader(api, context);
  const rows = new Map<string, Data>();
  let placeholders = false;
  const names = new Set(outline.tags.flatMap(tag => tag.link ? [tag.link.table] : []));
  for (const name of names) {
    signal.throwIfAborted();
    try {
      const table = startTable(tables, name, profile) ?? tables.find(item => item.name === name && !item.linkOnly);
      const response = await api.getRecordAtPosition(table?.profileName ?? profile, name, positions[name] ?? 1);
      const data = response?.row?.data ?? response?.data;
      if (!data) unavailable();
      rows.set(name, data);
    } catch {
      signal.throwIfAborted();
      placeholders = true;
    }
  }
  for (const tag of outline.tags) {
    if (!tag.link || rows.has(tag.path)) continue;
    const data = rows.get(tag.link.table);
    if (!data) continue;
    try {
      const value = await fieldValue(context, read, data, tag);
      if (pathSegments(tag.relative).length > 2) rows.set(tag.path, { [tag.link.column]: value });
    } catch {
      signal.throwIfAborted();
      placeholders = true;
    }
  }
  return { rows: Object.fromEntries(rows), placeholders };
}

export function editExampleValues(sample: Data, tags: TextTemplateTag[], values: Record<string, string>) {
  const linked = new Set(tags.map(linkedParentPath));
  for (const [path, value] of Object.entries(values)) {
    const parts = path.split("/").map(part => part.replace(/~1/g, "/").replace(/~0/g, "~"));
    let schema = "";
    let target: unknown = sample;
    for (const [index, part] of parts.entries()) {
      if (!target || typeof target !== "object" || !Object.hasOwn(target, part)) break;
      schema += Array.isArray(target) ? "[]" : `${schema ? "." : ""}${part}`;
      if (linked.has(schema)) break;
      const row = target as Data;
      if (index === parts.length - 1 && typeof row[part] === "string") row[part] = value;
      target = row[part];
    }
  }
  return sample;
}
