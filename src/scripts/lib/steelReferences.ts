import type { SteelCompletionItem, SteelEditorContext } from "./steelEditor";

export type ReferenceContext = {
  current_table_name: string | null;
  linked_table_names: readonly string[];
  available_table_names: string[];
  table_relationships: Record<string, readonly string[]>;
  table_columns_by_table: Record<string, string[]>;
  table_column_types_by_table: Record<string, Record<string, string>>;
};
export type ReferenceCompletion = {
  awaiting_table?: string | null;
  query: { query: string; replace_range: [number, number] };
  items: { display_text: string; value_to_store: string }[];
};
type Request = (source: string, cursor: number, context: ReferenceContext) => Promise<ReferenceCompletion | null>;

export async function completeSteelReference(source: string, cursor: number, context: SteelEditorContext, request: Request, loadTable?: (table: string) => void): Promise<SteelCompletionItem[] | undefined> {
  const offset = Math.max(0, Math.min(source.length, cursor));
  const lineStart = source.slice(0, offset).lastIndexOf("\n") + 1;
  const lineEnd = source.indexOf("\n", offset);
  const line = source.slice(lineStart, lineEnd < 0 ? source.length : lineEnd);
  const tables = { ...context.referenceTables };
  if (context.currentTable) tables[context.currentTable] = (context.columns ?? []).map((column) => typeof column === "string" ? { name: column } : column);
  const result = await request(line, Array.from(source.slice(lineStart, offset)).length, {
    current_table_name: context.currentTable ?? null,
    linked_table_names: context.relationships?.[context.currentTable ?? ""] ?? [],
    available_table_names: [...new Set([...Object.keys(context.relationships ?? {}), ...Object.keys(tables)])].filter((table) => table !== context.currentTable),
    table_relationships: context.relationships ?? {},
    table_columns_by_table: Object.fromEntries(Object.entries(tables).map(([table, columns]) => [table, columns.map((column) => column.name)])),
    table_column_types_by_table: Object.fromEntries(Object.entries(tables).map(([table, columns]) => [table, Object.fromEntries(columns.flatMap((column) => column.type ? [[column.name, column.type]] : []))])),
  });
  if (!result) return undefined;
  if (result.awaiting_table) loadTable?.(result.awaiting_table);
  const utf16Offset = (characters: number) => lineStart + Array.from(line).slice(0, characters).join("").length;
  const [start, end] = result.query.replace_range;
  return result.items.map((item) => ({
    label: item.value_to_store,
    kind: "column",
    detail: item.display_text,
    insertText: item.value_to_store,
    replacement: { start: utf16Offset(start), end: utf16Offset(end) },
  }));
}
