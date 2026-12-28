import { refreshLedgerDraft, type LedgerRefresh, type UnresolvedPosting } from "./ledgerDraft.ts";

type Column = {
  column_id: string; name: string; required: boolean; unique: boolean; selected_for_removal: boolean;
  option_value_aliases: { value: string; alias: string }[];
};
type Group = { columns: string[] };
type Saved = { owner: string | null; display: string[]; indexes: string[]; groups: Group[] };

type Draft = {
  columns: Column[]; aliases: Record<string, string>; order: string[];
  options: Record<string, Record<string, string>>; required: Record<string, boolean>; unique: Record<string, boolean>;
  owner?: string | null; display?: string[]; indexes?: { saved: string[]; draft: string[] }; groups?: Group[];
  ledger: LedgerRefresh | null; unresolved: UnresolvedPosting[]; pendingLedger: string | null;
};

/** Reapply edits to surviving column IDs. A replacement with the same name is a new column. */
export function refreshDesign<T extends Column>(incoming: T[], saved: Saved, draft?: Draft) {
  const prior = new Map(draft?.columns.map(column => [column.column_id, column]));
  const names = new Map(incoming.map(column => [column.column_id, column.name]));
  const retained = new Map(draft?.columns.map(column => [column.name, names.get(column.column_id)]));
  const mapNames = (values: string[]) => values.flatMap(name => retained.get(name) ?? []);
  const aliases: Record<string, string> = {};
  const required: Record<string, boolean> = {};
  const unique: Record<string, boolean> = {};
  const options: Record<string, Record<string, string>> = {};
  const columns = incoming.map(column => {
    const id = column.column_id;
    const old = prior.get(id);
    aliases[id] = old && draft?.aliases[id] !== old.name ? draft?.aliases[id] ?? column.name : column.name;
    required[id] = old && draft?.required[id] !== old.required ? draft?.required[id] ?? column.required : column.required;
    unique[id] = old && draft?.unique[id] !== old.unique ? draft?.unique[id] ?? column.unique : column.unique;
    const previous = new Map(old?.option_value_aliases.map(item => [item.value, item.alias]));
    options[id] = Object.fromEntries(column.option_value_aliases.map(({ value, alias }) => {
      const edit = draft?.options[id]?.[value];
      return [value, previous.has(value) && edit !== previous.get(value) ? edit ?? alias : alias];
    }));
    return old?.selected_for_removal ? { ...column, selected_for_removal: true } : column;
  });

  // Keep the user's presentation order only if it was edited. New fields keep their server positions.
  const reordered = draft?.order.some((id, i) => id !== draft.columns[i]?.column_id);
  const kept = draft && reordered ? draft.order.filter(id => names.has(id)) : [];
  let position = 0;
  const order = incoming.map(({ column_id: id }) => reordered && prior.has(id) ? kept[position++] ?? id : id);
  const owner = draft?.owner === undefined ? saved.owner : draft.owner === null ? null : retained.get(draft.owner) ?? saved.owner;
  const display = draft?.display ? mapNames(draft.display) : saved.display;
  const groups = draft?.groups?.map(group => ({ columns: mapNames(group.columns) })) ?? saved.groups;
  let indexes = saved.indexes;
  if (draft?.indexes) {
    const loaded = new Set(mapNames(draft.indexes.saved));
    const edited = mapNames(draft.indexes.draft);
    indexes = [...edited, ...saved.indexes.filter(name => !loaded.has(name) && !edited.includes(name))];
  }
  const { ledger, unresolved } = draft?.ledger
    ? refreshLedgerDraft(draft.ledger, prior.get(draft.ledger.editor.columnId)?.name ?? "", draft.unresolved)
    : { ledger: null, unresolved: draft?.unresolved ?? [] };
  const pendingLedger = draft?.pendingLedger ? retained.get(draft.pendingLedger) ?? null : null;
  return { columns, aliases, required, unique, options, order, owner, display, groups, indexes, ledger, unresolved, pendingLedger };
}

/** A committed visibility change invalidates the session even when its editor has been left. */
export function finishVisibilitySave(success: boolean, current: () => boolean, invalidate: () => void) {
  const refreshEditor = current();
  if (success) invalidate();
  return refreshEditor;
}
