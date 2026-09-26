export const CompanyDirectory = { SkCz: 1, International: 2 } as const;
export type CompanyDirectory = typeof CompanyDirectory[keyof typeof CompanyDirectory];
export function companyDirectory(table: string | undefined): CompanyDirectory | undefined {
  if (table === "sk_cz_company_selections") return CompanyDirectory.SkCz;
  if (table === "company_selections") return CompanyDirectory.International;
  return undefined;
}
export function companyModule(directory: CompanyDirectory): string {
  return directory === CompanyDirectory.SkCz ? "companies_sk_cz" : "companies";
}
export function manualCompanies(directory: CompanyDirectory): string {
  return directory === CompanyDirectory.SkCz ? "sk_cz_manual_companies" : "manual_companies";
}
export const CompanySource = { SlovakRpo: 1, Manual: 2, CzechAres: 3, Gleif: 4 } as const;
export type CompanySource = typeof CompanySource[keyof typeof CompanySource];
export type CompanyDetails = { name: string; registration_number: string; country_code: string; address: string };
export type CompanySuggestion = { key: { source: CompanySource; id: string }; details: CompanyDetails };
export type CompanySearch = { suggestions: CompanySuggestion[]; registry_unavailable: boolean };
export type CompanySelection = { id: string; details: CompanyDetails; preview_changed: boolean };
export function companyIdentity(company: CompanySuggestion): string {
  return `${company.key.source}:${company.key.id}`;
}
export function companyLabel(details: CompanyDetails): string {
  return [details.name, details.registration_number, details.country_code, details.address].filter(Boolean).join(" · ");
}
export function hasCompanyDraft(queries: Record<string, string> | undefined): boolean {
  return Object.values(queries ?? {}).some((query) => query.length > 0);
}
