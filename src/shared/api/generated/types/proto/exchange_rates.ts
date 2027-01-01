// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_common from "../proto/common.ts";
import type * as proto_table_definition from "../proto/table_definition.ts";

export type ConversionEvidence = {
  evidence_id: Int64;
  record_revision: Int64;
  original: proto_common.Money | null;
  converted: proto_common.Money | null;
  accounting_units: string;
  foreign_currency: string;
  foreign_units: string;
  conversion_context: string;
  conversion_basis_date: string;
  determination_method: string;
  rounding_method: proto_table_definition.MoneyRounding;
  rate_date: string | null;
  source_id: string;
  official_observation_id: Int64 | null;
  observation_hash: string | null;
  source_payload_hash: string | null;
  rate_fetched_at: string | null;
  import_batch_id: Int64 | null;
  source_endpoint: string | null;
  evidence_created_at: string;
  custom_rate_table_definition_id: Int64 | null;
  custom_rate_record_id: Int64 | null;
  custom_rate_revision: Int64 | null;
  custom_rate_note: string | null;
  selection_reason: string;
  selected_by_user_id: string | null;
  module_id: string;
  provider_evidence_json: string;
};

export const ExchangeRateDateRule = { Unspecified: 0, PreviousPublication: 1, OnOrBeforeDate: 2, SpecificPublicationDate: 3 } as const;
export type ExchangeRateDateRule = (typeof ExchangeRateDateRule)[keyof typeof ExchangeRateDateRule];

export type ExchangeRateSelectionInput = {
  date_rule: ExchangeRateDateRule;
  source: ExchangeRateSource;
  specific_rate_date?: string | null;
  reason: string;
  rate_source_id?: string | null;
  custom_rate_record_id?: Int64 | null;
  custom_rate_revision?: Int64 | null;
};

export const ExchangeRateSource = { Unspecified: 0, Official: 1, SavedCustom: 2 } as const;
export type ExchangeRateSource = (typeof ExchangeRateSource)[keyof typeof ExchangeRateSource];

export type ListConversionEvidenceResponse = {
  has_exchange: boolean;
  evidence: ConversionEvidence[];
  has_more: boolean;
};

export type ListRateSourcesResponse = {
  sources: RateSourceProvider[];
};

export type PreviewDirectConversionRequestInput = {
  original?: proto_common.Money | null;
  conversion_basis_date: string;
  profile_name: string;
  exchange_rate_selection?: ExchangeRateSelectionInput | null;
};

export type PreviewDirectConversionResponse = {
  original: proto_common.Money | null;
  converted: proto_common.Money | null;
  conversion_basis_date: string;
  determination_method: string;
  rounding_method: proto_table_definition.MoneyRounding;
  rate_date: string | null;
  accounting_units: string | null;
  foreign_currency: string | null;
  foreign_units: string | null;
  source_id: string;
  official_observation_id: Int64 | null;
  observation_hash: string | null;
  source_payload_hash: string | null;
  rate_fetched_at: string | null;
  import_batch_id: Int64 | null;
  source_endpoint: string | null;
  custom_rate_table_definition_id: Int64 | null;
  custom_rate_record_id: Int64 | null;
  custom_rate_revision: Int64 | null;
  custom_rate_note: string | null;
  applied_date_rule: ExchangeRateDateRule;
  applied_source: ExchangeRateSource;
  selection_reason: string;
  module_id: string;
  provider_evidence_json: string;
};

export type ProfileCurrencySource = {
  source_id: string;
  coverage_complete: boolean;
  verified_from_date: string | null;
  verified_through_date: string | null;
};

export type ProfileExchangeRateSettings = {
  profile_name: string;
  accounting_currency: string;
  enabled_source_ids: string[];
  foreign_currencies: ProfileForeignCurrency[];
};

export type ProfileForeignCurrency = {
  currency: string;
  default_source_id: string;
  sources: ProfileCurrencySource[];
};

export type RateSourceProvider = {
  id: string;
};
