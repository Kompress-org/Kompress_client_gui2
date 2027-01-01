// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type DatesOutsidePeriod = {
  period_start: string;
  period_end: string;
  outside: number[];
};

export type FinancialReportInput = {
  profile_name: string;
  period_id: string;
  first_period_id: string;
  basis: number;
  closing_journals: ReportClosingInput[];
};

export type ReportClosingInput = {
  journal_id: string;
  kind: number;
  closing_account: string;
};
