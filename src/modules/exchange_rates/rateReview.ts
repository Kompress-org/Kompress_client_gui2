import type { Money } from "../../shared/utils/money.ts";

export type ReviewedConversion = {
  evidence_id: string;
  selection_reason: string;
  original: Money;
  converted: Money;
  conversion_basis_date: string;
  rate_date: string | null;
  source_id: string;
  accounting_units: string;
  foreign_units: string;
  official_observation_id: string | null;
  custom_rate_record_id: string | null;
  custom_rate_version: string | null;
  custom_rate_row_revision: string | null;
};

export type AcceptedRate = {
  original_currency: string;
  target_currency: string;
  source_id: string;
  source_units: string;
  target_units: string;
  conversion_basis_date: string;
  rate_date: string;
  official_observation_id: string | null;
  custom_rate_table_definition_id: string | null;
  custom_rate_record_id: string | null;
  custom_rate_version: string | null;
};

export type RateChange = {
  table_name: string;
  id: string;
  amount_column: string;
  rate_column: string;
  before_rate: AcceptedRate | null;
  after_rate: AcceptedRate | null;
  before_waiting: boolean;
  before: ReviewedConversion | null;
  after: ReviewedConversion | null;
  waiting: boolean;
};

/** Evidence units are oriented to the original and converted amounts in both directions. */
export function rateRatio(quote: ReviewedConversion | AcceptedRate) {
  if ("source_units" in quote) return `${quote.source_units} ${quote.original_currency} = ${quote.target_units} ${quote.target_currency}`;
  return `${quote.foreign_units} ${quote.original.currency} = ${quote.accounting_units} ${quote.converted.currency}`;
}
