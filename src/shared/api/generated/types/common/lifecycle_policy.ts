// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type ProfileApprovalPolicy = "seal_all_rows" | "keep_open";

export type TableLifecyclePolicy = {
  owner_link_column?: string | null;
  closed_period_date_column?: string | null;
  on_profile_approval: ProfileApprovalPolicy;
  nonnegative_ledger_columns?: string[];
};
