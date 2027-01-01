// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";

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

export type CompanyLinkTarget = {
  profile_name: string;
  table_name: string;
  link_column: string;
};

export const CompanyStatus = { Unspecified: 0, Active: 1, Inactive: 2, Terminated: 3 } as const;
export type CompanyStatus = (typeof CompanyStatus)[keyof typeof CompanyStatus];

export type CompanyUpdateGroup = {
  target: CompanyLinkTarget | null;
  count: Int64;
  fingerprint: string;
};

export type CompanyUpdateSummary = {
  groups: CompanyUpdateGroup[];
};
