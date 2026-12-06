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
  const tokens = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const suggestions: LinkSuggestion[] = [];

  for (const hit of hits) {
    const id = String(hit?.id ?? "").trim();
    if (!id || seen.has(id)) continue;
    const hitColumns = stringArray(hit?.row_display_columns ?? hit?.rowDisplayColumns);
    const hitValues = stringArray(hit?.row_display_values ?? hit?.rowDisplayValues);
    const byColumn = new Map(hitColumns.map((column, index) => [column, hitValues[index] ?? ""]));
    const values = columns.length > 0
      ? columns.map((column, index) => byColumn.has(column) ? byColumn.get(column)! : hitValues[index] ?? "")
      : hitValues;
    const display = linkDisplayValue(values) || id;
    // Filter on what the row shows, which is its id when the table names no display columns.
    const searchable = display.toLocaleLowerCase();
    if (!tokens.every((token) => searchable.includes(token))) continue;
    seen.add(id);
    suggestions.push({ id, values, display });
  }

  return { columns, suggestions };
}
