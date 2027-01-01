// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type Binding = {
  table_id: string;
  state_column_id: string;
  kind: DocumentKind;
  line_link_column_ids: string[];
  customer_column_id: string;
  total_column_id: string;
};

export type Column = {
  id: string;
  name: string;
  field_type: string;
  linked_table_id: string;
  required: boolean;
  calculated: boolean;
  currency: string;
  required_by: string[];
};

export const DocumentKind = { Unspecified: 0, Quote: 1, Order: 2 } as const;
export type DocumentKind = (typeof DocumentKind)[keyof typeof DocumentKind];

export type Setup = {
  enabled: boolean;
  bindings: Binding[];
  tables: Table[];
  configuration_tables: string[];
};

export type SetupRequest = {
  profile_name: string;
};

export type Table = {
  id: string;
  name: string;
  columns: Column[];
};
