import { normalizeRecordId } from "../../records/lib/openExactRecord.ts";
import type { LedgerPostingDefinition } from "../api.ts";
import type { ProjectionLink } from "./linkProjections.ts";

type Column = { name: string; field_type?: string; required?: boolean; link_target?: string | null };
type Table = {
  id?: string | number;
  name: string;
  columns?: Column[];
  column_behaviors?: Record<string, { column_id?: string | number }>;
};

export type LedgerSchema = { table: string; tables: Table[]; links: ProjectionLink[] };
export type LedgerRefresh = {
  editor: { columnId: string; postings: LedgerPostingDefinition[] };
  before: LedgerSchema;
  after: LedgerSchema;
  offered: { link: string | null; target: string; table: string }[];
};
export type UnresolvedPosting = { source: string; target: string; posting: LedgerPostingDefinition | null };

function only<T>(values: T[] | undefined, matches: (value: T) => boolean) {
  const found = values?.filter(matches);
  return found?.length === 1 ? found[0] : undefined;
}

// Use the server's IDs, never the display position used as a fallback by the designer.
function columnId(table: Table | undefined, name: string) {
  return normalizeRecordId(table?.column_behaviors?.[name]?.column_id);
}

function retainedColumn(before: Table | undefined, after: Table | undefined, name: string) {
  const tableId = normalizeRecordId(before?.id);
  const id = columnId(before, name);
  if (!id || !tableId || tableId !== normalizeRecordId(after?.id)) return;
  if (only(before?.columns, column => columnId(before, column.name) === id)?.name !== name) return;
  return only(after?.columns, column => columnId(after, column.name) === id);
}

function destination(schema: LedgerSchema, link: string) {
  const target = only(schema.links, candidate => candidate.name === link)?.target;
  return only(schema.tables, table => table.name === target);
}

/** Resolve every name through its old identity before offering a posting to the name-based picker. */
export function refreshLedgerDraft(review: LedgerRefresh, source: string, pending: UnresolvedPosting[]) {
  const { editor, before, after, offered } = review;
  const previous = only(before.tables, table => table.name === before.table);
  const current = only(after.tables, table => table.name === after.table);
  const retained = columnId(previous, source) === editor.columnId && retainedColumn(previous, current, source);
  const unresolved = [...pending];
  const postings: LedgerPostingDefinition[] = [];
  for (const posting of editor.postings) {
    const oldLink = only(previous?.columns, column => column.name === posting.link_column);
    const link = retainedColumn(previous, current, posting.link_column);
    const oldTable = destination(before, posting.link_column);
    const table = link && destination(after, link.name);
    const target = retainedColumn(oldTable, table, posting.target_column);
    const date = posting.date_column ? retainedColumn(previous, current, posting.date_column) : undefined;
    const dateValid = retained && retained.field_type?.trim().toLowerCase() === "text"
      ? date?.field_type === "date" && date.required : !posting.date_column;
    if (retained && link && target && oldTable && table && dateValid
      && oldLink?.link_target === oldTable.name && link.link_target === table.name
      && offered.some(option => option.link === link.name && option.table === table.name && option.target === target.name)) {
      postings.push({ ...posting, link_column: link.name, target_column: target.name, date_column: date?.name ?? "" });
    } else {
      unresolved.push({ source, target: oldTable?.name ?? oldLink?.link_target ?? "", posting });
    }
  }
  // An empty draft can itself be an edit, clearing all saved postings on the old column.
  if (!retained && !editor.postings.length && !unresolved.length) unresolved.push({ source, target: "", posting: null });
  return { ledger: retained ? { columnId: editor.columnId, postings } : null, unresolved };
}
