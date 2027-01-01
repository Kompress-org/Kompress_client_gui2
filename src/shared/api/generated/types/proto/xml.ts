// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_common from "../proto/common.ts";

export type CreateTablesFromXmlRequest = {
  profile_name: string;
  table_name: string;
  mapping_name: string;
  xml: string;
  repeat_paths: string[];
};

export type CreateTablesFromXmlResponse = {
  mapping: XmlMapping | null;
  imported: ImportXmlResponse | null;
};

export type DeleteXmlMappingRequest = {
  profile_name: string;
  name: string;
};

export type DeleteXmlMappingResponse = Record<string, never>;

export type ExportXmlRequest = {
  profile_name: string;
  mapping_name: string;
  record_id: Int64;
};

export type ExportXmlResponse = {
  xml: string;
};

export type GetXmlImportRequest = {
  profile_name: string;
  id: Int64;
};

export type GetXmlImportResponse = {
  import: XmlImport | null;
  xml: string;
};

export type GetXmlMappingRequest = {
  profile_name: string;
  name: string;
};

export type ImportXmlRequest = {
  profile_name: string;
  mapping_name: string;
  xml: string;
};

export type ImportXmlResponse = {
  import: XmlImport | null;
  record: ImportedXmlRecord | null;
};

export type ImportedXmlRecord = {
  record_id: Int64;
  tables: ImportedXmlTable[];
};

export type ImportedXmlTable = {
  table_name: string;
  inserted_ids: Int64[];
};

export type ListXmlImportsRequest = {
  profile_name: string;
  table_name: string;
  needs_revision: boolean;
  page_size: number;
  before_id: Int64;
};

export type ListXmlImportsResponse = {
  imports: XmlImport[];
  next_before_id: Int64;
};

export type ListXmlMappingsRequest = {
  profile_name: string;
};

export type ListXmlMappingsResponse = {
  mappings: XmlMappingSummary[];
};

export type ReviseXmlImportRequest = {
  profile_name: string;
  id: Int64;
};

export const XmlDirection = { Unspecified: 0, Both: 1, Export: 2, Import: 3 } as const;
export type XmlDirection = (typeof XmlDirection)[keyof typeof XmlDirection];

export type XmlImport = {
  id: Int64;
  mapping_name: string;
  table_name: string;
  outcome: XmlImportOutcome;
  record_id: Int64 | null;
  problems: XmlImportProblem[];
  problem_count: number;
  error: string;
  needs_revision: boolean;
  imported_at: string;
  revised_at: string;
  unfilled_links: XmlUnfilledLink[];
};

export const XmlImportOutcome = { Unspecified: 0, Exact: 1, Partial: 2, Rejected: 3 } as const;
export type XmlImportOutcome = (typeof XmlImportOutcome)[keyof typeof XmlImportOutcome];

export type XmlImportProblem = {
  path: string;
  value: string;
  kind: XmlImportProblemKind;
  expected: string;
};

export const XmlImportProblemKind = { Unspecified: 0, Unmapped: 1, Differs: 2 } as const;
export type XmlImportProblemKind = (typeof XmlImportProblemKind)[keyof typeof XmlImportProblemKind];

export const XmlLinkMiss = { Unspecified: 0, None: 1, Several: 2 } as const;
export type XmlLinkMiss = (typeof XmlLinkMiss)[keyof typeof XmlLinkMiss];

export type XmlLinkPair = {
  target_column: string;
  source_column: string;
  enclosing_table: string | null;
};

export type XmlLinkPairInput = {
  target_column: string;
  source_column: string;
  enclosing_table?: string | null;
};

export type XmlLinkRule = {
  table: string;
  link_column: string;
  pairs: XmlLinkPair[];
};

export type XmlLinkRuleInput = {
  table: string;
  link_column: string;
  pairs: XmlLinkPairInput[];
};

export type XmlMapping = {
  profile_name: string;
  name: string;
  table_name: string;
  root_element: string;
  namespaces: XmlNamespace[];
  nodes: XmlMappingNode[];
};

export type XmlMappingDefinition = {
  mapping: XmlMapping | null;
  link_rules: XmlLinkRule[];
};

export type XmlMappingDefinitionInput = {
  mapping?: XmlMapping | null;
  link_rules: XmlLinkRuleInput[];
};

export type XmlMappingNode = {
  path: string;
  column: string;
  via_column: string;
  value: string;
  repeat_table: string;
  direction: XmlDirection;
};

export type XmlMappingSummary = {
  name: string;
  table_name: string;
  root_element: string;
};

export type XmlNamespace = {
  prefix: string;
  uri: string;
};

export type XmlSearchValue = {
  target_column: string;
  value: proto_common.CellValue | null;
};

export type XmlUnfilledLink = {
  table: string;
  row_id: Int64;
  link_column: string;
  values: XmlSearchValue[];
  reason: XmlLinkMiss;
};
