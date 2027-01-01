// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_common from "../proto/common.ts";
import type * as proto_table_definition from "../proto/table_definition.ts";

export type ConversionExplanation = {
  provider: string;
  source: string;
  method: string;
  rate_date: string | null;
  target_units: string | null;
  source_units: string | null;
  reason: string;
};

export type CreatePricingTablesResponse = {
  tables: TableReference[];
  source_values: Record<string, string>;
};

export const ManualPricePolicy = { Unspecified: 0, Allowed: 1, Forbidden: 2 } as const;
export type ManualPricePolicy = (typeof ManualPricePolicy)[keyof typeof ManualPricePolicy];

export const MissingPricePolicy = { Unspecified: 0, AllowManual: 1, RequireMatch: 2 } as const;
export type MissingPricePolicy = (typeof MissingPricePolicy)[keyof typeof MissingPricePolicy];

export type PreviewPricingResponse = {
  prices: PricePreview[];
};

export const PriceOrigin = { Unspecified: 0, Rule: 1, Manual: 2, Retained: 3 } as const;
export type PriceOrigin = (typeof PriceOrigin)[keyof typeof PriceOrigin];

export type PricePreview = {
  binding_id: Int64;
  outcome: PricingOutcome;
  suggested_price: proto_common.Money | null;
  fingerprint: string;
  missing_column_ids: Int64[];
  rule: RuleExplanation | null;
  conversion: ConversionExplanation | null;
};

export type PricingBinding = {
  id: Int64;
  revision: Int64;
  name: string;
  fields: PricingField[];
  currency: string;
  manual_price: ManualPricePolicy;
  missing_price: MissingPricePolicy;
  require_manual_reason: boolean;
  rounding: proto_table_definition.MoneyRounding;
};

export type PricingDecision = {
  id: Int64;
  binding_id: Int64;
  price_column_id: Int64;
  sale_revision: Int64;
  origin: PriceOrigin;
  accepted_price: proto_common.Money | null;
  suggested_price: proto_common.Money | null;
  reason: string;
  pricing_date: string;
  quantity: string;
  rule: RuleExplanation | null;
  conversion: ConversionExplanation | null;
  created_at: string;
  selected_by: string;
  previous_decision_id: Int64 | null;
};

export type PricingField = {
  role: PricingFieldRole;
  column_id: Int64;
  column_name: string;
  via_column_id: Int64 | null;
  via_column_name: string | null;
};

export const PricingFieldRole = { Unspecified: 0, Item: 1, Customer: 2, Quantity: 3, Date: 4, Price: 5 } as const;
export type PricingFieldRole = (typeof PricingFieldRole)[keyof typeof PricingFieldRole];

export type PricingHistory = {
  decisions: PricingDecision[];
  has_more: boolean;
};

export const PricingOutcome = { Unspecified: 0, Suggested: 1, NoMatch: 2, Incomplete: 3 } as const;
export type PricingOutcome = (typeof PricingOutcome)[keyof typeof PricingOutcome];

export type PricingSetup = {
  enabled: boolean;
  configuration_tables: TableReference[];
  sources: PricingSource[];
  bindings: PricingBinding[];
};

export type PricingSource = {
  id: Int64;
  name: string;
  entries: TableReference | null;
  list_column_name: string;
  assignments: TableReference | null;
};

export type RecordReference = {
  table: TableReference | null;
  row_id: Int64;
};

export type RuleExplanation = {
  customer_specific: boolean;
  minimum_quantity: string;
  list_name: string;
  list_revision: Int64;
  original_price: proto_common.Money | null;
  entry: RecordReference | null;
  list: RecordReference | null;
};

export type TableReference = {
  id: Int64;
  profile_name: string;
  table_name: string;
};
