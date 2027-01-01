export const COMPANY_DIRECTORY_MODULE = "company_directory";
export const COMPANY_DIRECTORY_TABLE = "company_directory";
export const CompanyDirectory = { Sk: 1, International: 2, Manual: 3, Cz: 4 } as const;
export type CompanyDirectory = typeof CompanyDirectory[keyof typeof CompanyDirectory];
export function isCompanyTable(table: string | undefined): boolean {
  return table === COMPANY_DIRECTORY_TABLE;
}
export const CompanySource = { SlovakRpo: 1, Manual: 2, CzechAres: 3, Gleif: 4 } as const;
export type CompanySource = typeof CompanySource[keyof typeof CompanySource];
/** The register a company comes from, as a row of the directory names it in its `source` column. */
export const COMPANY_SOURCE_DIRECTORY: Record<CompanySource, CompanyDirectory> = {
  [CompanySource.SlovakRpo]: CompanyDirectory.Sk,
  [CompanySource.Manual]: CompanyDirectory.Manual,
  [CompanySource.CzechAres]: CompanyDirectory.Cz,
  [CompanySource.Gleif]: CompanyDirectory.International,
};
export const CompanyStatus = { Unspecified: 0, Active: 1, Inactive: 2, Terminated: 3 } as const;
export type CompanyStatus = typeof CompanyStatus[keyof typeof CompanyStatus];
export type CompanyDetails = {
  name: string;
  registration_number: string;
  country_code: string;
  address: string;
  street: string;
  postal_code: string;
  city: string;
  vat_id: string;
  tax_id: string;
  legal_form: string;
  status: CompanyStatus;
  established_on: string;
  terminated_on: string;
  headquarters_address: string;
  registration_authority: string;
};
export type CompanySuggestion = { key: { source: CompanySource; id: string }; details: CompanyDetails };
export type CompanySearch = { suggestions: CompanySuggestion[]; registry_unavailable: boolean };
export type CompanySelection = { id: string; revision: string; details: CompanyDetails; preview_changed: boolean };
export function companyIdentity(company: CompanySuggestion): string {
  return `${company.key.source}:${company.key.id}`;
}
export function companyLabel(details: CompanyDetails): string {
  return [details.name, details.registration_number, details.country_code, details.address].filter(Boolean).join(" · ");
}
function comparableName(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
}

// Names containing the typed text come first, best match on top; the server's order breaks ties.
export function rankCompanySuggestions<T extends { details: Pick<CompanyDetails, "name"> }>(suggestions: readonly T[], query: string): T[] {
  const typed = comparableName(query);
  const rank = (suggestion: T) => {
    const name = comparableName(suggestion.details.name);
    return name === typed ? 0 : name.startsWith(typed) ? 1 : name.includes(typed) ? 2 : 3;
  };
  return suggestions.map((suggestion) => ({ suggestion, order: rank(suggestion) }))
    .sort((a, b) => a.order - b.order).map(({ suggestion }) => suggestion);
}

// Only a sure match starts selected, so Enter cannot pick a company nobody chose.
export function initialCompanyHighlight(ranked: readonly { details: Pick<CompanyDetails, "name"> }[], query: string): number {
  if (ranked.length === 1) return 0;
  return ranked.length > 0 && comparableName(ranked[0].details.name) === comparableName(query) ? 0 : -1;
}

export function hasCompanyDraft(queries: Record<string, string> | undefined): boolean {
  return Object.values(queries ?? {}).some((query) => query.length > 0);
}

export function parseCompanyDirectory(value: unknown): CompanyDirectory | undefined {
  switch (value) {
    case CompanyDirectory.Sk: return CompanyDirectory.Sk;
    case CompanyDirectory.Cz: return CompanyDirectory.Cz;
    case CompanyDirectory.International: return CompanyDirectory.International;
    case CompanyDirectory.Manual: return CompanyDirectory.Manual;
    default: return undefined;
  }
}

export function companyFieldDirectory(form: { fields: { dataKey: string; companySource?: { linkColumn: string; options: { value: string; directory: CompanyDirectory }[] } }[]; values: string[] }, linkColumn: string): CompanyDirectory | undefined {
  const index = form.fields.findIndex((field) => field.companySource?.linkColumn === linkColumn);
  if (index < 0 || !form.values[index]) return undefined;
  return form.fields[index].companySource?.options.find((option) => option.value === form.values[index])?.directory;
}
