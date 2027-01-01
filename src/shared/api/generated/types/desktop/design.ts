// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as common_qr_input_config from "../common/qr_input_config.ts";
import type * as proto_table_definition from "../proto/table_definition.ts";

export type ModuleConfiguration = {
  scope: ModuleScopeInput;
  available_modules: string[];
  modules: proto_table_definition.ModuleDescriptor[];
  selected_modules: string[];
  effective_modules: string[];
  accounting_currency: string;
  data_access_requests: proto_table_definition.ModuleDataAccessRequest[];
};

export type ModuleScopeInput = { kind: "defaults" } | {
  kind: "profile";
  profile_name: string;
};

export type TableDeletionBlocker = {
  kind: TableDeletionBlockerKind;
  profileName: string;
  table: string;
  column: string;
  message: string;
};

export type TableDeletionBlockerKind = "hasRows" | "rowHistory" | "incomingLink" | "linkedValueSource" | "scriptReads" | "ledgerPosting" | "carriedTable" | "module";

export type TableDeletionPlan = {
  tableId: Int64;
  reviewToken: string;
  deletesProfile: boolean;
  versionPolicyCount: number;
  removals: TableDeletionRemoval[];
  blockers: TableDeletionBlocker[];
};

export type TableDeletionRemoval = {
  kind: TableDeletionRemovalKind;
  column: string;
  description: string;
};

export type TableDeletionRemovalKind = "script" | "validationRule";

export type TablePolicyActionInput = { kind: "read" } | {
  kind: "owner";
  column?: string | null;
  expected: Int64;
} | {
  kind: "negative_balance";
  column: string;
  allowed: boolean;
  expected: Int64;
};

export type TablePolicyResult = {
  kind: "policy";
  revision: Int64;
  restricted: string[];
} | {
  kind: "blocked";
  records: string[];
  more: boolean;
};

export type TableQrInputConfigResult = {
  config: common_qr_input_config.TableQrInputConfig;
  table_revision: Int64;
};
