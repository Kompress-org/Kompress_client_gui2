// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as desktop_record_actions from "../desktop/record_actions.ts";
import type * as desktop_record_review from "../desktop/record_review.ts";
import type * as proto_common from "../proto/common.ts";
import type * as proto_tables_data from "../proto/tables_data.ts";

export type NamedVersion = {
  index: number;
  members: VersionMember[];
};

export type VersionCalculation = {
  key: Int64 | null;
  column: string;
  formula: string;
  inputs: number[];
};

export type VersionField = {
  key: Int64;
  name: string;
  label: string | null;
  value: proto_common.CellValueKind | null;
  fieldType: proto_tables_data.RecordFieldKindName;
};

export type VersionFieldMetadata = {
  currency: string | null;
  rounding: proto_tables_data.VersionRounding;
};

export type VersionInfo = {
  number: Int64;
  name: string;
  actor: string;
  versionId: Int64;
  rootTable: string;
  rootId: Int64;
  createdAt: string;
};

export type VersionList = {
  versions: VersionInfo[];
  buttons: string[];
  manual: boolean;
};

export type VersionMember = {
  tableId: Int64;
  table: string;
  id: Int64;
  revision: Int64;
  label: string[];
  baseline: boolean;
  capturedAt: string | null;
  metadata: Record<string, VersionFieldMetadata>;
  fields: VersionField[];
  movements: desktop_record_actions.LedgerMovement[];
  postings: desktop_record_review.LedgerPosting[];
  overrides: VersionOverride[];
  relations: VersionRelation[];
  calculations: VersionCalculation[];
};

export type VersionOverride = {
  column: string;
  source: proto_tables_data.OverrideSource;
  expected: string;
  actual: string;
  at: string;
  by: string | null;
};

export type VersionPolicy = {
  revision: Int64;
  script: string;
  buttons: string[];
  manual: boolean;
};

export type VersionRelation = {
  key: Int64 | null;
  column: string;
  index: number;
  incoming: boolean;
  baseline: boolean;
  capturedAt: string | null;
};
