import { recordsApi } from "@/records/api";
import { COMPANY_DIRECTORY_TABLE, CompanyDirectory, CompanySource, isCompanyTable, type CompanyStatus, type CompanySuggestion } from "@/records/lib/companies";
import type { ExactRecordTarget } from "@/records/lib/openExactRecord";
import { RECENT_RECORD_LIMIT } from "@/records/lib/recentRecords";

/** Enough of the newest companies to fill the list also when only one register is wanted. */
const NEWEST_LIMIT = 60;

const DIRECTORY_OF: Record<CompanySource, CompanyDirectory> = {
  [CompanySource.SlovakRpo]: CompanyDirectory.Sk,
  [CompanySource.Manual]: CompanyDirectory.Manual,
  [CompanySource.CzechAres]: CompanyDirectory.Cz,
  [CompanySource.Gleif]: CompanyDirectory.International,
};

/** The companies opened or created on this computer, the last one first. A shared company is remembered under the year it was opened from. */
export function visitedCompanyIds(records: readonly ExactRecordTarget[], owner: string, workspace: string): string[] {
  return [...new Set(records
    .filter((record) => isCompanyTable(record.table) && (record.profile === owner || (owner === "global" && record.profile === workspace)))
    .map((record) => record.id))];
}

/** A saved company as a suggestion, so choosing it is checked against its register like any found one. */
function savedCompany(id: string, data: Record<string, unknown>): CompanySuggestion | undefined {
  const text = (column: string) => String(data[column] ?? "");
  const source = Object.values(CompanySource).find((value) => value === Number(text("source") || CompanySource.Manual));
  const key = source === CompanySource.Manual ? id : text("source_id");
  // Without its register, for example under renamed columns, a company cannot be chosen.
  if (!source || !key || !("source" in data) || !text("name")) return undefined;
  return {
    key: { source, id: key },
    details: {
      name: text("name"),
      registration_number: text("registration_number"),
      country_code: text("country_code"),
      address: text("address"),
      street: text("street"),
      postal_code: text("postal_code"),
      city: text("city"),
      vat_id: text("vat_id"),
      tax_id: text("tax_id"),
      legal_form: text("legal_form"),
      status: Number(text("status")) as CompanyStatus,
      established_on: text("established_on"),
      terminated_on: text("terminated_on"),
      headquarters_address: text("headquarters_address"),
      registration_authority: text("registration_authority"),
    },
  };
}

/** What a company field offers before anything is searched: the last visited companies, then the last created ones. */
export async function recentCompanies(profile: string, directory: CompanyDirectory | undefined, visited: readonly string[]): Promise<CompanySuggestion[]> {
  // Without a text the search returns the newest rows first.
  const { hits } = await recordsApi.search(profile, COMPANY_DIRECTORY_TABLE, "", [], NEWEST_LIMIT, 0);
  const rows = new Map<string, Record<string, unknown>>(hits.map((hit) => [hit.id, JSON.parse(String(hit.content_json))]));
  await Promise.all(visited.filter((id) => !rows.has(id)).map(async (id) => {
    // A company deleted since the visit is left out.
    const record = await recordsApi.getRecord(profile, COMPANY_DIRECTORY_TABLE, id).catch(() => undefined);
    if (record) rows.set(id, record.data);
  }));
  return [...new Set([...visited, ...rows.keys()])].flatMap((id) => {
    const data = rows.get(id);
    const company = data && savedCompany(id, data);
    return company && (directory === undefined || DIRECTORY_OF[company.key.source] === directory) ? [company] : [];
  }).slice(0, RECENT_RECORD_LIMIT);
}
