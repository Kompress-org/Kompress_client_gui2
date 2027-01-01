// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";

export const CompanyApplyOutcome = { Unspecified: 0, Applied: 1, Stale: 2, NotFound: 3, Unavailable: 4, Rejected: 5, Kept: 6 } as const;
export type CompanyApplyOutcome = (typeof CompanyApplyOutcome)[keyof typeof CompanyApplyOutcome];

export const CompanyCheckOutcome = { Unspecified: 0, Changed: 1, Terminated: 2, NotFound: 3, Unavailable: 4 } as const;
export type CompanyCheckOutcome = (typeof CompanyCheckOutcome)[keyof typeof CompanyCheckOutcome];

export type CompanyDetails = {
  name: string;
  registration_number: string;
  country_code: string;
  address: string;
  street: string;
  postal_code: string;
  city: string;
  vat_id: string;
  legal_form: string;
  status: CompanyStatus;
  established_on: string;
  terminated_on: string;
  headquarters_address: string;
  registration_authority: string;
  tax_id: string;
};

export type CompanyKey = {
  source: CompanySource;
  id: string;
};

export type CompanyLinkTarget = {
  profile_name: string;
  table_name: string;
  link_column: string;
};

export const CompanySource = { Unspecified: 0, SlovakRpo: 1, Manual: 2, CzechAres: 3, Gleif: 4 } as const;
export type CompanySource = (typeof CompanySource)[keyof typeof CompanySource];

export const CompanyStatus = { Unspecified: 0, Active: 1, Inactive: 2, Terminated: 3 } as const;
export type CompanyStatus = (typeof CompanyStatus)[keyof typeof CompanyStatus];

export type CompanySuggestion = {
  key: CompanyKey | null;
  details: CompanyDetails | null;
};

export type CompanyUpdateGroup = {
  target: CompanyLinkTarget | null;
  count: Int64;
  fingerprint: string;
};

export type CompanyUpdateSummary = {
  groups: CompanyUpdateGroup[];
};

export type SearchCompaniesResponse = {
  suggestions: CompanySuggestion[];
  registry_unavailable: boolean;
};
