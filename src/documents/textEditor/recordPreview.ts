import type { InvoiceTemplateFormat, TextTemplateAttachment, TextTemplateOutline } from "../api";
import type { recordsApi } from "../../records/api";
import { normalizeRecordId, recordIdFromResponse } from "../../records/lib/openExactRecord.ts";
import { fieldScope, linkedTable, parentScope, pathSegments, startTable, type FieldBinding, type TextSourceTable } from "../lib/invoiceHydration.ts";

type Reader = Pick<typeof recordsApi, "getRecord" | "searchTableByColumn">;
type Data = Record<string, unknown>;
/** The tables and the picked columns of a template, as it is saved. */
export type TemplateReads = { existingTables: TextTemplateAttachment; fieldBindings: FieldBinding[] };
type Context = {
  profile: string;
  tables: TextSourceTable[];
  fields: string[];
  format: InvoiceTemplateFormat;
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

// A money column has one currency, or keeps it in the row, or shows an amount of a linked row.
async function currencyOf(context: Context, read: ReturnType<typeof recordReader>, table: TextSourceTable, name: string, data: Data): Promise<string> {
  const column = table.columns.find(item => item.name === name);
  if (column?.currency) return "code" in column.currency ? column.currency.code : String(data[column.currency.column] ?? "");
  const via = column?.linkedValue;
  const target = via && linkedTable(context.tables, table, via.link_column);
  const id = via && normalizeRecordId(data[via.link_column]);
  return target && id ? currencyOf(context, read, target, via.source_column, await read(target, id)) : "";
}

// Follows the links of a name, or of the column picked for it.
async function fieldValue(context: Context, read: ReturnType<typeof recordReader>, table: TextSourceTable, data: Data, columns: string[]) {
  const typst = context.format === "typst";
  for (const link of columns.slice(0, -1)) {
    const target = linkedTable(context.tables, table, link);
    if (!target || !Object.hasOwn(data, link)) unavailable();
    if (data[link] === "" || data[link] === null) return typst ? null : "";
    const id = normalizeRecordId(data[link]);
    if (!id) unavailable();
    data = await read(target, id);
    table = target;
  }
  const name = columns[columns.length - 1];
  if (!Object.hasOwn(data, name)) unavailable();
  // Text prints the amount alone. Typst receives it with the currency, like in an issued document.
  if (!typst || !/^money\b/i.test(table.columns.find(item => item.name === name)?.fieldType ?? "")) return data[name];
  if (data[name] === "" || data[name] === null) return null;
  const currency = await currencyOf(context, read, table, name, data);
  if (!currency) unavailable();
  return { amount: String(data[name]), currency };
}

// Resolve the current rows, never a document or an issued version.
export async function readRecordPreview(api: Reader, context: Context, reads: TemplateReads | undefined, id: string) {
  const { tables, profile, fields, signal } = context;
  if (!reads) throw { i18n_key: "text-workspace-record-bindings" };
  const { existingTables, fieldBindings } = reads;
  const table = startTable(tables, existingTables.root_table, profile);
  if (!table || table.issued === "list" || normalizeRecordId(id) !== id) unavailable();

  const read = recordReader(api, context);
  async function fill(source: TextSourceTable, scope: string, recordId: string, data: Data): Promise<Data> {
    const row = object();
    for (const path of new Set(fields)) {
      if (fieldScope(path) !== scope) continue;
      const parts = pathSegments(scope ? path.slice(scope.length + 1) : path);
      const picked = fieldBindings.find(binding => binding.field_path === path);
      if (!picked && parts[0] !== source.name) unavailable();
      put(row, parts, await fieldValue(context, read, source, data,
        picked ? [picked.column_name, picked.source_column_name].filter(Boolean) : parts.slice(1)));
    }
    for (const list of existingTables.lists) {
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
        children.push(await fill(child, list.collection_path, childId, childData));
      }
      const relative = list.collection_path.slice(scope ? scope.length + 1 : 0, -2);
      put(row, pathSegments(relative), children);
    }
    return row;
  }
  const rootData = await read(table, id);
  const label = table.rowDisplay?.map(column => Object.hasOwn(rootData, column) ? rootData[column] : "")
    .filter(value => typeof value === "string" && value.trim()).join(" · ");
  return { data: await fill(table, "", id, rootData), label };
}

// One successful read per editor and binding. Literal text, widths, tag
// offsets, and page settings do not affect the data needed by the renderer.
export function recordPreviewReader(api: Reader) {
  let last: { key: string; tables: TextSourceTable[]; result: Awaited<ReturnType<typeof readRecordPreview>> } | undefined;
  return async (context: Context, reads: TemplateReads | undefined, id: string) => {
    context.signal.throwIfAborted();
    const { tables, fields, profile } = context;
    const key = JSON.stringify([profile, id, reads, fields]);
    if (last?.tables === tables && last.key === key) return last.result;
    last = undefined;
    const result = await readRecordPreview(api, context, reads, id);
    context.signal.throwIfAborted();
    last = { key, tables, result };
    return result;
  };
}

// Examples combine the first rows of unrelated tables. Keep this path
// separate from the record preview and report any fallback to placeholder names.
type ExampleReader = Reader & Pick<typeof recordsApi, "getRecordAtPosition">;
type ExampleContext = Context & { outline: TextTemplateOutline };

export function exampleRowsReader(api: ExampleReader) {
  let last: { key: string; result: Awaited<ReturnType<typeof readExampleRows>> } | undefined;
  return async (context: ExampleContext) => {
    context.signal.throwIfAborted();
    const key = JSON.stringify(context.fields);
    if (last?.key === key) return last.result;
    last = undefined;
    const result = await readExampleRows(api, context);
    context.signal.throwIfAborted();
    if (!result.placeholders) last = { key, result };
    return result;
  };
}

async function readExampleRows(api: ExampleReader, context: ExampleContext) {
  const { signal, profile, tables, outline } = context;
  const read = recordReader(api, context);
  const rows = new Map<string, Data>();
  let placeholders = false;
  const start = (name: string) => startTable(tables, name, profile) ?? tables.find(item => item.name === name && !item.linkOnly);
  const names = new Set(outline.tags.flatMap(tag => tag.link ? [tag.link.table] : []));
  for (const name of names) {
    signal.throwIfAborted();
    try {
      const response = await api.getRecordAtPosition(start(name)?.profileName ?? profile, name, 1);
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
      const columns = pathSegments(tag.relative).slice(1);
      const table = start(tag.link.table);
      if (!table) unavailable();
      const value = await fieldValue(context, read, table, data, columns);
      if (columns.length > 1) rows.set(tag.path, { [tag.link.column]: value });
    } catch {
      signal.throwIfAborted();
      placeholders = true;
    }
  }
  return { rows: Object.fromEntries(rows), placeholders };
}
