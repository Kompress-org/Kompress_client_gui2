// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type DocumentAction = "refresh_draft" | "undo_template_change" | "issue";

export type InvoiceTemplateFormat = "typst" | "text";

export type ReviewedRetainedTableInput = {
  table_definition_id: string;
  schema_id: string;
  profile_name: string;
  table_name: string;
  table_revision: string;
  applied_template_revision_id: string;
  attachment_id: string;
  attachment_profile_name: string;
  has_rows: boolean;
  attachment_schema_id: string;
  collection_path: string;
  parent_link_column_id?: string | null;
};

export type ReviewedTemplateTable = {
  table_definition_id: string;
  schema_id: string;
  profile_name: string;
  table_name: string;
  table_revision: string;
  applied_template_revision_id: string;
  review_token: string;
};
