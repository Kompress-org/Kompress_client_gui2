import type { SearchField } from "@/records/api";
import { normalizeRecordId } from "@/records/lib/openExactRecord";
import { setFieldValue, type FieldDefinition, type FormStateShape } from "@/records/lib/state";

type FormLinks = Pick<FormStateShape, "fields" | "values" | "linkDisplayMap">;

/**
 * The links above `index` its row has to share, each with the column of the
 * linked table that must hold the same row. On an order, the delivery address
 * below the customer belongs to that customer.
 *
 * Only links above narrow, as a form is filled from the top. When two links
 * could be meant, none is guessed.
 */
function sharedLinks(fields: FieldDefinition[], index: number): { parent: number; column: string }[] {
  const field = fields[index];
  // A linked value follows its own link and is never chosen.
  if (!field?.isLink || field.linkedValue) return [];
  const links = field.linkTargetLinks ?? [];
  return links.flatMap(({ column, table }) => {
    if (table === field.linkTargetTable || links.filter((link) => link.table === table).length > 1) return [];
    const parents = fields.slice(0, index).flatMap((above, parent) =>
      above.isLink && !above.linkedValue && above.linkTargetTable === table ? [parent] : []);
    return parents.length === 1 ? [{ parent: parents[0], column }] : [];
  });
}

/** What the rows offered for a link field are narrowed to; empty when nothing above it is filled in. */
export function linkScope(form: FormLinks, dataKey: string): SearchField[] {
  const index = form.fields.findIndex((field) => field.dataKey === dataKey);
  return sharedLinks(form.fields, index).flatMap(({ parent, column }) => {
    const value = normalizeRecordId(form.values[parent]);
    return value ? [{ kind: "column" as const, column, value, exact: true, display: form.linkDisplayMap[parent] ?? value }] : [];
  });
}

/** The chosen row's own values, when they are loaded. */
function chosenRow(state: FormStateShape, index: number): Record<string, string> | undefined {
  const { dataKey } = state.fields[index];
  const id = normalizeRecordId(state.values[index]);
  const hydrated = state.hydratedLinkData?.[dataKey];
  if (hydrated && hydrated.id === id) return hydrated.data;
  const resolved = state.resolvedLinks?.[dataKey];
  return resolved && String(resolved.id) === id ? resolved.saved?.data : undefined;
}

/**
 * Empties the links below `parent` whose row does not belong to its new choice,
 * and returns which ones. A row already known to belong to it stays.
 */
export function clearLinksOutsideScope(state: FormStateShape, parent: number): number[] {
  const id = normalizeRecordId(state.values[parent]);
  if (!id) return [];
  return state.fields.flatMap((_, index) => {
    if (!state.values[index]) return [];
    const shared = sharedLinks(state.fields, index).find((link) => link.parent === parent);
    if (!shared || String(chosenRow(state, index)?.[shared.column] ?? "") === id) return [];
    setFieldValue(state, index, "", true);
    // A locked link keeps its value.
    return state.values[index] ? [] : [index];
  });
}
