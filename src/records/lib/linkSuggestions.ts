export type LinkSuggestion = {
  id: string;
  values: string[];
  display: string;
};

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item ?? "")) : [];
}

export function linkDisplayValue(values: readonly string[]): string {
  return values.map((value) => value.trim()).filter(Boolean).join(" · ");
}

/** A chosen link shows only its first Row display value, like the TUI; the suggestions show them all. */
export function linkSelectedValue(values: readonly string[]): string {
  return values[0]?.trim() ?? "";
}

export function linkProjectionUpdates(
  dataKeys: readonly string[],
  linkKey: string,
  values: readonly string[],
): Array<[number, string]> {
  const prefix = `__link_display_${linkKey}_`;
  return dataKeys.flatMap((dataKey, index) => {
    if (!dataKey.startsWith(prefix)) return [];
    const position = Number(dataKey.slice(prefix.length));
    return Number.isInteger(position) && position >= 0
      ? [[index, values[position] ?? ""] as [number, string]]
      : [];
  });
}

export function linkSuggestionsFromResponse(
  response: any,
  configuredColumns: readonly string[],
  query: string,
): { columns: string[]; suggestions: LinkSuggestion[] } {
  const hits: any[] = response?.hits ?? response?.results ?? [];
  const firstHitColumns = stringArray(hits[0]?.row_display_columns ?? hits[0]?.rowDisplayColumns);
  const columns = configuredColumns.length > 0 ? [...configuredColumns] : firstHitColumns;
  const typed = query.trim().toLocaleLowerCase();
  const tokens = typed.split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const suggestions: LinkSuggestion[] = [];

  for (const hit of hits) {
    const id = String(hit?.id ?? "").trim();
    // A saved version is not a row a link can point at.
    if (!id || seen.has(id) || hit?.is_saved_version || hit?.isSavedVersion) continue;
    const hitColumns = stringArray(hit?.row_display_columns ?? hit?.rowDisplayColumns);
    const hitValues = stringArray(hit?.row_display_values ?? hit?.rowDisplayValues);
    const byColumn = new Map(hitColumns.map((column, index) => [column, hitValues[index] ?? ""]));
    const values = columns.length > 0
      ? columns.map((column, index) => byColumn.has(column) ? byColumn.get(column)! : hitValues[index] ?? "")
      : hitValues;
    const display = linkDisplayValue(values) || id;
    // The full-text search also matches columns the row does not show, so only a row shown by its id is filtered here.
    const searchable = display.toLocaleLowerCase();
    if (columns.length === 0 && !tokens.every((token) => searchable.includes(token))) continue;
    seen.add(id);
    suggestions.push({ id, values, display });
  }

  // A value typed in full comes first, then values starting with it; otherwise the search's own order stays.
  const rank = (suggestion: LinkSuggestion) => {
    const shown = suggestion.values.length > 0 ? suggestion.values : [suggestion.id];
    const parts = shown.map((value) => value.trim().toLocaleLowerCase());
    return parts.includes(typed) ? 0 : parts.some((part) => part.startsWith(typed)) ? 1 : 2;
  };
  if (typed) suggestions.sort((a, b) => rank(a) - rank(b));

  return { columns, suggestions };
}
