// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";

export const CurrencyCoverageStatus = { Unspecified: 0, Pending: 1, Complete: 2 } as const;
export type CurrencyCoverageStatus = (typeof CurrencyCoverageStatus)[keyof typeof CurrencyCoverageStatus];

export type EcbCurrencyCoverage = {
  currency: string;
  status: CurrencyCoverageStatus;
  verified_from_date: string | null;
  verified_through_date: string | null;
};

export type EcbImportBatch = {
  batch_id: Int64;
  status: ImportBatchStatus;
  requested_from: string;
  requested_through: string;
  endpoint: string;
  started_at: string;
  completed_at: string | null;
  verified_through_date: string | null;
  observation_count: number | null;
  inserted_observation_count: number | null;
  error_message: string | null;
};

export type GetEcbPipelineStatusResponse = {
  verified_through_date: string | null;
  latest_verifiable_date: string;
  healthy: boolean;
  days_behind: number;
  import_running: boolean;
  next_import_at: string;
  batches: EcbImportBatch[];
  covered_currencies: string[];
  transactions_postable_through: string | null;
  statements_postable_through: string | null;
  currency_coverage: EcbCurrencyCoverage[];
};

export const ImportBatchStatus = { Unspecified: 0, Running: 1, Succeeded: 2, Failed: 3 } as const;
export type ImportBatchStatus = (typeof ImportBatchStatus)[keyof typeof ImportBatchStatus];
