// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_common from "../proto/common.ts";

export type DataMenuField = {
  column: string;
  linkColumn?: string;
};

export type DataMenuFieldInput = {
  column: string;
  linkColumn?: string;
};

export type DataMenuLayout = {
  order: DataMenuField[];
  hidden: DataMenuField[];
};

export type DataMenuLayoutInput = {
  order: DataMenuFieldInput[];
  hidden: DataMenuFieldInput[];
};

export type DeleteTableDataResponse = {
  success: boolean;
};

export type GetAdjacentTableDataResponse = {
  row: GetTableDataResponse | null;
  navigation: RowNavigation | null;
};

export type GetLastTableDataResponse = {
  last_id: Int64;
  row: GetTableDataResponse | null;
  navigation: RowNavigation | null;
};

export type GetTableDataResponse = {
  data: Record<string, string>;
  row_display_values: string[];
  row_display_columns: string[];
  resolved_links: Record<string, ResolvedTableLink>;
  module_records: proto_common.ModuleRecordReference[];
  navigation: RowNavigation | null;
  value_overrides: ValueOverride[];
  lookups_suspended: boolean;
  version_review_token: string;
};

export const OverrideSource = { Unspecified: 0, Script: 1, CopiedLinkedValue: 2, ExchangeRate: 3 } as const;
export type OverrideSource = (typeof OverrideSource)[keyof typeof OverrideSource];

export type PostTableDataResponse = {
  success: boolean;
  message: string;
  inserted_id: Int64;
  record_revision: Int64;
  module_records: proto_common.ModuleRecordReference[];
  value_overrides: ValueOverride[];
};

export type PutTableDataResponse = {
  success: boolean;
  message: string;
  updated_id: Int64;
  record_revision: Int64;
  module_records: proto_common.ModuleRecordReference[];
  value_overrides: ValueOverride[];
};

export const RecordDelivery = { None: 0, Waiting: 1, Delivered: 2, ReceiverRefused: 3, Refused: 4, Tested: 5, Unknown: 6, Undelivered: 7, Accepted: 8, NotSent: 9, SendAgain: 10 } as const;
export type RecordDelivery = (typeof RecordDelivery)[keyof typeof RecordDelivery];

export type RecordFieldKindName = "unspecified" | "text" | "boolean" | "integer" | "big_integer" | "decimal" | "money" | "link" | "date" | "instant" | "raw_datetime" | "time" | "duration" | "period" | "currency" | "enum_ledger";

export type ResolvedLinkValues = {
  data: Record<string, string>;
  row_display_values: string[];
  row_display_columns: string[];
  source_revision: Int64;
  links: Record<string, ResolvedLinkValues>;
  live: boolean;
};

export type ResolvedTableLink = {
  id: Int64;
  effective: ResolvedLinkValues | null;
  status: ResolvedTableLinkStatus;
  available_update: ResolvedTableLinkUpdate | null;
  accepted: ResolvedLinkValues | null;
};

export const ResolvedTableLinkStatus = { Current: 0, Superseded: 1, Unavailable: 2, Deleted: 3, Restricted: 4 } as const;
export type ResolvedTableLinkStatus = (typeof ResolvedTableLinkStatus)[keyof typeof ResolvedTableLinkStatus];

export type ResolvedTableLinkUpdate = {
  data: Record<string, string>;
  row_display_values: string[];
  changed_fields: string[];
  source_revision: Int64;
};

export type RowNavigation = {
  mode: RowNavigationMode;
  current: Int64;
  total: Int64;
};

export const RowNavigationMode = { Id: 0, Position: 1 } as const;
export type RowNavigationMode = (typeof RowNavigationMode)[keyof typeof RowNavigationMode];

export type ValueOverride = {
  column: string;
  expected_value: string;
  actual_value: string;
  overridden_at: string;
  source: OverrideSource;
  overridden_by: string | null;
};

export const VersionRounding = { None: 0, HalfUp: 1 } as const;
export type VersionRounding = (typeof VersionRounding)[keyof typeof VersionRounding];
