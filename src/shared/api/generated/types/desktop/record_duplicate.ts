// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as desktop_record from "../desktop/record.ts";
import type * as desktop_record_review from "../desktop/record_review.ts";

export type Approval = {
  preview_token: string;
  operation: desktop_record.SaveOperation;
};

export type DuplicateOptions = {
  include_posting_children: boolean;
  refresh_copied: boolean;
};

export type DuplicateRequestSource = {
  id: string;
  revision: string;
};

export type DuplicateSource = {
  id: string;
  revision: string;
  inheritedInstants?: Record<string, string>;
};

export type DuplicateSourceInput = {
  id: string;
  revision: string;
  inheritedInstants?: Record<string, string>;
};

export type OmittedRows = {
  table_name: string;
  count: number;
};

export type RecordDuplicate = {
  preview_token: string;
  can_refresh_copied: boolean;
  rows: desktop_record_review.RowChange[];
  omitted: OmittedRows[];
  inserted_id: Int64;
};
