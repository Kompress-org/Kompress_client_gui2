export type AccountSuggestion = {
  id: string;
  path: string;
  currency: string;
};

export function isAccountingAccountPath(logicalType: unknown, generatedFrom: unknown): boolean {
  return String(logicalType ?? "").trim().toLowerCase() === "link(ledger_accounts)"
    && String(generatedFrom ?? "").trim().toLowerCase() === "accounting";
}

function contentObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "string" || !value.trim()) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    return typeof parsed === "object" && parsed !== null ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

export function accountSuggestionsFromResponse(response: any): AccountSuggestion[] {
  const seen = new Set<string>();
  const suggestions: AccountSuggestion[] = [];
  for (const hit of response?.hits ?? []) {
    const content = contentObject(hit?.content_json ?? hit?.contentJson);
    const displayValues = hit?.row_display_values ?? hit?.rowDisplayValues ?? [];
    const path = String(displayValues[0] ?? content.account ?? "").trim();
    if (!path || seen.has(path)) continue;
    seen.add(path);
    suggestions.push({
      id: String(hit?.id ?? ""),
      path,
      currency: String(content.denomination_currency ?? content.denominationCurrency ?? "").trim(),
    });
  }
  return suggestions;
}
