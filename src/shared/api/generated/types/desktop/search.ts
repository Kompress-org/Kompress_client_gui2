// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_companies from "../proto/companies.ts";
import type * as proto_tables_data from "../proto/tables_data.ts";

export type CompanySelection = {
  id: Int64;
  revision: Int64;
  details: proto_companies.CompanyDetails | null;
  preview_changed: boolean;
};

export type CompanyUpdate = {
  rowId: Int64;
  source: proto_companies.CompanySource;
  outcome: proto_companies.CompanyCheckOutcome;
  link: proto_tables_data.ResolvedTableLink;
  proposal: string | null;
  requiresImpactReview: boolean;
};

export type CompanyUpdatePage = {
  updates: CompanyUpdate[];
  next: Int64;
};

export type CompanyUpdateResult = {
  rowId: Int64;
  outcome: proto_companies.CompanyApplyOutcome;
  error: string;
};

export type RegistryApproval = {
  proposal: string;
  keep_current: boolean;
  preview_token: string;
};

export type SearchFieldInput = {
  kind: "column";
  column: string;
  value: string;
  exact: boolean;
} | {
  kind: "linked";
  column: string;
  value: string;
} | {
  kind: "child";
  table: string;
  column: string;
  value: string;
};
