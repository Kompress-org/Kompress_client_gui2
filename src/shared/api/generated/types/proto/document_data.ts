// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";

export const DocumentFormat = { Unspecified: 0, Typst: 1, PlainText: 2 } as const;
export type DocumentFormat = (typeof DocumentFormat)[keyof typeof DocumentFormat];

export type DocumentTemplateDeletionTable = {
  table_definition_id: Int64;
  schema_id: Int64;
  profile_name: string;
  table_name: string;
  table_revision: Int64;
  applied_template_revision_id: Int64;
  review_token: string;
};

export type DocumentTemplateRetainedTable = {
  table_definition_id: Int64;
  schema_id: Int64;
  profile_name: string;
  table_name: string;
  table_revision: Int64;
  applied_template_revision_id: Int64;
  attachment_id: Int64;
  attachment_profile_name: string;
  has_rows: boolean;
  attachment_schema_id: Int64;
  collection_path: string;
  parent_link_column_id: Int64 | null;
};

export type IssueClosure = {
  state_column: string;
  when_state: string;
  posting_table: string;
  link_column: string;
  posting_column: string;
  final_state: string;
};

export type ReviewDocumentTemplateDeletionResponse = {
  retained_tables: DocumentTemplateRetainedTable[];
  deletion_tables: DocumentTemplateDeletionTable[];
  preview_snapshot_ids: Int64[];
};

export type TextTemplateAttachment = {
  root_table: string;
  lists: TextTemplateList[];
};

export type TextTemplateList = {
  collection_path: string;
  table_name: string;
  parent_link: string;
};
