export type AccountSuggestion = {
  id: string;
  number: string;
  display: string;
  currency: string;
};

export function isAccountingAccountNumber(logicalType: unknown, generatedFrom: unknown): boolean {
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
    const number = String(hit?.account_number ?? "");
    const display = String(hit?.account_display ?? "");
    if (!number || !display || seen.has(number)) continue;
    seen.add(number);
    suggestions.push({
      id: String(hit?.id ?? ""),
      number,
      display,
      currency: String(content.denomination_currency ?? content.denominationCurrency ?? "").trim(),
    });
  }
  return suggestions;
}
