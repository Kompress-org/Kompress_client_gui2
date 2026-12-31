import type { SearchField } from "../api.ts";
import type { StaleSaveReview, ConflictChoice } from "./conflict.ts";
import type { CurrencySource } from "./moneyLayout.ts";
import type { FieldDefinition, FormStateShape } from "./state.ts";

export type FieldView = {
  index: number;
  def: FieldDefinition;
  value: string;
  displayValue: string;
  diagnostic: string;
  diagnosticLevel: "error" | "warning" | "";
  facts: Array<[string, string]>;
  modified: boolean;
  isBoolean: boolean;
  linkDisplay?: string;
  /** The person cannot change it here: an active filter, a paused lookup or another record holds it. */
  filterLocked: boolean;
  /** The table of the record that fills it in, empty when it may not be named. */
  lockedBy?: string;
  isComputedScript: boolean;
  choices: string[] | null;
};

export type NavigationMode = "id" | "position";
export type { RecordViewPreference as RecordViewMode } from "./recordViewPreference.ts";
export type ActiveRecordFilter = { query: string; fields: SearchField[]; lockedValues?: Record<string, string> };

/** One row of filter entry; child tables can have several. */
export type FilterSlot = { id: number; fieldIndex: number; field: SearchField; display: string | null };

export type ConflictState = {
  recordId: string;
  review: StaleSaveReview;
  choices: Partial<Record<string, ConflictChoice>>;
  resolvedLinks: FormStateShape["resolvedLinks"];
  versionReviewToken?: string;
  lookupsSuspended: boolean;
};

export type CanvasSegment = {
  start: number;
  text: string;
  kind: "plain" | "caret" | "selection";
};

/** Splits a single field's text into plain/selection/caret runs for the Helix-style read cursor. */
export function recordCanvasSegments(value: string, cursor: number | null, from: number, to: number): CanvasSegment[] {
  const chars = [...value];
  const caret = cursor === null ? null : Math.min(cursor, chars.length);
  if (caret === chars.length) chars.push("\u00a0");
  const segments: CanvasSegment[] = [];
  let start = 0;
  while (start < chars.length) {
    const selected = start >= from && start <= to;
    const atCaret = start === caret;
    let end = start + 1;
    while (!atCaret && end < chars.length && end !== caret && (end >= from && end <= to) === selected) end++;
    segments.push({
      start,
      text: chars.slice(start, end).join(""),
      kind: atCaret ? "caret" : selected ? "selection" : "plain",
    });
    start = end;
  }
  return segments;
}

export function recordFilterSummary(filter: ActiveRecordFilter): string {
  return [
    filter.query,
    ...filter.fields.map((field) => `${field.kind === "child" ? field.table : field.column}: ${field.display ?? field.value}`),
  ].filter(Boolean).join(" · ");
}

export function snapshotFieldKeys(form: FormStateShape): string[] {
  return form.fields.flatMap((field, index) => {
    // The amounts were entered in this currency, so a draft keeps it even where it is only shown.
    const rowCurrency = field.sourcedCurrency || field.sourceCurrency;
    return field.childReference || (field.isComputed && !rowCurrency) || field.dataKey.startsWith("__") || form.quantityLedgerFields.has(index)
      || (form.serverOwnedFields.has(index) && !rowCurrency) || form.referenceDisplayFields.has(index)
      ? [] : [field.dataKey];
  });
}

export function keyedValues(form: FormStateShape, source: readonly string[], keys: readonly string[]): Record<string, string> {
  const allowed = new Set(keys);
  return Object.fromEntries(form.fields.flatMap((field, index) => allowed.has(field.dataKey) ? [[field.dataKey, source[index] ?? ""]] : []));
}

export function valuesFromRow(fields: readonly FieldDefinition[], data: Record<string, unknown>): string[] {
  return fields.map((field) => field.childReference || field.dataKey.startsWith("__") || data[field.dataKey] == null ? "" : String(data[field.dataKey]));
}

export function conflictClassificationKey(classification: StaleSaveReview["fields"][number]["classification"]): string {
  switch (classification) {
    case "mine-only": return "ui-only-your-draft-changed";
    case "server-only": return "ui-only-the-server-changed";
    case "identical-concurrent": return "ui-same-value-on-both-sides";
    case "divergent": return "ui-choose-a-value";
    case "server-refreshed": return "ui-server-owned-value";
    default: return "ui-unchanged";
  }
}

/** The links whose currency the row already has. Nobody chose the blank currency of a new row,
 * so its link is left out and still followed, as the server does when it saves the row. */
export function rowCurrencySources(next: FormStateShape, sources: CurrencySource[]) {
  const seen: Record<string, { link: string; currency: string }> = {};
  for (const source of sources) {
    const linkIndex = next.fields.findIndex((field) => field.dataKey === source.link);
    const currencyIndex = next.fields.findIndex((field) => field.dataKey === source.currency);
    const link = next.values[linkIndex] ?? "";
    const currency = next.values[currencyIndex] ?? "";
    if (!next.id && link && !currency) continue;
    seen[`${next.id}:${next.rowRevision}:${source.currency}`] = { link, currency };
  }
  return seen;
}
