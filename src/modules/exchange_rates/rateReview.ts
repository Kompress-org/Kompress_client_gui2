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

export type RateChange = {
  table_name: string;
  id: string;
  amount_column: string;
  rate_group: string;
  before: ReviewedConversion | null;
  after: ReviewedConversion | null;
  waiting: boolean;
};

/** Evidence units are oriented to the original and converted amounts in both directions. */
export function rateRatio(quote: ReviewedConversion) {
  return `${quote.foreign_units} ${quote.original.currency} = ${quote.accounting_units} ${quote.converted.currency}`;
}
